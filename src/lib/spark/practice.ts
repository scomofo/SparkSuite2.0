import { JUDGE_WINDOWS, beatsPerBarOf, type HitJudge, type ItemResult, type PlanItem } from "./types.ts";
import {
  dailyInstrumentCues,
  drumDailyPattern,
  hasInstrumentPattern,
  type DrumDailyPattern,
} from "./instrument-patterns.ts";

export type NoteEvent = {
  t: number;
  kind: "down" | "up" | "pluck";
  string?: number;
  /** A combined kit strike can be recognised as either of its pads. */
  pads?: number[];
  chord?: string;
  bar: number;
  beat: number;
  notes?: number[];
  muted?: boolean;
  duration?: number;
  label?: string;
  detail?: string;
  /** Judged cues (vocals; violin's fingered notes; lap steel's barred notes): pitch judged on unrounded cents when the mic is live. */
  expectedMidi?: number;
  /** Bespoke vocals hold cues: beats the expected pitch must be sustained. */
  holdBeats?: number;

};

export function patternBeats(pattern: string): ("down" | "up" | "rest")[] {
  const raw = pattern.replace(/-/g, ".");
  const out: ("down" | "up" | "rest")[] = [];
  for (const ch of raw) {
    if (ch === "D") out.push("down");
    else if (ch === "U") out.push("up");
    else out.push("rest");
  }
  return out.length ? out : ["down"];
}

/**
 * True when the item drills a specific string / pad / key on each beat, so the
 * timeline carries an expected `string` and the UI shows the picker for it.
 * Listen (respond) and Make (create) passes are played with the generic
 * strum / play control, so they must never expect a specific string — the
 * generic control cannot satisfy one and every tap would be a miss.
 */
export function isPluckDrill(item: Pick<PlanItem, "type" | "process"> & { lessonId?: string }) {
  if (hasInstrumentPattern(item)) return false;
  return (item.type === "warmup" || item.type === "skill") && item.process !== "respond" && item.process !== "create";
}

/** Build an abstract exercise timeline in seconds from bar 0. */
export function buildTimeline(item: PlanItem): NoteEvent[] {
  const bpb = beatsPerBarOf(item);
  const musical = dailyInstrumentCues(item);
  let direction: "up" | "down" = "down";
  if (musical) return musical.filter((cue) => cue.notes?.length || cue.muted).map((cue) => {
    if (cue.label.includes("↑") || cue.label.includes("∨")) direction = "up";
    else if (cue.label.includes("↓") || cue.label.includes("⊓")) direction = "down";
    return {
    t: cue.beat * 60 / item.bpm,
    kind: direction,
    bar: Math.floor(cue.beat / bpb), beat: cue.beat % bpb,
    notes: cue.notes, muted: cue.muted, duration: cue.duration, label: cue.label, chord: cue.chord,
    // Judged cues (vocals; violin's fingered notes; lap steel's barred
    // notes) carry expectedMidi onto the event. The voice surface also mirrors it into `string`, that
    // surface's expected-target convention; on string instruments `string`
    // names a string index, not a pitch, so it stays unset there.
    ...(cue.expectedMidi !== undefined
      ? { expectedMidi: cue.expectedMidi, ...(item.surface === "voice" ? { string: cue.expectedMidi } : {}) }
      : {}),
    ...(cue.holdBeats !== undefined ? { holdBeats: cue.holdBeats } : {}),
    };
  });
  if (item.surface === "pads") return drumTimeline(item);
  const drill = isPluckDrill(item);
  if ((item.surface === "keys" || item.surface === "voice") && drill) {
    return keyWarmup(item);
  }

  const steps = patternBeats(item.pattern);
  const beatSec = 60 / item.bpm;
  const events: NoteEvent[] = [];
  const chordEveryBars =
    item.type === "transition"
      ? 2
      : item.chords.length
        ? Math.max(1, Math.floor(item.bars / item.chords.length) || 2)
        : 2;

  if (drill) {
    const n = Math.max(1, item.stringCount ?? 6);
    for (let bar = 0; bar < item.bars; bar++) {
      for (let beat = 0; beat < bpb; beat++) {
        // String arrays are already in playing order, from low E to high e
        // on guitar and G–C–E–A on high-G ukulele. E-string pulse stays on E.
        const stepIndex = (bar * bpb + beat) % n;
        const string = item.lessonId === "lesson_bass_e_pulse_01" ? 0
          : item.lessonId === "lesson_guitar_orientation_01" ? n - 1 - stepIndex
          : stepIndex;
        events.push({
          t: (bar * bpb + beat) * beatSec,
          kind: "pluck",
          string,
          bar,
          beat,
        });
      }
    }
    return events;
  }

  const subdiv = steps.length;
  for (let bar = 0; bar < item.bars; bar++) {
    const chord = item.chords.length ? item.chords[Math.floor(bar / chordEveryBars) % item.chords.length] : undefined;
    for (let i = 0; i < subdiv; i++) {
      const step = steps[i];
      if (step === "rest") continue;
      const beat = (i / subdiv) * bpb;
      const root = item.lessonId.startsWith("lesson_bass_") && chord ? bassRootMidi(chord) : undefined;
      events.push({
        t: bar * bpb * beatSec + i * ((bpb * beatSec) / subdiv),
        kind: step === "up" ? "up" : "down",
        chord,
        ...(root !== undefined ? { notes: [root] } : {}),
        bar,
        beat,
      });
    }
  }
  return events;
}

