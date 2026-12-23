import { localDayKey } from "../utils.ts";
import { FIRST_PROMISE, LESSONS, lessonById, nextLesson } from "./guitar.ts";
import {
  firstLessonIds,
  instrumentById,
  lessonByIdFor,
  lessonsFor,
  nextLessonFor,
  promiseFor,
  withSurface,
  type InstrumentId,
} from "./instruments.ts";
import { feelFor, scaledBpm, type PlanFeel } from "./psychology.ts";
import { analysisFor, criteriaFor, dailyListenPrompt, nextUnlockedProcess, processPromise } from "./nafme.ts";
import { beatsPerBarOf, type DailyPlan, type PlanItem, type ProgressState } from "./types.ts";

function warmupItem(progress: ProgressState, bpm: number, firstDay: boolean, windowMs: number): PlanItem {
  const needsTune = !firstDay && (progress.mastery["lesson_guitar_tuning_01"] ?? 0) < 0.7;
  const lesson = lessonById(needsTune ? "lesson_guitar_tuning_01" : "lesson_guitar_open_strings_01")!;
  // Returning warmups end after four whole passes across the six strings.
  const bars = firstDay ? 8 : 6;
  return {
    id: "warmup",
    type: "warmup",
    title: needsTune ? "Tune + open strings" : "Open-string pulse",
    subtitle: "Low E to high e, one string per beat",
    durationSec: Math.round((bars * 4 * 60) / bpm),
    lessonId: lesson.id,
    chords: [],
    pattern: "D",
    bars,
    bpm,
    windowMs,
    objectives: lesson.objectives,
    role: "warmup",
    criteria: ["Start on low E. Play E, A, D, G, B, high e, then repeat.", "Pluck one string per beat and mute the others."],
  };
}

function fromLesson(lessonId: string, feel: PlanFeel, extra?: Partial<PlanItem>, instrument: InstrumentId = "guitar"): PlanItem {
  const lesson = instrument === "guitar" ? (lessonById(lessonId) ?? LESSONS[0]) : lessonByIdFor(instrument, lessonId);
  const bpm = scaledBpm(lesson.bpm, feel);
  const inst = instrumentById(instrument);
  const process = lesson.process;
  const criteria = criteriaFor(lesson);
  const analysis = analysisFor(lesson.chords, lesson.analysis);
  return withSurface(
    {
      id: lesson.id,
      type: lesson.type,
      title: lesson.title,
      subtitle: lesson.why ?? lesson.objectives[0] ?? "",
      durationSec: Math.round((lesson.bars * beatsPerBarOf(lesson) * 60) / bpm),
      lessonId: lesson.id,
      chords: lesson.chords,
      pattern: lesson.pattern,
      bars: lesson.bars,
      beatsPerBar: lesson.beatsPerBar,
      bpm,
      windowMs: feel.windowMs,
      objectives: lesson.objectives,
      role: lesson.type === "warmup" ? "warmup" : "new",
      repertoire: lesson.repertoire,
      criteria,
      process,
      createOptions: lesson.createOptions,
      listenPrompt: lesson.listenPrompt,
      why: lesson.why,
      interpret: lesson.interpret,
      analysis,
      ...extra,
    },
    inst,
  );
}

function weakestSkill(progress: ProgressState, instrument: InstrumentId, exclude: string[]) {
  const list = instrument === "guitar" ? LESSONS : lessonsFor(instrument);
  const started = list.filter((l) => !exclude.includes(l.id) && (progress.mastery[l.id] ?? 0) > 0 && (progress.mastery[l.id] ?? 0) < l.masteryRequired);
  if (!started.length) return null;
  return started.sort((a, b) => (progress.mastery[a.id] ?? 0) - (progress.mastery[b.id] ?? 0))[0];
}

