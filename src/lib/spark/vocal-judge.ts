import { midiToFreq } from "./instruments.ts";

/**
 * Judging for bespoke daily vocals cues (instrument-patterns.ts
 * VOCAL_DAILY_CUES). The lab's PitchMatch needle already uses this rule —
 * |cents| < 20 against the target — and the daily path now uses the same
 * standard on the tracker's UNROUNDED frequency, so an octave error or a
 * quarter-tone miss fails instead of rounding into a pass.
 */
export const VOCAL_CENTS_TOLERANCE = 20;

/** Signed distance from the expected note, in cents. NaN for unusable input. */
export function centsFromExpected(frequencyHz: number, expectedMidi: number): number {
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) return Number.NaN;
  return 1200 * Math.log2(frequencyHz / midiToFreq(expectedMidi));
}

export function pitchWithinTolerance(
  frequencyHz: number,
  expectedMidi: number,
  toleranceCents: number = VOCAL_CENTS_TOLERANCE,
): boolean {
  const cents = centsFromExpected(frequencyHz, expectedMidi);
  return Number.isFinite(cents) && Math.abs(cents) <= toleranceCents;
}

// The tracker produces a pitch roughly every 50 ms. A reading can account for
// up to one such interval on either side, including at the cue boundaries.
const SAMPLE_REACH_MS = 50;

/** Allow a short breath, require the target pitch for half the judged time,
 * and check that the singer is still on pitch during the final quarter. */
export class VocalHoldJudge {
  readonly expectedMidi: number;
  readonly startMs: number;
  readonly endMs: number;
  private sampleCount = 0;
  private inTuneCount = 0;
  private lastVoicedMs: number | null = null;
  private lastInTuneMs = Number.NEGATIVE_INFINITY;
  private voicedMs = 0;
  private inTuneMs = 0;

  constructor(expectedMidi: number, startMs: number, endMs: number) {
    this.expectedMidi = expectedMidi;
    this.startMs = startMs;
    this.endMs = endMs;
  }

  observe(nowMs: number, frequencyHz: number | null): void {
    if (!Number.isFinite(nowMs) || nowMs < this.startMs || nowMs > this.endMs) return;
    if (frequencyHz === null || !Number.isFinite(frequencyHz) || frequencyHz <= 0) return;
    if (this.lastVoicedMs !== null && nowMs <= this.lastVoicedMs) return;
    const inTune = pitchWithinTolerance(frequencyHz, this.expectedMidi);
    // Split the interval at its midpoint. Across a long gap, credit only
    // the time close to each measured pitch.
    const previousShare =
      this.lastVoicedMs === null ? 0 : Math.min(SAMPLE_REACH_MS, (nowMs - this.lastVoicedMs) / 2);
    const currentShare =
      this.lastVoicedMs === null ? Math.min(SAMPLE_REACH_MS, nowMs - this.startMs) : previousShare;
    this.voicedMs += previousShare + currentShare;
    if (this.lastInTuneMs === this.lastVoicedMs) this.inTuneMs += previousShare;
    if (inTune) this.inTuneMs += currentShare;
    this.lastVoicedMs = nowMs;
    this.sampleCount++;
    if (inTune) {
      this.inTuneCount++;
      this.lastInTuneMs = nowMs;
    }
  }

  get samples(): number {
    return this.sampleCount;
  }

  get inTuneSamples(): number {
    return this.inTuneCount;
  }

  passes(): boolean {
    const duration = this.endMs - this.startMs;
    if (this.lastVoicedMs === null || duration <= 0) return false;
    const tail = Math.min(SAMPLE_REACH_MS, this.endMs - this.lastVoicedMs);
    const inTuneTail = this.lastInTuneMs === this.lastVoicedMs ? tail : 0;
    return (
      this.voicedMs + tail >= duration * 0.75 &&
      this.inTuneMs + inTuneTail >= duration * 0.5 &&
      this.lastInTuneMs >= this.startMs + duration * 0.75
    );
  }
}