/** Roots used in the daily bass charts, starting at the open low E. */
export function bassRootMidi(chord: string): number | undefined {
  const roots: Record<string, number> = { E: 28, Em: 28, G: 31, A: 33, Am: 33, C: 36, D: 38 };
  return roots[chord];
}

/** Audition one whole open-string cycle or the two bars across the first
 * Night Bus change, using the same timestamps as the exercise. */
export function demoExcerpt(item: PlanItem) {
  const notes = buildTimeline(item);
  const meter = beatsPerBarOf(item);
  const beat = 60 / item.bpm;
  const change = item.lessonId === "lesson_guitar_song_first_two_chord_01"
    ? notes.find((note) => note.chord !== notes[0]?.chord)
    : undefined;
  const startBar = change ? change.bar - 1 : 0;
  const beats = change ? meter * 2 :
    isPluckDrill(item) && item.lessonId.startsWith("lesson_guitar_") ? (item.stringCount ?? 6) : meter;
  const start = startBar * meter * beat;
  return {
    beats,
    notes: notes
      .filter((n) => n.t >= start - 0.001 && n.t < start + beat * beats - 0.001)
      .map((n) => ({ ...n, t: n.t - start })),
  };
}

function drumTimeline(item: PlanItem): NoteEvent[] {
  const declared = drumDailyPattern(item.lessonId);
  if (declared) return drumPatternTimeline(item, declared);
  const bpb = beatsPerBarOf(item);
  const beatSec = 60 / item.bpm;
  const events: NoteEvent[] = [];
  const id = item.lessonId;
  const createPick = item.createPick ?? "";
  const kickOnly =
    (id.includes("kick") && !id.includes("backbeat") && !id.includes("four")) ||
    createPick.toLowerCase().includes("kick on one");
  const four =
    id.includes("four") ||
    item.type === "song" ||
    createPick.toLowerCase().includes("four");
  for (let bar = 0; bar < item.bars; bar++) {
    for (let beat = 0; beat < bpb; beat++) {
      let pad: number | null = 0;
      if (kickOnly) {
        pad = beat === 0 ? 0 : null;
      } else if (id.includes("backbeat") && !four) {
        pad = beat % 2 === 0 ? 0 : 1;
      } else if (four && (beat === 1 || beat === 3)) {
        // Four on the floor keeps the kick under the snare on 2 and 4.
        events.push({ t: (bar * bpb + beat) * beatSec, kind: "pluck", string: 0, bar, beat });
        pad = 1;
      }
      if (pad == null) continue;
      events.push({
        t: (bar * bpb + beat) * beatSec,
        kind: "pluck",
        string: pad,
        bar,
        beat,
      });
    }
  }
  return events;
}

/** Keep the full arrangement for the demo. At the microphone a combined
 * strike produces one transient, so it must have just one timing verdict. */
export function groupDrumStrikes(events: NoteEvent[]): NoteEvent[] {
  const grouped: NoteEvent[] = [];
  for (const note of events) {
    const previous = grouped.at(-1);
    if (previous && previous.t === note.t && previous.string !== undefined && note.string !== undefined) {
      previous.pads = [...(previous.pads ?? [previous.string]), note.string];
    } else {
      grouped.push({ ...note });
    }
  }
  return grouped;
}

/**
 * Expand a declared drums pattern (instrument-patterns.ts) across the
 * lesson's bars. The phrase loops; hits at or past the final beat are
 * clipped, so plan-level bar changes cannot push events past the end.
 */