// Use the actual chart after all bar and tempo overrides. The total
// includes one count-in per exercise and excludes optional demos and pauses.
function timedPlan(date: string, items: PlanItem[], promise: string | ((minutes: number) => string)): DailyPlan {
  let seconds = 0;
  const timed = items.map((item) => {
    const barSec = beatsPerBarOf(item) * 60 / item.bpm;
    seconds += (item.bars + 1) * barSec;
    return {
      ...item,
      durationSec: Math.round(item.bars * barSec),
      ...(item.listenPrompt ? { listenPrompt: dailyListenPrompt(item.listenPrompt, date, item.lessonId) } : {}),
    };
  });
  const minutes = Math.max(1, Math.round(seconds / 60));
  return { date, minutes, promise: typeof promise === "string" ? promise : promise(minutes), items: timed };
}

function firstSessionPlan(_progress: ProgressState, date: string, feel: PlanFeel, instrument: InstrumentId): DailyPlan {
  const inst = instrumentById(instrument);
  const ids = firstLessonIds(instrument);
  const items = ids.map((id, i) => {
    if (i === 0) return fromLesson(id, feel, { id: "warmup", type: "warmup", role: "warmup" }, instrument);
    if (i === ids.length - 1) return fromLesson(id, feel, { id: "groove", type: "song", role: "challenge" }, instrument);
    return fromLesson(id, feel, { role: "new" }, instrument);
  });
  return timedPlan(date, items.map((it) => withSurface(it, inst)), promiseFor(instrument));
}

function guitarFirst(progress: ProgressState, date: string, feel: PlanFeel): DailyPlan {
  const bpm = scaledBpm(70, feel);
  const warmup = warmupItem(progress, bpm, true, feel.windowMs);
  const em = fromLesson("lesson_guitar_em_chord_01", feel, {
    subtitle: "One Em downstroke per bar",
    criteria: ["Set the Em shape before beat one.", "Strum down once on 1. Let it ring through 2, 3 and 4."],
    role: "new",
  });
  const groove = fromLesson("lesson_guitar_song_first_two_chord_01", feel, {
    id: "groove",
    type: "song",
    title: "Night Bus",
    subtitle: "Four bars of Em, then four of G",
    criteria: ["Play Em for four bars, then G for four.", "Strum down once on beat 1 of each bar."],
    bars: 8,
    role: "challenge",
    repertoire: "Night Bus",
  });
  return timedPlan(date, [warmup, em, groove].map((it) => withSurface(it, instrumentById("guitar"))), FIRST_PROMISE);
}

