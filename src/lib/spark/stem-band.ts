import { midiToFreq } from "./instruments.ts";
import { PRACTICE_TEMPOS } from "./lesson-practice.ts";
import { musicalMilestone } from "./milestones.ts";

// The guide and the band use the exact same voicings and downbeats as the first piece.
const piece = musicalMilestone("guitar");
export const BAND_TITLE = piece.title;
export const BAND_BARS = piece.cues.filter((cue) => cue.notes?.length && cue.chord);
export const BAND_PARTS = ["drums", "bass", "guitar"] as const;
export const BAND_RATE = 24_000;

export function bandTempo(value: unknown) {
  const bpm = typeof value === "string" ? Number(value) : value;
  return PRACTICE_TEMPOS.find((tempo) => tempo === bpm) ?? piece.bpm;
}

/** Render three mono stems locally. Every onset is measured from sample zero. */
export function renderBand(tempo: number) {
  const seconds = 60 / bandTempo(tempo);
  const length = Math.round(BAND_RATE * seconds * piece.beats);
  const guitar = new Float32Array(length);
  const bass = new Float32Array(length);
  const drums = new Float32Array(length);
  const tau = 2 * Math.PI;

  function add(
    track: Float32Array,
    start: number,
    duration: number,
    sample: (t: number) => number,
  ) {
    const first = Math.round(start * BAND_RATE);
    const end = Math.min(length, first + Math.round(duration * BAND_RATE));
    for (let i = first; i < end; i++) {
      const t = (i - first) / BAND_RATE;
      const envelope = Math.min(1, t * 500, (end - 1 - i) / (0.012 * BAND_RATE));
      track[i] += envelope * sample(t);
    }
  }

  for (const cue of BAND_BARS) {
    const notes = cue.notes!;
    const downbeat = cue.beat * seconds;
    notes.forEach((midi, string) => {
      const pitch = tau * midiToFreq(midi);
      const delay = string * 0.009;
      add(guitar, downbeat + delay, (cue.duration ?? 1.8) * seconds - delay, (t) => {
        const phase = pitch * t;
        const harmonics = 0.42 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase);
        return 0.047 * Math.exp(-1.9 * t) * (Math.sin(phase) + harmonics * Math.exp(-5 * t));
      });
    });

    // Root on one, fifth on three. Sustain the last root through the ending.
    const last = cue.beat === piece.beats - 4;
    const root = notes[0] - 12;
    for (const beat of last ? [0] : [0, 2]) {
      const pitch = tau * midiToFreq(root + (beat === 0 ? 0 : 7));
      add(
        bass,
        downbeat + beat * seconds,
        seconds * (last ? 3.7 : 1.7),
        (t) => 0.17 * Math.exp(-1.5 * t) * (Math.sin(pitch * t) + 0.52 * Math.sin(2 * pitch * t)),
      );
    }
  }

  // A soft backbeat with a short, high-passed noise burst on each eighth.
  let seed = 31;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  for (let beat = 0; beat < piece.beats; beat++) {
    if (beat % 2 === 0) {
      add(
        drums,
        beat * seconds,
        0.3,
        (t) => 0.23 * Math.exp(-15 * t) * Math.sin(tau * (55 * t + 2 * (1 - Math.exp(-50 * t)))),
      );
    } else {
      add(
        drums,
        beat * seconds,
        0.22,
        (t) => Math.exp(-22 * t) * (0.105 * noise() + 0.08 * Math.sin(tau * 185 * t)),
      );
    }
    for (const half of [0, 0.5]) {
      let previous = 0;
      add(drums, (beat + half) * seconds, 0.09, (t) => {
        const n = noise();
        const filtered = n - previous;
        previous = n;
        return (half ? 0.025 : 0.046) * filtered * Math.exp(-43 * t);
      });
    }
  }
  return { drums, bass, guitar };
}
