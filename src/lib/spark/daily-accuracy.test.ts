import assert from "node:assert/strict";
import test from "node:test";
import { generateDailyPlan } from "./daily-plan.ts";
import { INSTRUMENTS, instrumentById, lessonsFor, withSurface, type InstrumentId } from "./instruments.ts";
import { dailyListenPrompt, rhythmRead } from "./nafme.ts";
import {
  buildTimeline, consumeHit, cueExpirySec, demoExcerpt, groupDrumStrikes, matchesDetectedNote,
  patternEndSec, pendingOnsets, summarizeItem,
} from "./practice.ts";
import {
  closeSession, completeItem, recordHit, recordMiss, skipItem, startSession,
} from "./session.ts";
import { defaultProgress } from "./storage.ts";
import { beatsPerBarOf } from "./types.ts";
import { patternInWords } from "./udl.ts";

const day = "2026-12-13";
const first = (instrument: InstrumentId) => generateDailyPlan(defaultProgress(), day, instrument);

function exercise(instrument: InstrumentId, id: string) {
  const lesson = lessonsFor(instrument).find((candidate) => candidate.id === id)!;
  return withSurface(
    { ...lesson, lessonId: id, subtitle: "", durationSec: 1 },
    instrumentById(instrument),
  );
}

test("first guitar demo, instructions and targets use the same six strings and one downstroke per bar", () => {
  const [warmup, em, bus] = first("guitar").items;
  const strings = instrumentById("guitar").stringNames;
  const expected = ["E", "A", "D", "G", "B", "e"];
  assert.deepEqual(demoExcerpt(warmup).notes.map((note) => strings[note.string!]), expected);
  buildTimeline(warmup).forEach((n, i) => assert.equal(strings[n.string!], expected[i % 6]));
  for (const item of [em, bus]) {
    assert.deepEqual(rhythmRead(item.pattern), ["↓", "·", "·", "·"]);
    assert.equal(patternInWords(item.pattern), "down on beat one of each bar");
    const events = buildTimeline(item);
    assert.equal(events.length, item.bars);
    assert.ok(events.every((n) => n.beat === 0 && n.kind === "down"));
    assert.ok(item.criteria?.some((line) => line.includes("once")));
  }
  assert.deepEqual(buildTimeline(bus).map((n) => n.chord), ["Em", "Em", "Em", "Em", "G", "G", "G", "G"]);
  const demo = demoExcerpt(bus);
  assert.deepEqual(demo.notes.map((n) => n.chord), ["Em", "G"]);
  assert.equal(demo.beats, 8);
  assert.ok(Math.abs(demo.notes[1].t - 240 / bus.bpm) < 0.001);
});

test("playing the written guitar beats earns full timing credit and only actual errors cost hits", () => {
  const plan = first("guitar");
  for (const [index, item] of plan.items.entries()) {
    const beats = index === 0
      ? Array.from({ length: 32 }, (_, i) => i)
      : [0, 4, 8, 12, 16, 20, 24, 28];
    function judge(played: number[]) {
      const remaining = buildTimeline(item);
      let hits = 0;
      let extra = 0;
      for (const beat of played) {
        const verdict = consumeHit(remaining, beat * 60 / item.bpm, item.windowMs);
        if (!verdict.hit) {
          extra++;
          continue;
        }
        assert.equal(verdict.judge, "perfect");
        hits++;
        remaining.splice(verdict.index, 1);
      }
      return summarizeItem(item, hits, extra + remaining.length);
    }
    const perfect = judge(beats);
    assert.equal(perfect.hits, beats.length);
    assert.equal(perfect.accuracy, 1);
    assert.equal(perfect.stars, 3);
    assert.equal(judge(beats.slice(1)).misses, 1);
    assert.equal(judge([0, 0.5, ...beats.slice(1)]).misses, 1);
  }
});

test("daily time follows the chart and count-ins after tempo and bar overrides", () => {
  for (const { id } of INSTRUMENTS) {
    const progress = defaultProgress();
    progress.history.push({ date: day, xp: 40, accuracy: 0.36 });
    progress.lastAccuracy = 0.36;
    for (const plan of [first(id), generateDailyPlan(progress, day, id)]) {
      let seconds = 0;
      for (const item of plan.items) {
        assert.equal(item.durationSec, Math.round(patternEndSec(item)), item.lessonId);
        seconds += patternEndSec(item) + 60 * beatsPerBarOf(item) / item.bpm;
      }
      assert.equal(plan.minutes, Math.max(1, Math.round(seconds / 60)));
    }
  }
});

test("a full silent loop cannot change XP, streak, mastery or history", () => {
  const progress = defaultProgress();
  let session = startSession(progress, first("guitar"));
  for (const item of session.plan.items) {
    for (const _note of buildTimeline(item)) session = recordMiss(session);
    session = completeItem(session);
  }
  const closed = closeSession(progress, session);
  assert.equal(closed.result.xp, 0);
  assert.equal(closed.result.noHitAttempts, 3);
  assert.deepEqual(closed.result.items, []);
  assert.strictEqual(closed.progress, progress);
});

test("only exercises with credited hits enter mastery and a mixed loop gets no full-loop bonus", () => {
  const progress = defaultProgress();
  const start = startSession(progress, first("guitar"));
  const silent = completeItem(recordMiss(start));
  const em = completeItem(recordHit(silent));
  const closed = closeSession(progress, completeItem(recordMiss(em)));
  assert.deepEqual(Object.keys(closed.progress.mastery), ["lesson_guitar_em_chord_01"]);
  assert.equal(closed.result.noHitAttempts, 2);
  assert.equal(closed.result.xp, em.results[1].xp);
  assert.ok(generateDailyPlan(closed.progress, day).items.some((item) =>
    item.lessonId === "lesson_guitar_orientation_01"));
});

