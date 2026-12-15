import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { CURRICULUM } from "./curriculum.ts";
import { defaultProgress } from "./storage.ts";
import {
  applyProfileSnapshot,
  PROFILE_RECOVERY_KEY,
  PROFILE_RESTORE_JOURNAL,
  recoverInterruptedProfile,
  recoverProfileOnStartup,
  withProfileRestoreLock,
  SUITE_STORAGE_KEY,
  LEARNING_STORAGE_KEY,
  emptyProfileSnapshot,
  mergeProfileSnapshots,
  parseProfileBackup,
  profileBackupText,
  profileSnapshotEqual,
  profileSnapshotHasData,
  sanitizeProfileSnapshot,
} from "./profile-snapshot.ts";

test("an empty learner profile is not mistaken for existing progress", () => {
  assert.equal(profileSnapshotHasData(emptyProfileSnapshot()), false);
});

test("portable backups round-trip and reject unknown formats", () => {
  const snapshot = emptyProfileSnapshot();
  snapshot.suite.active = "piano";
  snapshot.suite.apps.piano = { ...defaultProgress(), xp: 25 };
  const backup = profileBackupText(snapshot);
  const restored = parseProfileBackup(backup);
  assert.ok(restored);
  assert.equal(restored.suite.active, "piano");
  assert.equal(restored.suite.apps.piano?.xp, 25);
  assert.equal(parseProfileBackup(JSON.stringify({ format: "other", version: 2 })), null);
});

test("rejects unrelated version-one files and backups missing profile data", () => {
  assert.equal(parseProfileBackup('{"format":"other","version":1}'), null);
  assert.equal(parseProfileBackup('{"version":1}'), null);
});

test("quota failures keep both live progress records unchanged", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    const previous = emptyProfileSnapshot();
    const next = emptyProfileSnapshot();
    next.suite.active = "piano";
    next.learning.pace = "lesson";
    for (const failAt of [PROFILE_RECOVERY_KEY, SUITE_STORAGE_KEY, LEARNING_STORAGE_KEY]) {
      const values = new Map([[SUITE_STORAGE_KEY, JSON.stringify(previous.suite)], [LEARNING_STORAGE_KEY, JSON.stringify(previous.learning)]]);
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => {
          if (key === failAt) throw Error("quota");
          values.set(key, value);
        },
        removeItem: (key: string) => values.delete(key),
      } });
      assert.throws(() => applyProfileSnapshot(next), /quota/);
      assert.equal(values.get(SUITE_STORAGE_KEY), JSON.stringify(previous.suite));
      assert.equal(values.get(LEARNING_STORAGE_KEY), JSON.stringify(previous.learning));
    }
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("startup rolls back an interrupted restore before hydration, then a successful retry refreshes the suite fallback", () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const before = emptyProfileSnapshot(), after = emptyProfileSnapshot();
  after.suite.active = "piano";
  after.learning.pace = "lesson";
  const oldSuite = JSON.stringify(before.suite), oldLearning = JSON.stringify(before.learning);
  const values = new Map([[SUITE_STORAGE_KEY, oldSuite], [LEARNING_STORAGE_KEY, oldLearning]]);
  let interrupted = false, interruptNext = true;
  const storage = {
    getItem(key: string) {
      if (interrupted) throw Error("tab closed");
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (key === LEARNING_STORAGE_KEY && interruptNext) interrupted = true;
      if (interrupted) throw Error("tab closed");
      values.set(key, value);
    },
    removeItem(key: string) { if (interrupted) throw Error("tab closed"); values.delete(key); },
  } as Storage;
  try {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
    assert.throws(() => applyProfileSnapshot(after), /tab closed/);
    assert.notEqual(values.get(SUITE_STORAGE_KEY), oldSuite);
    assert.equal(values.get(LEARNING_STORAGE_KEY), oldLearning);
    assert.ok(values.has(PROFILE_RESTORE_JOURNAL));
    interrupted = false;
    interruptNext = false;
    recoverInterruptedProfile(storage);
    assert.equal(values.get(SUITE_STORAGE_KEY), oldSuite);
    assert.equal(values.get(LEARNING_STORAGE_KEY), oldLearning);
    assert.equal(values.has(PROFILE_RESTORE_JOURNAL), false);
    applyProfileSnapshot(after);
    assert.equal(values.get("sparksuite.v2.bak"), oldSuite);
    assert.equal(values.has(PROFILE_RESTORE_JOURNAL), false);
  } finally {
    if (originalDescriptor) Object.defineProperty(globalThis, "localStorage", originalDescriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

function mockNavigator(t: TestContext, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
  });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value });
}

