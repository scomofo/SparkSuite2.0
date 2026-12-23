import { isDayKey, localDayKey } from "../utils.ts";
import { recentDays, WEEK_GOAL } from "./game.ts";
import { INSTRUMENTS, type InstrumentId } from "./instruments.ts";
import type { LearningState } from "./learning.ts";
import type { SuiteState } from "./storage.ts";

export const PRACTICE_LABEL = {
  lesson: "Lesson practice",
  piece: "First piece",
  loop: "Loop practice",
};
export type PracticeKind = keyof typeof PRACTICE_LABEL;
// One entry per source, instrument and local day. No scores, audio or free text.
export type PracticeLog = Record<string, Partial<Record<InstrumentId, PracticeKind[]>>>;
const kinds = Object.keys(PRACTICE_LABEL) as PracticeKind[];
const LOG_LIMIT = 60;

/** Canonical order makes profile merges idempotent when two devices log the same day. */
export function mergePracticeLogs(...logs: unknown[]): PracticeLog {
  const result: PracticeLog = {};
  for (const log of logs) {
    if (!log || typeof log !== "object" || Array.isArray(log)) continue;
    for (const [date, day] of Object.entries(log)) {
      if (!isDayKey(date) || !day || typeof day !== "object" || Array.isArray(day)) continue;
      for (const { id } of INSTRUMENTS) {
        const raw = day[id];
        if (!Array.isArray(raw)) continue;
        const sources = kinds.filter(
          (kind) => raw.includes(kind) || result[date]?.[id]?.includes(kind),
        );
        if (sources.length) (result[date] ??= {})[id] = sources;
      }
    }
  }
  const dates = Object.keys(result).sort().slice(-LOG_LIMIT);
  return Object.fromEntries(dates.map((date) => [date, result[date]]));
}

/** Only call after a learner explicitly reports an attempt. */
export function recordPractice(
  data: LearningState,
  instrument: InstrumentId,
  kind: PracticeKind,
  date = localDayKey(),
): LearningState {
  if (!isDayKey(date) || data.practiceLog[date]?.[instrument]?.includes(kind)) return data;
  return {
    ...data,
    practiceLog: mergePracticeLogs(data.practiceLog, { [date]: { [instrument]: [kind] } }),
  };
}

/** A day counts once across the suite, even when several instruments were played. */
export function suiteActivity(
  apps: SuiteState["apps"],
  today = localDayKey(),
  log: PracticeLog = {},
) {
  const days = recentDays(today).map((key) => ({
    key,
    on:
      Object.values(apps).some((progress) => progress?.dailyComplete[key] === true) ||
      Object.values(log[key] ?? {}).some((sources) => sources.length > 0),
  }));
  const count = days.filter((day) => day.on).length;
  return { days, count, held: count >= WEEK_GOAL };
}

export function instrumentActivity(
  apps: SuiteState["apps"],
  log: PracticeLog,
  instrument: InstrumentId,
  today = localDayKey(),
) {
  return recentDays(today, 28).map((key) => {
    const scored = !!apps[instrument]?.dailyComplete[key];
    const reported = log[key]?.[instrument] ?? [];
    return { key, scored, reported, on: scored || reported.length > 0 };
  });
}

export function recentSessions(apps: SuiteState["apps"], limit = 6) {
  return INSTRUMENTS.flatMap((instrument) =>
    (apps[instrument.id]?.history ?? []).map((session, index) => ({
      ...session,
      instrument,
      index,
    })),
  )
    .sort((a, b) => b.date.localeCompare(a.date) || b.index - a.index)
    .slice(0, limit);
}

/** Keep self-reports out of the scored history and its averages. */
export function practiceHistory(
  apps: SuiteState["apps"],
  log: PracticeLog,
  limit = 8,
  id?: InstrumentId,
) {
  const scopedApps = id ? { [id]: apps[id] } : apps;
  const scored = recentSessions(scopedApps, limit).map((entry) => ({
    ...entry,
    kind: "scored" as const,
    key: `scored-${entry.instrument.id}-${entry.index}`,
  }));
  const reported = Object.entries(log).flatMap(([date, day]) =>
    INSTRUMENTS.filter((instrument) => !id || instrument.id === id).flatMap((instrument) =>
      (day[instrument.id] ?? []).map((kind) => ({
        kind,
        instrument,
        date,
        key: `${kind}-${instrument.id}-${date}`,
      })),
    ),
  );
  return [...reported, ...scored].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

export function dayLabel(
  day: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) {
  return new Intl.DateTimeFormat("en", options).format(new Date(`${day}T12:00:00`));
}
