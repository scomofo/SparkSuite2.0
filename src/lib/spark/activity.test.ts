import assert from "node:assert/strict";
import { test } from "node:test";
import {
  instrumentActivity,
  mergePracticeLogs,
  practiceHistory,
  recordPractice,
  suiteActivity,
} from "./activity.ts";
import { checkpointText, restoreCheckpoint } from "./checkpoint.ts";
import { generateDailyPlan } from "./daily-plan.ts";
import { recentDays } from "./game.ts";
import {
  advanceLearning,
  beginLearning,
  beginLessonPractice,
  emptyLearning,
  parseLearning,
  updateLessonPractice,
} from "./learning.ts";
import { beginMilestone, updateMilestone } from "./milestones.ts";
import {
  emptyProfileSnapshot,
  mergeProfileSnapshots,
  parseProfileBackup,
  profileBackupText,
  profileSnapshotHasData,
} from "./profile-snapshot.ts";
import { closeSession, skipItem, startSession } from "./session.ts";
import { defaultProgress } from "./storage.ts";

const day = "2026-09-05";
const id = "guitar-first-sound";

test("only explicit attempts in written lessons, guided practice and pieces add practice days", () => {
  let learning = advanceLearning(beginLearning(emptyLearning(), id), id, day);
  assert.deepEqual(learning.practiceLog, {});
  learning = advanceLearning(learning, id, day);
  assert.deepEqual(learning.practiceLog, { [day]: { guitar: ["lesson"] } });
  const piano = "piano-find-c";
  learning = beginLessonPractice(learning, piano);
  learning = updateLessonPractice(learning, piano, { type: "guide", guide: "pulse" }, day);
  learning = beginMilestone(learning, "piano");
  learning = updateMilestone(learning, "piano", { type: "settings", scope: "first" }, day);
  assert.equal(learning.practiceLog[day].piano, undefined);
  learning = updateLessonPractice(learning, piano, { type: "attempt" }, day);
  learning = updateMilestone(learning, "piano", { type: "attempt" }, day);
  learning = updateMilestone(learning, "piano", { type: "attempt" }, day);
  learning = updateMilestone(
    learning,
    "piano",
    { type: "reflect", reflection: "exploring" },
    "2026-09-06",
  );
  const restored = parseLearning(JSON.stringify(learning));
  assert.deepEqual(restored.practiceLog, {
    [day]: { guitar: ["lesson"], piano: ["lesson", "piece"] },
  });
  assert.equal(restored.records[piano].completedOn, undefined);
  assert.equal(restored.milestones.piano?.saved, undefined);
});

test("a paused visual attempt is eligible for confirmation after reload, ordinary skips are not", () => {
  const progress = defaultProgress();
  const initial = startSession(progress, generateDailyPlan(progress, day));
  const skipped = skipItem(initial);
  assert.equal(skipped.visualAttempts, undefined);
  const visual = skipItem(skipped, "visual");
  const text = checkpointText(visual, progress);
  const resumed = restoreCheckpoint(text, progress, "guitar", day);
  assert.ok(resumed);
  assert.equal(resumed.visualAttempts, 1);
  const outcome = closeSession(progress, skipItem(resumed));
  assert.equal(outcome.result.visualAttempts, 1);
  assert.equal(outcome.result.xp, 0);
  assert.deepEqual(outcome.progress, defaultProgress());
  assert.deepEqual(outcome.result.items, []);
  const forged = JSON.stringify({ ...JSON.parse(text), visualAttempts: 3 });
  assert.equal(restoreCheckpoint(forged, progress, "guitar", day), null);
  const confirmed = recordPractice(emptyLearning(), "guitar", "loop", day);
  assert.equal(recordPractice(confirmed, "guitar", "loop", day), confirmed);
  assert.equal(suiteActivity({}, day, confirmed.practiceLog).count, 1);
  assert.deepEqual(outcome.progress, defaultProgress());
});

test("the week counts unique dates across sources while the calendar and history stay instrument-specific", () => {
  const apps = {
    guitar: {
      ...defaultProgress(),
      dailyComplete: { [day]: true, "2026-09-01": true },
      history: [{ date: day, xp: 20, accuracy: 0.75 }],
    },
  };
  const log = mergePracticeLogs({
    [day]: { guitar: ["lesson"], bass: ["loop"] },
    "2026-09-03": { bass: ["piece"] },
    "2026-09-06": { bass: ["loop"] },
    "2026-08-29": { bass: ["lesson"] },
  });
  const week = suiteActivity(apps, day, log);
  assert.equal(week.count, 3);
  assert.equal(week.held, true);
  const days = instrumentActivity(apps, log, "guitar", day);
  assert.equal(days.length, 28);
  assert.equal(days.filter((d) => d.on).length, 2);
  assert.deepEqual(days.at(-1), { key: day, scored: true, reported: ["lesson"], on: true });
  const feed = practiceHistory(apps, log, 8, "guitar");
  assert.deepEqual(
    feed.map((item) => item.kind),
    ["lesson", "scored"],
  );
  assert.equal("accuracy" in feed[0], false);
  assert.equal("xp" in feed[0], false);
  assert.equal(apps.guitar.history.length, 1);
});

test("backup and cloud merge preserve confirmed practice without converting it into scores", () => {
  const local = emptyProfileSnapshot();
  const cloud = emptyProfileSnapshot();
  local.learning = recordPractice(local.learning, "guitar", "loop", day);
  assert.equal(profileSnapshotHasData(local), true);
  cloud.learning = recordPractice(cloud.learning, "guitar", "piece", day);
  cloud.learning = recordPractice(cloud.learning, "bass", "lesson", day);
  const merged = mergeProfileSnapshots(local, cloud, emptyProfileSnapshot());
  const copy = parseProfileBackup(profileBackupText(merged));
  assert.deepEqual(copy?.learning.practiceLog, {
    [day]: { guitar: ["piece", "loop"], bass: ["lesson"] },
  });
  assert.deepEqual(copy?.suite.apps.guitar, defaultProgress());
  assert.deepEqual(
    mergeProfileSnapshots(merged, cloud).learning.practiceLog,
    merged.learning.practiceLog,
  );
});

test("old saves never infer attempts from playback, and imported practice days are bounded and validated", () => {
  assert.deepEqual(parseLearning('{"version":1,"records":{}}').practiceLog, {});
  assert.deepEqual(
    mergePracticeLogs(null, {
      "2026-02-30": { guitar: ["piece"] },
      [day]: { guitar: ["other", null, "loop", "loop"], bass: 1, missing: ["piece"] },
    }),
    { [day]: { guitar: ["loop"] } },
  );
  const days = recentDays(day, 90);
  const log = mergePracticeLogs(
    Object.fromEntries(days.map((date) => [date, { guitar: ["piece"] }])),
  );
  assert.deepEqual(Object.keys(log), days.slice(-60));
});