test("denied locks allow clean startup but preserve a pending restore and block cloud writes", async (t) => {
  const denied = new DOMException("Denied", "SecurityError");
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  } as Storage;
  mockNavigator(t, {});
  for (const request of [() => Promise.reject(denied), () => { throw denied; }]) {
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: { request } } });
    values.clear();
    await recoverProfileOnStartup(storage);
    let writes = 0;
    await assert.rejects(withProfileRestoreLock(() => { writes++; }), (error) => error === denied);
    assert.equal(writes, 0);

    const journal = JSON.stringify([[LEARNING_STORAGE_KEY, "original"]]);
    values.set(PROFILE_RESTORE_JOURNAL, journal);
    values.set(LEARNING_STORAGE_KEY, "partial restore");
    await assert.rejects(recoverProfileOnStartup(storage), (error) => error === denied);
    assert.equal(values.get(PROFILE_RESTORE_JOURNAL), journal);
    assert.equal(values.get(LEARNING_STORAGE_KEY), "partial restore");
  }

  // Browsers without Web Locks retain the pre-existing local recovery path.
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
  await recoverProfileOnStartup(storage);
  assert.equal(values.has(PROFILE_RESTORE_JOURNAL), false);
  assert.equal(values.get(LEARNING_STORAGE_KEY), "original");
});

test("profile recovery waits for a supported lock and never retries a failed action", async (t) => {
  let grant!: () => void;
  const held = new Promise<void>((resolve) => { grant = resolve; });
  mockNavigator(t, {
    locks: {
      async request<T>(name: string, callback: () => T): Promise<T> {
        assert.equal(name, PROFILE_RESTORE_JOURNAL);
        await held;
        return callback();
      },
    },
  });
  let calls = 0;
  const failure = new DOMException("Recovery write failed", "SecurityError");
  const recovery = withProfileRestoreLock(() => {
    calls++;
    throw failure;
  }, () => assert.fail("Do not fall back after recovery has started"));
  assert.equal(calls, 0, "Do not recover while another tab holds the lock");
  grant();
  await assert.rejects(recovery, (error) => error === failure);
  assert.equal(calls, 1, "A callback failure must not run recovery again without the lock");
});

test("snapshot sanitization drops unknown instruments and invalid checkpoints", () => {
  const sanitized = sanitizeProfileSnapshot({
    version: 1,
    suite: {
      version: 4,
      active: "guitar",
      apps: { guitar: { xp: 30 }, spaceship: { xp: 9999 } },
    },
    learning: { version: 1, records: {}, active: {}, pace: "step" },
    checkpoints: { guitar: "not-json", spaceship: "not-a-checkpoint" },
  });
  assert.ok(sanitized);
  assert.equal(sanitized.suite.apps.guitar?.xp, 30);
  assert.equal("spaceship" in sanitized.suite.apps, false);
  assert.deepEqual(sanitized.checkpoints, {});
});

test("concurrent device progress merges additive XP and unions independent lesson records", () => {
  const base = emptyProfileSnapshot();
  base.suite.apps.guitar = { ...defaultProgress(), xp: 100 };
  const local = structuredClone(base);
  const cloud = structuredClone(base);
  const guitar = base.suite.apps.guitar ?? defaultProgress();
  local.suite.apps.guitar = {
    ...guitar,
    xp: 130,
    history: [...guitar.history, { date: "2026-10-13", accuracy: 0.9, xp: 30 }],
    mastery: { "guitar-em-to-g": 0.7 },
    dailyComplete: { "2026-10-13": false },
  };
  cloud.suite.apps.guitar = {
    ...guitar,
    xp: 150,
    history: [...guitar.history, { date: "2026-10-14", accuracy: 0.8, xp: 50 }],
    mastery: { "guitar-em-to-g": 0.5, "guitar-g-to-d": 0.4 },
    dailyComplete: { "2026-10-13": true },
  };
  const guitarLessons = CURRICULUM.filter((lesson) => lesson.instrument === "guitar");
  assert.ok(guitarLessons.length >= 2);
  local.learning.records[guitarLessons[0].id] = { step: 2, reviews: 0 };
  cloud.learning.records[guitarLessons[1].id] = { step: 1, reviews: 0 };
  local.sharedPhrases.guitar = { stage: 1, note: "Keep the chord ringing." };
  cloud.sharedPhrases.piano = { stage: 2, note: "Relax the wrist." };

  const merged = mergeProfileSnapshots(local, cloud, base);
  const progress = merged.suite.apps.guitar!;
  assert.equal(progress.xp, 180);
  assert.equal(progress.history.length, 2);
  assert.equal(progress.mastery["guitar-em-to-g"], 0.7);
  assert.equal(progress.mastery["guitar-g-to-d"], 0.4);
  assert.equal(progress.dailyComplete["2026-10-13"], true);
  assert.ok(merged.learning.records[guitarLessons[0].id]);
  assert.ok(merged.learning.records[guitarLessons[1].id]);
  assert.deepEqual(merged.sharedPhrases.guitar, { stage: 1, note: "Keep the chord ringing." });
  assert.deepEqual(merged.sharedPhrases.piano, { stage: 2, note: "Relax the wrist." });
});

test("snapshot equality ignores object key order", () => {
  const a = emptyProfileSnapshot();
  const b = emptyProfileSnapshot();
  b.suite.apps.guitar = { ...defaultProgress(), mastery: { z: 0.5, a: 0.2 } };
  a.suite.apps.guitar = { ...defaultProgress(), mastery: { a: 0.2, z: 0.5 } };
  assert.equal(profileSnapshotEqual(a, b), true);
});
