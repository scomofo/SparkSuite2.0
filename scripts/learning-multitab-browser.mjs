import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { evidenceDirectory, evidencePath } from "./evidence-paths.mjs";

const url = new URL("/learn", process.argv[2] ?? "http://127.0.0.1:8083").href;
const key = "sparksuite.learning.v1";
const label = process.argv[3] ?? "dev";
const restoreJournal = "sparksuite.restore.pending.v1";
function holdLearningLock(page) {
  return page.evaluate((key) => new Promise((acquired) => {
    void navigator.locks.request(key, () => new Promise((release) => {
      window.releaseLearningTestLock = release;
      acquired();
    }));
  }), key);
}
const releaseLearningLock = (page) => page.evaluate(() => window.releaseLearningTestLock());
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    window.addEventListener("storage", (event) => {
      if (window.deferLearningStorageEvents && event.key === "sparksuite.learning.v1") {
        event.stopImmediatePropagation();
      }
    });
  });
  const [guitar, piano] = await Promise.all([context.newPage(), context.newPage()]);
  const start = (page) => page.getByRole("button", { name: "Start learning", exact: true });
  const instrument = (page) => page.getByRole("combobox", { name: "Learning instrument" });
  for (const page of [guitar, piano]) {
    await page.goto(url);
    await start(page).waitFor();
  }

  await start(guitar).click();
  await guitar.getByRole("button", { name: "Let me try it", exact: true }).click();
  await guitar.waitForFunction((key) =>
    JSON.parse(localStorage.getItem(key))?.records["guitar-first-sound"]?.step === 1, key);
  await instrument(piano).selectOption("piano");
  await start(piano).click();
  await piano.waitForFunction((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    return data?.records["piano-find-c"]?.step === 0 && data.records["guitar-first-sound"]?.step === 1;
  }, key);
  // A remote change is visible to the mounted tab without reloading the document.
  await instrument(guitar).selectOption("piano");
  await guitar.getByRole("button", { name: "Let me try it", exact: true }).waitFor();

  // Queue two UI actions behind the same origin-wide lock, then let both save.
  await instrument(guitar).selectOption("bass");
  await instrument(piano).selectOption("violin");
  await holdLearningLock(guitar);
  await Promise.all([start(guitar).click(), start(piano).click()]);
  const before = await guitar.evaluate((key) => JSON.parse(localStorage.getItem(key)).active, key);
  assert.deepEqual(Object.keys(before).sort(), ["guitar", "piano"]);
  // If a tab closes before its lock is granted, it must not have claimed the step was saved.
  const closing = await context.newPage();
  await closing.goto(url);
  await instrument(closing).selectOption("banjo");
  await start(closing).click();
  await closing.getByText("Saving your learning progress…").waitFor();
  assert.equal(await closing.getByRole("button", { name: "Let me try it", exact: true }).count(), 0);
  // A normal close offers the learner a chance to stay until the write finishes.
  await Promise.all([
    closing.waitForEvent("dialog", { timeout: 5000 }).then(async (dialog) => {
      assert.equal(dialog.type(), "beforeunload");
      await dialog.dismiss();
    }),
    closing.close({ runBeforeUnload: true }),
  ]);
  assert.equal(closing.isClosed(), false);
  await closing.close();
  await releaseLearningLock(guitar);
  await guitar.waitForFunction((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    return ["guitar", "piano", "bass", "violin"].every((id) => data?.records[data.active[id]]);
  }, key);

  // Failure to save in one tab must retain its actions while the other tab adds progress.
  await guitar.evaluate((key) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException("Quota", "QuotaExceededError");
      return write.call(this, name, value);
    };
    window.restoreLearningTestStorage = () => { Storage.prototype.setItem = write; };
  }, key);
  await guitar.getByRole("button", { name: "Let me try it", exact: true }).click();
  await guitar.getByText("This browser could not save your learning.", { exact: false }).waitFor();
  await piano.getByRole("button", { name: "Let me try it", exact: true }).click();
  await guitar.waitForFunction((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    return data.records[data.active.violin].step === 1;
  }, key);
  await guitar.evaluate(() => window.restoreLearningTestStorage());
  await guitar.getByRole("button", { name: "Continue this lesson", exact: true }).click();
  await guitar.getByRole("button", { name: "I tried it", exact: true }).click();
  await guitar.waitForFunction((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    return data.records[data.active.bass].step === 2 && data.records[data.active.violin].step === 1;
  }, key);

  await piano.evaluate((key) => localStorage.removeItem(key), key);
  await start(guitar).waitFor();
  await start(guitar).click();
  await guitar.waitForFunction((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    return Object.keys(data?.records ?? {}).length === 1 && data.active.bass;
  }, key);

  // A frozen tab can miss the event while still displaying an old step.
  await guitar.getByRole("button", { name: "Let me try it", exact: true }).waitFor();
  await guitar.evaluate(() => { window.deferLearningStorageEvents = true; });
  await piano.evaluate((key) => localStorage.removeItem(key), key);
  await guitar.getByRole("button", { name: "Let me try it", exact: true }).click();
  await start(guitar).waitFor();
  assert.equal(await guitar.evaluate((key) => localStorage.getItem(key), key), null);

  // Form controls must respond in the change event even when another tab holds
  // the lock. A later form edit must not reveal an earlier pending transition.
  const form = await context.newPage();
  const button = (name) => form.getByRole("button", { name, exact: true });
  const radio = (name) => form.getByRole("radio", { name, exact: true });
  await form.goto(new URL("/techniques?lesson=guitar-first-sound", url).href);
  await button("I tried the exercise").waitFor();
  await holdLearningLock(guitar);
  await button("I tried the exercise").click();
  await form.getByLabel("Practice tempo").selectOption("40");
  assert.equal(await form.getByLabel("Practice tempo").inputValue(), "40");
  await form.getByText("Saving your practice…").waitFor();
  assert.equal(await form.getByRole("heading", { name: "What did you notice?" }).count(), 0);
  await releaseLearningLock(guitar);
  await radio("I'd like another try").waitFor();
  await holdLearningLock(guitar);
  await radio("I'd like another try").check();
  await radio("I lost the pulse or my place").check();
  assert.equal(await radio("I lost the pulse or my place").isChecked(), true);
  await button("Save and stop").click();
  assert.equal(await form.getByRole("heading", { name: "A good place to pause." }).count(), 0);
  await releaseLearningLock(guitar);
  await form.getByRole("heading", { name: "A good place to pause." }).waitFor();
  assert.equal(await form.evaluate((key) =>
    JSON.parse(localStorage.getItem(key)).records["guitar-first-sound"].practice.retryFocus, key), "pulse");

  await form.goto(new URL("/milestone?instrument=guitar", url).href);
  await button("Start this piece").click();
  await button("I tried the whole piece").click();
  await radio("Still exploring").waitFor();
  await holdLearningLock(guitar);
  await radio("Still exploring").check();
  const note = form.getByRole("textbox", { name: /One thing for next time/ });
  await note.pressSequentially("Slow down");
  assert.equal(await note.inputValue(), "Slow down");
  await button("Save this version").click();
  assert.equal(await form.getByRole("heading", { name: "A piece to come back to." }).count(), 0);
  await releaseLearningLock(guitar);
  await form.getByRole("heading", { name: "A piece to come back to." }).waitFor();
  assert.equal(await form.evaluate((key) =>
    JSON.parse(localStorage.getItem(key)).milestones.guitar.saved.note, key), "Slow down");

  // Updating an existing profile must not offer its old starting lesson.
  await form.goto(new URL("/start", url).href);
  await form.getByLabel("Setup instrument").selectOption("piano");
  await button("Show my next step").click();
  const recommendation = form.getByRole("region", { name: "Guided learning" });
  await recommendation.getByRole("link", { name: "Adjust my starting point or time" }).click();
  await radio("Ready to create and refine").check();
  const suggested = await form.getByRole("region", { name: "Suggested starting lesson" })
    .getByRole("heading").innerText();
  await holdLearningLock(guitar);
  await button("Show my next step").click();
  await form.getByText("Preparing your next step…", { exact: true }).waitFor();
  assert.equal(await recommendation.count(), 0);
  await releaseLearningLock(guitar);
  await recommendation.getByRole("heading", { name: suggested, exact: true }).waitFor();
  await recommendation.getByRole("link", { name: "Start my next lesson" }).click();
  await form.getByRole("region", { name: "Current lesson" })
    .getByRole("heading", { name: suggested, exact: true }).waitFor();

  for (const mode of ["missing", "denied"]) {
    const fallback = await browser.newContext();
    await fallback.addInitScript((mode) => {
      Object.defineProperty(navigator, "locks", {
        value: mode === "missing" ? undefined : {
          request: () => Promise.reject(new DOMException("Denied", "SecurityError")),
        },
      });
      // Force the later writer to act on a stale view.
      window.addEventListener("storage", (event) => event.stopImmediatePropagation());
    }, mode);
    const [first, stale] = await Promise.all([fallback.newPage(), fallback.newPage()]);
    const errors = [];
    for (const p of [first, stale]) p.on("pageerror", (error) => errors.push(error.message));
    console.log(`[learning-multitab] Web Locks ${mode}: startup, stale write and reload`);
    try {
      for (const p of [first, stale]) {
        await p.goto(url);
        await start(p).waitFor();
        assert.equal(await instrument(p).isEnabled(), true);
      }
      await start(first).click();
      await first.waitForFunction((key) => {
        const data = JSON.parse(localStorage.getItem(key));
        return data?.records["guitar-first-sound"]?.step === 0;
      }, key);
      await instrument(stale).selectOption("piano");
      await start(stale).click();
      await stale.waitForFunction((key) => {
        const data = JSON.parse(localStorage.getItem(key));
        return data?.records["guitar-first-sound"]?.step === 0 &&
          data.records["piano-find-c"]?.step === 0;
      }, key);

      if (mode === "missing") {
        // Simulate an interrupted profile restore after both lessons were saved.
        // A browser with no Web Locks retains the existing recovery path.
        const saved = await stale.evaluate(({ key, restoreJournal }) => {
          const saved = localStorage.getItem(key);
          localStorage.setItem(restoreJournal, JSON.stringify([[key, saved]]));
          localStorage.removeItem(key);
          return saved;
        }, { key, restoreJournal });
        assert.ok(saved);
        await stale.reload();
        await stale.getByRole("button", { name: "Let me try it", exact: true }).waitFor();
        assert.equal(await stale.evaluate((key) => localStorage.getItem(key), key), saved);
        assert.equal(await stale.evaluate((key) => localStorage.getItem(key), restoreJournal), null);
      }
      await instrument(stale).selectOption("guitar");
      await stale.getByRole("button", { name: "Let me try it", exact: true }).waitFor();
      assert.deepEqual(errors, [], `Web Locks ${mode} must not emit page errors`);
    } catch (error) {
      mkdirSync(evidenceDirectory(), { recursive: true });
      for (const [name, p] of [["first", first], ["stale", stale]]) {
        await p.screenshot({ path: evidencePath(`learning-multitab-${label}-${mode}-${name}-failure.png`) }).catch(() => {});
        console.error(`[learning-multitab] ${mode}/${name}:`, await p.locator("body").innerText({ timeout: 2000 }).catch(() => "No body"));
      }
      console.error(`[learning-multitab] ${mode} page errors:`, errors);
      throw error;
    } finally {
      await fallback.close();
    }
  }
  console.log("Cross-tab learning updates, contention, write recovery and removal passed.");
} finally {
  await browser.close();
}
