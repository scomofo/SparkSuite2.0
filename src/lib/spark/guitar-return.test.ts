import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { changeOffset, parseChangeTimings } from "./change-timing.ts";
import {
  advanceLearning,
  answerLearning,
  assistLearning,
  beginLearning,
  configureLearning,
  emptyLearning,
  finishLearning,
  isDueReview,
  parseLearning,
} from "./learning.ts";
import {
  beginMilestone,
  milestoneSequence,
  musicalMilestone,
  updateMilestone,
} from "./milestones.ts";
import { nextLearningAction } from "./next-learning-action.ts";

describe("a first guitar piece across visits", () => {
  it("only describes a delayed, due check as recall", () => {
    const record = {
      step: 2 as const,
      completedOn: "2026-09-01",
      lastReviewedOn: "2026-09-02",
      reviewOn: "2026-09-05",
      reviews: 1,
    };
    assert.equal(isDueReview(record, "2026-09-02"), false);
    assert.equal(isDueReview(record, "2026-09-04"), false);
    assert.equal(isDueReview(record, "2026-09-05"), true);
    assert.equal(isDueReview(record, "2026-09-06"), true);
  });
  for (const minutes of [2, 5] as const) {
    for (const assisted of [true, false]) {
      it(`reaches a piece with ${minutes} minutes and ${assisted ? "supported" : "independent"} recall`, () => {
        let data = configureLearning(emptyLearning(), "guitar", { experience: "new", minutes });
        const order: string[] = [];
        for (let day = 1; day <= 12; day++) {
          const date = `2026-09-${String(day).padStart(2, "0")}`;
          data = parseLearning(JSON.stringify(data));
          const next = nextLearningAction(data, "guitar", date);
          if (next.kind === "milestone") {
            order.push("piece");
            assert.ok(next.summary.due.length > 0, "Earlier recall is still due");
            break;
          }
          const id = next.lesson.id;
          order.push(next.reason);
          data = beginLearning(data, id);
          if (data.records[id].step === 0) {
            data = advanceLearning(data, id, date);
            data = advanceLearning(data, id, date);
            if (minutes === 2) continue;
          }
          if (assisted && data.records[id].completedOn) data = assistLearning(data, id);
          data = finishLearning(answerLearning(data, id, next.lesson.answer), id, date);
        }
        assert.deepEqual(
          order,
          minutes === 5
            ? ["new", "review", "new", "review", "new", "piece"]
            : ["new", "resume", "review", "new", "resume", "review", "new", "resume", "piece"],
        );
        assert.equal(
          Object.keys(data.practiceLog).length,
          3,
          "Only the three explicit attempts count",
        );
        assert.equal(data.records["guitar-first-sound"].reviews === 0, assisted);
      });
    }
  }
  it("offers a real eight-beat change and a safe retry without overwriting the saved arrangement", () => {
    const piece = musicalMilestone("guitar");
    for (const variation of [false, true]) {
      const actual = milestoneSequence(piece, variation, "change");
      assert.equal(actual.beats, 8);
      assert.deepEqual(
        actual.cues.filter((c) => c.notes).map((c) => [c.beat, c.chord]),
        variation
          ? [
              [0, "Em"],
              [2, "Em"],
              [4, "G"],
              [6, "G"],
            ]
          : [
              [0, "Em"],
              [4, "G"],
            ],
      );
    }
    let data = beginMilestone(emptyLearning(), "guitar");
    data = updateMilestone(data, "guitar", {
      type: "settings",
      variation: true,
      guide: "silent",
      bpm: 70,
    });
    data = updateMilestone(data, "guitar", { type: "attempt" });
    data = updateMilestone(data, "guitar", { type: "reflect", reflection: "exploring" });
    data = updateMilestone(data, "guitar", { type: "save" });
    const saved = data.milestones.guitar!.saved;
    data = updateMilestone(data, "guitar", { type: "simplify" });
    data = parseLearning(JSON.stringify(data));
    const retry = data.milestones.guitar!;
    assert.equal(retry.scope, "change");
    assert.equal(retry.bpm, 60);
    assert.equal(retry.variation, false);
    assert.equal(retry.guide, "silent");
    assert.equal(nextLearningAction(data, "guitar").kind, "milestone");
    const attempted = updateMilestone(data, "guitar", { type: "attempt" });
    assert.equal(attempted.milestones.guitar?.phase, "play");
    assert.equal(attempted.milestones.guitar?.scope, "whole");
    assert.deepEqual(attempted.milestones.guitar?.saved, saved);
    assert.equal(updateMilestone(attempted, "guitar", { type: "save" }), attempted);
    const piano = beginMilestone(emptyLearning(), "piano");
    assert.equal(updateMilestone(piano, "piano", { type: "simplify" }), piano);
  });
  it("keeps only the latest two tap intervals without asserting a performance", () => {
    let data = beginMilestone(emptyLearning(), "guitar");
    for (const elapsedMs of [3800, 4100, 3999]) {
      data = updateMilestone(data, "guitar", { type: "tap", bpm: 60, elapsedMs });
    }
    data = parseLearning(JSON.stringify(data));
    assert.deepEqual(data.milestones.guitar?.changes?.map(changeOffset), [100, -1]);
    assert.deepEqual(data.practiceLog, {});
    assert.equal(data.milestones.guitar?.firstBarTried, false);
    assert.equal(data.milestones.guitar?.saved, undefined);
    assert.equal(updateMilestone(data, "guitar", { type: "tap", bpm: 50, elapsedMs: 4000 }), data);
    assert.deepEqual(
      parseChangeTimings([
        { bpm: 100, elapsedMs: 3610 },
        { bpm: 0, elapsedMs: 6 },
      ]),
      [],
    );
    assert.deepEqual(parseChangeTimings([{ bpm: 60, elapsedMs: 0 }, null]), []);
  });
});