function drumPatternTimeline(item: PlanItem, pattern: DrumDailyPattern): NoteEvent[] {
  const bpb = beatsPerBarOf(item);
  const beatSec = 60 / item.bpm;
  const total = item.bars * bpb;
  const events: NoteEvent[] = [];
  for (let offset = 0; offset < total; offset += pattern.beats) {
    for (const hit of pattern.hits) {
      const absBeat = offset + hit.beat;
      if (absBeat >= total) continue;
      for (const pad of hit.pads) {
        events.push({
          t: absBeat * beatSec,
          kind: "pluck",
          string: pad,
          bar: Math.floor(absBeat / bpb),
          beat: absBeat % bpb,
          label: hit.label,
          detail: hit.detail,
        });
      }
    }
  }
  return events;
}

function keyWarmup(item: PlanItem): NoteEvent[] {
  const bpb = beatsPerBarOf(item);
  const beatSec = 60 / item.bpm;
  const events: NoteEvent[] = [];
  const holdC =
    item.surface === "voice" ||
    item.lessonId.includes("middle_c") ||
    item.lessonId.includes("drone") ||
    item.lessonId.includes("match") ||
    item.lessonId.includes("hold");
  const whites = [60, 62, 64, 65, 67, 69, 71];
  for (let bar = 0; bar < item.bars; bar++) {
    for (let beat = 0; beat < bpb; beat++) {
      const midi = holdC ? 60 : whites[(bar * bpb + beat) % whites.length];
      events.push({
        t: (bar * bpb + beat) * beatSec,
        kind: "pluck",
        string: midi,
        bar,
        beat,
      });
    }
  }
  return events;
}

export function judgeHit(deltaMs: number, windowMs = 220): HitJudge {
  const abs = Math.abs(deltaMs);
  if (abs > windowMs) return "miss";
  if (abs <= JUDGE_WINDOWS.perfect) return "perfect";
  if (abs <= JUDGE_WINDOWS.good) return "good";
  return "ok";
}

/** Only the sustain judge can award a held cue, even if the onset detector
 * reports a new pitch just outside the tracker's sampling window. */
export function pendingOnsets(notes: NoteEvent[], consumed: Set<number>) {
  return notes.filter((note, index) => !note.holdBeats && !consumed.has(index));
}

export function matchesDetectedNote(targets: number[], midi: number): boolean {
  return targets.some((target) => target === midi || (targets.length > 1 && Math.abs(target - midi) === 12));
}

export function cueExpirySec(note: NoteEvent, bpm: number, windowMs: number, graceSec = 0) {
  // Holds already include their entire duration. Settle them at the bar
  // line so a failed final hold is counted before the exercise closes.
  if (note.holdBeats) return note.t + note.holdBeats * 60 / bpm;
  return note.t + windowMs / 1000 + graceSec;
}

export function consumeHit(notes: NoteEvent[], now: number, windowMs = 220) {
  let best = -1;
  let bestAbs = Infinity;
  for (let i = 0; i < notes.length; i++) {
    const d = Math.abs((notes[i].t - now) * 1000);
    if (d < bestAbs) {
      bestAbs = d;
      best = i;
    }
  }
  if (best < 0 || bestAbs > windowMs) return { hit: false as const, judge: "miss" as HitJudge, deltaMs: bestAbs, note: null };
  const note = notes[best];
  const deltaMs = (now - note.t) * 1000;
  return { hit: true as const, judge: judgeHit(deltaMs, windowMs), deltaMs, note, index: best };
}

export function starsFor(accuracy: number) {
  if (accuracy >= 0.9) return 3;
  if (accuracy >= 0.7) return 2;
  if (accuracy >= 0.4) return 1;
  return 0;
}

export function xpFor(accuracy: number, hits: number) {
  return Math.round(hits * 8 + accuracy * 40);
}

export function summarizeItem(item: PlanItem, hits: number, misses: number): ItemResult {
  const total = hits + misses;
  const accuracy = total === 0 ? 0 : hits / total;
  return {
    itemId: item.id,
    lessonId: item.lessonId,
    hits,
    misses,
    accuracy,
    stars: starsFor(accuracy),
    xp: xpFor(accuracy, hits),
  };
}

/**
 * Count-in length: one bar of the item's own meter (3 clicks in 3/4,
 * 4 by default). No argument = the historical fixed 4.
 */
export function countInBeats(item?: { beatsPerBar?: number }) {
  return beatsPerBarOf(item ?? {});
}

/**
 * When a pattern lesson's session clock stops: the last bar line, in
 * seconds. Lives here so the hard stop is unit-testable rather than
 * inline arithmetic in the session component.
 */
export function patternEndSec(item: PlanItem) {
  return (item.bars * beatsPerBarOf(item) * 60) / item.bpm;
}

export { beatsPerBarOf };
