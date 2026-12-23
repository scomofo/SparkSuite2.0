import { practiceTempo } from "./lesson-practice.ts";

/** Only the distance between two on-screen taps is kept. No audio or wall clock. */
export type ChangeTiming = { bpm: number; elapsedMs: number };

export function changeTiming(bpm: unknown, elapsedMs: unknown): ChangeTiming | undefined {
  if (
    typeof bpm !== "number" ||
    bpm !== practiceTempo(bpm) ||
    typeof elapsedMs !== "number" ||
    !Number.isInteger(elapsedMs) ||
    elapsedMs < 1 ||
    elapsedMs > (6 * 60_000) / bpm
  )
    return;
  return { bpm, elapsedMs };
}

export function changeOffset(take: ChangeTiming) {
  return Math.round(take.elapsedMs - (4 * 60_000) / take.bpm);
}

export function parseChangeTimings(raw: unknown): ChangeTiming[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-2).flatMap((take) => changeTiming(take?.bpm, take?.elapsedMs) ?? []);
}
