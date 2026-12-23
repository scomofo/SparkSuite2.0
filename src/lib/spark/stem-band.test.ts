import assert from "node:assert/strict";
import { test } from "node:test";
import { PRACTICE_TEMPOS } from "./lesson-practice.ts";
import { BAND_BARS, BAND_PARTS, BAND_RATE, bandTempo, renderBand } from "./stem-band.ts";

test("the backing arrangement mirrors the guitar piece and accepts only supported tempos", () => {
  assert.deepEqual(
    BAND_BARS.map((cue) => [cue.beat, cue.chord]),
    [
      [0, "Em"],
      [4, "G"],
      [8, "Em"],
      [12, "Em"],
    ],
  );
  assert.deepEqual(BAND_BARS[0].notes, [40, 47, 52, 55, 59, 64]);
  assert.deepEqual(BAND_BARS[1].notes, [43, 47, 50, 55, 59, 67]);
  for (const bpm of PRACTICE_TEMPOS) assert.equal(bandTempo(String(bpm)), bpm);
  for (const invalid of [null, -1, "fast", 41, 1000, {}, NaN]) assert.equal(bandTempo(invalid), 60);
});

test("locally synthesized stems sound on every downbeat, align and leave headroom", () => {
  for (const bpm of [40, 70, 100]) {
    const tracks = renderBand(bpm);
    const beat = (BAND_RATE * 60) / bpm;
    for (const part of BAND_PARTS) {
      const samples = tracks[part];
      assert.equal(samples.length, Math.round(16 * beat));
      assert.equal(Math.abs(samples[0]), 0);
      assert.equal(Math.abs(samples.at(-1)!), 0);
      for (const n of [0, 4, 8, 12]) {
        const onset = Math.round(n * beat);
        assert.ok(samples.subarray(onset, onset + 1200).some((s) => Math.abs(s) > 0.01));
      }
    }
    const { guitar, bass, drums } = tracks;
    for (const n of [1, 5, 9]) {
      assert.ok(
        guitar.subarray(Math.round(n * beat), Math.round((n + 3) * beat)).every((s) => s === 0),
      );
    }
    for (let i = 0; i < guitar.length; i++) {
      assert.ok(Math.abs(guitar[i] + bass[i] + drums[i]) < 1);
    }
  }
});