/** WHAT to practise today. Curriculum decides the lesson; psychology decides length/tempo. */
export function generateDailyPlan(
  progress: ProgressState,
  date = localDayKey(),
  instrument: InstrumentId = "guitar",
): DailyPlan {
  const feel = feelFor(progress);
  const firstDay = progress.history.length === 0;
  if (firstDay) {
    return instrument === "guitar" ? guitarFirst(progress, date, feel) : firstSessionPlan(progress, date, feel, instrument);
  }

  const next = instrument === "guitar" ? nextLesson(progress.mastery) : nextLessonFor(instrument, progress.mastery);
  const inst = instrumentById(instrument);
  const items: PlanItem[] = [
    instrument === "guitar"
      ? withSurface(warmupItem(progress, scaledBpm(70, feel), false, feel.windowMs), inst)
      : fromLesson(firstLessonIds(instrument)[0], feel, { id: "warmup", type: "warmup" }, instrument),
  ];
  if (feel.extraWarmup) items[0] = { ...items[0], bars: 12 };

  // The curriculum falls back to its last lesson after the path is complete.
  // Give returning players two different songs, stable across reloads that day.
  const lessons = lessonsFor(instrument);
  const dayIndex = Math.floor(Date.parse(date) / 86_400_000);
  if (lessons.every((lesson) => (progress.mastery[lesson.id] ?? 0) >= lesson.masteryRequired)) {
    const songs = lessons.filter((lesson) => lesson.type === "song" &&
      lesson.id !== items[0].lessonId && lesson.process !== "create" && lesson.process !== "respond");
    if (songs.length >= 2) {
      const first = (dayIndex % songs.length + songs.length) % songs.length;
      const lead = songs[first];
      const second = songs[(first + 1) % songs.length];
      items.push(fromLesson(lead.id, feel, { role: "review" }, instrument));
      items.push(fromLesson(second.id, feel, { role: "challenge" }, instrument));
      return timedPlan(date, items, (minutes) => processPromise(lead.repertoire ?? lead.title, lead.process, minutes));
    }
  }

  // Day two can otherwise present three open-string drills in a row.
  // Use the review slot for music the learner has already attempted.
  const exclude = [items[0].lessonId, next.id];
  if (instrument === "guitar") exclude.push("lesson_guitar_open_strings_01", "lesson_guitar_tuning_01");
  const weak = weakestSkill(progress, instrument, exclude);

  const shortReview = next.id === "lesson_guitar_orientation_01" &&
    progress.history.length >= 2 && progress.history.slice(-2).every((entry) => entry.accuracy < 0.7);
  if (shortReview) {
    // The player has already seen both on the first loop. Keep the foundation
    // in place and change one part of the music while it comes together.
    const change = dayIndex % 2 === 0;
    const id = change ? "lesson_guitar_song_first_two_chord_01" : "lesson_guitar_em_chord_01";
    items.push(fromLesson(id, feel, {
      id: `review-${id}`,
      role: "review",
      title: change ? "Two bars of Night Bus" : "Two bars of Em",
      subtitle: change ? "Strum Em on 1, then G on the next 1" : "Strum Em once on beat 1 of each bar",
      criteria: change
        ? ["Play Em on 1. Move on 3 and 4.", "Land on G on the next 1."]
        : ["Strum Em on 1 and count to 4.", "Repeat once."],
      bars: 2,
      bpm: Math.max(40, scaledBpm(lessonById(id)!.bpm, feel) - 10),
    }));
  } else if (weak) {
    items.push(
      fromLesson(
        weak.id,
        feel,
        {
          id: `review-${weak.id}`,
          title: `Review · ${weak.title}`,
          subtitle: "Another pass at a recent exercise",
          role: "review",
        },
        instrument,
      ),
    );
  }

  if (next.id !== items[0].lessonId) {
    if (next.id === "lesson_guitar_orientation_01") {
      if (!weak && !shortReview) items.push(fromLesson("lesson_guitar_em_chord_01", feel, { role: "review" }));
      items.push(fromLesson(next.id, feel, {
        bars: 6,
        title: "Find the six strings",
        subtitle: "Start at high e and work back to low E",
        objectives: ["Name the six strings", "High e to low E, one string per beat."],
        criteria: [
          "Silently name each string as you pluck it, from high e back to low E.",
          "The microphone checks open-string pitch and timing.",
        ],
      }));
    } else {
      items.push(fromLesson(next.id, feel, {}, instrument));
    }
  } else if (items.length === 1) {
    // The foundation is still in progress. Revisit the familiar second
    // exercise from day one without manufacturing a prerequisite score.
    items.push(fromLesson(firstLessonIds(instrument)[1], feel, { role: "review" }, instrument));
  }

  const processPick = nextUnlockedProcess(lessonsFor(instrument), progress.mastery, next.id);

  if (feel.challenge && processPick && !items.some((item) => item.lessonId === processPick.id)) {
    items.push(
      fromLesson(
        processPick.id,
        feel,
        {
          id: "challenge",
          role: "challenge",
          bars: Math.min(8, processPick.bars),
        },
        instrument,
      ),
    );
  } else if (feel.challenge && next.id !== items[0].lessonId && (next.chords.length || instrument === "drums" || instrument === "violin")) {
    items.push(
      fromLesson(
        next.id,
        feel,
        {
          id: "challenge",
          type: next.chords.length > 1 ? "song" : "rhythm",
          title: next.repertoire ?? (next.chords.length > 1 ? "Groove challenge" : "Clean four-beat hold"),
          subtitle: next.chords.length > 1 ? next.chords.join(" → ") : "Stay locked to the click",
          bars: Math.min(16, next.bars + 4),
          bpm: scaledBpm(next.bpm + 6, feel),
          role: "challenge",
        },
        instrument,
      ),
    );
  }

  const trimmed = items.slice(0, feel.itemCount);
  return timedPlan(date, trimmed, (minutes) => processPromise(next.repertoire ?? next.title, next.process, minutes));
}