test("visual exercise playback and a skip stay distinct and neither awards a score", () => {
  const progress = defaultProgress();
  const session = skipItem(skipItem(skipItem(startSession(progress, first("guitar")), "visual")));
  const closed = closeSession(progress, session);
  assert.equal(closed.result.visualAttempts, 1);
  assert.equal(closed.result.noHitAttempts, undefined);
  assert.equal(closed.result.xp, 0);
  assert.strictEqual(closed.progress, progress);
});

test("piano notes one semitone off and the wrong bass root cannot pass", () => {
  const scale = buildTimeline(exercise("piano", "lesson_piano_scale_c_01"));
  assert.equal(scale.length, 30);
  for (const cue of scale) {
    const notes = cue.notes!;
    assert.equal(matchesDetectedNote(notes, notes[0]), true);
    assert.equal(matchesDetectedNote(notes, notes[0] + 1), false);
    assert.equal(matchesDetectedNote(notes, notes[0] - 1), false);
  }
  const [pulse, root, song] = first("bass").items;
  assert.ok(buildTimeline(pulse).every((n) => n.string === 0));
  assert.ok(buildTimeline(root).every((n) => n.notes?.[0] === 28));
  assert.deepEqual([...new Set(buildTimeline(song).map((n) => n.notes?.[0]))], [28, 31]);
  assert.ok(buildTimeline(song).every((n) => !matchesDetectedNote(n.notes!, 33)));
});

test("a 150 ms onset cannot settle a four-beat vocal hold and all eight expire before summary", () => {
  const held = first("vocals").items[2];
  const notes = buildTimeline(held);
  assert.equal(notes.length, 8);
  const onsets = pendingOnsets(notes, new Set());
  for (const note of notes) {
    assert.equal(consumeHit(onsets, note.t + 0.15, held.windowMs).hit, false);
    assert.ok(cueExpirySec(note, held.bpm, held.windowMs!) <= patternEndSec(held) + 1e-6);
  }
});

test("four on the floor keeps the kick under the snare and scores one combined mic attack", () => {
  const four = first("drums").items[2];
  const demo = demoExcerpt(four);
  assert.deepEqual(demo.notes.map((n) => [n.beat, n.string]), [
    [0, 0], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1],
  ]);
  const grouped = groupDrumStrikes(demo.notes);
  assert.equal(grouped.length, 4);
  assert.deepEqual(grouped[1].pads, [0, 1]);
  assert.deepEqual(grouped[3].pads, [0, 1]);
  assert.equal(demo.notes[1].pads, undefined, "do not alter the written arrangement");
  const hat = buildTimeline(exercise("drums", "lesson_drums_hat_foot_01"));
  const strikes = groupDrumStrikes(hat);
  assert.equal(hat.length, 48);
  assert.equal(strikes.length, 32);
  assert.deepEqual(strikes[1].pads, [1, 2]);
  assert.equal(strikes.filter((strike) => strike.pads).length, 16);
});

test("daily listening has equal same and different pairs over four days and survives reload", () => {
  for (const instrument of INSTRUMENTS) {
    for (const lesson of lessonsFor(instrument.id)) {
      if (!lesson.listenPrompt) continue;
      const answers = [13, 14, 15, 16].map((d) => {
        const date = `2026-12-${d}`;
        const pair = dailyListenPrompt(lesson.listenPrompt!, date, lesson.id);
        assert.deepEqual(pair, dailyListenPrompt(lesson.listenPrompt!, date, lesson.id));
        assert.equal(pair.answer, pair.a === pair.b ? "same" : "different");
        return pair.answer;
      });
      assert.equal(answers.filter((a) => a === "same").length, 2);
    }
  }
});

test("a complete path rotates two distinct songs without repeating the last exercise", () => {
  for (const { id } of INSTRUMENTS) {
    const progress = defaultProgress();
    progress.history.push({ date: day, xp: 60, accuracy: 1 });
    progress.lastAccuracy = 1;
    for (const lesson of lessonsFor(id)) progress.mastery[lesson.id] = 1;
    const plan = generateDailyPlan(progress, day, id);
    const tomorrow = generateDailyPlan(progress, "2026-12-14", id);
    assert.deepEqual(generateDailyPlan(progress, day, id), plan);
    assert.deepEqual(plan.items.slice(1).map((item) => item.type), ["song", "song"], id);
    assert.equal(new Set(plan.items.map((item) => item.lessonId)).size, 3, id);
    assert.notEqual(plan.items[1].lessonId, tomorrow.items[1].lessonId, id);
    for (const item of plan.items) assert.ok(buildTimeline(item).length, item.title);
  }
});

test("repeated difficulty keeps the foundation and adds a short familiar guitar change", () => {
  const progress = defaultProgress();
  progress.lastAccuracy = 0.5;
  for (const date of ["2026-12-11", "2026-12-12"]) {
    progress.history.push({ date, xp: 10, accuracy: 0.5 });
  }
  const notes = [day, "2026-12-14"].map((date) => {
    const plan = generateDailyPlan(progress, date);
    assert.equal(plan.items[2].lessonId, "lesson_guitar_orientation_01");
    const retry = plan.items[1];
    assert.equal(retry.bars, 2);
    assert.ok(retry.bpm < 70);
    return buildTimeline(retry).map((cue) => cue.chord);
  });
  assert.deepEqual(notes.sort(), [["Em", "Em"], ["Em", "G"]]);
  assert.deepEqual(progress.mastery, {});
});
