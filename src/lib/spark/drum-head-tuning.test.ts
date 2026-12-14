import assert from "node:assert/strict";
import test from "node:test";
import { DrumTapDetector } from "./drum-head-tuning.ts";

const rate = 48000;
const size = 4096;
// A resolved spectral peak between two bins and the recent per-frame tap envelope.
function frames(hz: number | null, levels: number[], detector = new DrumTapDetector(), start = 0) {
  const spectrum = new Float32Array(size / 2).fill(-45);
  if (hz !== null) {
    const peak = (hz * size) / rate;
    for (let i = 0; i < spectrum.length; i++) {
      spectrum[i] = Math.max(-100, -23 - 5 * (i - peak) ** 2);
    }
  }
  return levels
    .map((level, i) =>
      detector.measure(new Float32Array(size).fill(level), spectrum, rate, start + 25 * i),
    )
    .filter((pitch) => pitch !== null);
}

test("measures one stable ringing mode per decaying lug tap and resolves a second lug", () => {
  const detector = new DrumTapDetector();
  const tap = [0, 0.2, 0.14, 0.09, 0.06, 0.02, 0];
  const first = frames(185, tap, detector);
  const second = frames(190, tap, detector, 450);
  assert.equal(first.length, 1);
  assert.equal(second.length, 1);
  assert.ok(Math.abs(first[0] - 185) < 0.1);
  assert.ok(Math.abs(second[0] - 190) < 0.1);
});

test("silence, an unpitched impact and an unchanging background tone give no tap reading", () => {
  assert.deepEqual(frames(185, [0, 0, 0, 0, 0]), []);
  assert.deepEqual(frames(null, [0, 0.2, 0.12, 0.08, 0.03, 0]), []);
  assert.deepEqual(frames(185, [0.05, 0.05, 0.05, 0.05, 0.05]), []);
});

test("an early peak on the attack cannot bias a settled 185 Hz lug reading", () => {
  const detector = new DrumTapDetector();
  const levels = [0, 0.2, 0.17, 0.13, 0.11, 0.08, 0.06, 0.03];
  const peaks = [185, 185, 185, 185, 182.8, 185, 185, 185];
  const detected = levels.flatMap((level, i) => frames(peaks[i], [level], detector, 25 * i));
  assert.equal(detected.length, 1);
  assert.ok(Math.abs(1200 * Math.log2(detected[0] / 185)) < 2);
});

test("identical decaying, inharmonic lug taps match across capture-frame offsets", () => {
  // Blackman window used by Web Audio. A Goertzel transform evaluates the bins
  // containing the fixture's three modes without depending on an FFT library.
  const window = Float64Array.from(
    { length: size },
    (_, i) =>
      0.42 - 0.5 * Math.cos((2 * Math.PI * i) / size) + 0.08 * Math.cos((4 * Math.PI * i) / size),
  );
  const bins = Array.from({ length: 48 }, (_, i) => 2 * Math.cos((2 * Math.PI * i) / size));
  const strike = Float32Array.from({ length: Math.ceil(rate * 0.52) }, (_, i) => {
    const t = i / rate;
    return [
      [1, 0.34, 0.11],
      [1.59, 0.07, 0.06],
      [2.14, 0.04, 0.045],
    ].reduce(
      (sample, [ratio, amp, decay]) =>
        sample +
        amp *
          Math.sin(2 * Math.PI * 185 * ratio * t) *
          Math.min(1, t / 0.002) *
          Math.exp(-Math.max(0, t - 0.003) / decay),
      0,
    );
  });
  const estimates: number[] = [];
  for (let offset = 0; offset < 33; offset += 1.25) {
    const detector = new DrumTapDetector();
    for (let now = offset; now < 400; now += 1000 / 30) {
      const first = Math.round((now * rate) / 1000) - size;
      const samples = Float32Array.from({ length: size }, (_, i) => strike[first + i] ?? 0);
      const weighted = window.map((w, i) => w * samples[i]);
      const spectrum = new Float32Array(size / 2).fill(-Infinity);
      bins.forEach((coefficient, bin) => {
        let previous = 0,
          older = 0;
        for (const sample of weighted) {
          const next = sample + coefficient * previous - older;
          older = previous;
          previous = next;
        }
        const power = previous ** 2 + older ** 2 - coefficient * previous * older;
        spectrum[bin] = 10 * Math.log10(power / size ** 2);
      });
      const hz = detector.measure(samples, spectrum, rate, now);
      if (hz !== null) {
        estimates.push(hz);
        break;
      }
    }
  }
  assert.equal(estimates.length, 27);
  assert.ok(estimates.every((hz) => Math.abs(1200 * Math.log2(hz / 185)) < 3));
  const spreadCents = 1200 * Math.log2(Math.max(...estimates) / Math.min(...estimates));
  assert.ok(spreadCents < 3, `Identical lug taps spread ${spreadCents} cents`);
});
