import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { MarkList, WeekPulseRow, XpBar } from "@/components/game-chrome";
import { Button } from "@/components/ui/button";
import { markSting } from "@/lib/spark/audio";
import { rankFor, xpProgress } from "@/lib/spark/game";
import { dayLabel, suiteActivity } from "@/lib/spark/activity";
import { instrumentById, lessonsFor } from "@/lib/spark/instruments";
import { closingCopy, streakTone } from "@/lib/spark/psychology";
import { useSpark } from "@/store/spark";
import { useLearning } from "@/store/learning";
import { CheckinRow } from "@/components/udl-chrome";

export const Route = createFileRoute("/results")({ component: ResultsPage });

function ResultsPage() {
  const result = useSpark((s) => s.lastResult);
  const progress = useSpark((s) => s.progress);
  const apps = useSpark((s) => s.apps);
  const instrument = useSpark((s) => s.instrument);
  const noteCheckin = useSpark((s) => s.noteCheckin);
  const { data, confirmLoopPractice, hydrated, storageOk, saving } = useLearning();
  const inst = instrumentById(instrument);
  const tone = streakTone(progress);
  const rank = rankFor(progress.level);
  const xp = xpProgress(progress.xp);
  const today = useSpark((s) => s.plan.date);
  const week = suiteActivity(apps, today, data.practiceLog);
  const newMarks = result?.newMarks ?? [];

  useEffect(() => {
    if (!result) return;
    if (result.leveledUp || newMarks.length) markSting();
  }, [result, newMarks.length]);

  if (!result) {
    return (
      <AppShell>
        <div className="px-5 pt-16 text-center">
          <p className="text-muted">Find your saved practice in Progress.</p>
          <Button asChild className="mt-6">
            <Link to="/progress">View progress</Link>
          </Button>
          <Button asChild variant="ghost" className="mt-2">
            <Link to="/today">Back to today</Link>
          </Button>
        </div>
      </AppShell>
    );
  }
  const scored = result.items.length > 0;
  const noHits = result.noHitAttempts ?? 0;
  const visual = result.visualAttempts ?? 0;
  const canConfirm = visual + noHits > 0;
  const logged = data.practiceLog[result.date]?.[instrument]?.includes("loop");
  const heading = scored
    ? result.leveledUp
      ? `Level ${progress.level}`
      : "That's the day"
    : noHits
      ? "No cues matched"
      : visual
        ? "Unscored practice"
        : "Loop skipped";
  return (
    <AppShell>
      <header className="px-5 pb-2 pt-8">
        <p className="studio-label">
          {inst.name} · {dayLabel(result.date)}
        </p>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight">{heading}</h1>
        {scored ? (
          <p className="mt-3 max-w-sm text-pretty text-muted">{closingCopy(result)}</p>
        ) : !canConfirm ? (
          <p className="mt-3 text-muted">Nothing recorded. Start again whenever you’re ready.</p>
        ) : null}
      </header>
      {canConfirm ? (
        <section className="mx-4 mt-4 rounded-xl border border-border bg-surface p-5">
          {noHits > 0 ? (
            <p className="mb-3 text-sm leading-relaxed">
              {noHits === 1 ? "One exercise had" : `${noHits} exercises had`} no matching hits.
              Check that the mic meter moves when you play, then try one note on the cue.
            </p>
          ) : null}
          {visual > 0 ? (
            <p className="mb-3 text-sm leading-relaxed">
              You followed {visual === 1 ? "one visual exercise" : `${visual} visual exercises`}{" "}
              without a score.
            </p>
          ) : null}
          <p className="text-sm leading-relaxed text-muted">
            If you played along, log your attempt. It counts toward your week without adding XP,
            mastery or a scored loop.
          </p>
          {logged && storageOk ? (
            <p role="status" className="mt-4 font-medium text-ember">
              Unscored practice logged for {dayLabel(result.date)}.
            </p>
          ) : (
            <Button
              className="mt-4 h-auto min-h-12 w-full whitespace-normal py-3"
              disabled={!hydrated || saving}
              onClick={() => confirmLoopPractice(instrument, result.date)}
            >
              {saving ? "Saving…" : "I practised · Log without a score"}
            </Button>
          )}
          {!storageOk ? (
            <p role="status" className="mt-3 text-sm text-ember">
              Your browser couldn’t save this check-in. Keep this tab open and try again.
            </p>
          ) : null}
        </section>
      ) : null}
      {scored ? (
        <section className="mx-4 mt-4 rounded-xl border border-border bg-surface p-5">
          <div className="grid grid-cols-3 gap-3 text-center">
            <Stat label="stars" value={String(result.stars)} />
            <Stat label="xp" value={`+${result.xp}`} />
            <Stat label="combo" value={String(result.peakCombo ?? 0)} />
          </div>
          <div className="mt-5">
            <XpBar into={xp.into} need={xp.need} label={`Level ${xp.level} · ${rank.title}`} />
          </div>
          <p className="mt-3 text-sm text-muted">
            Scored loop streak · {tone === "fresh" ? 0 : progress.streak}
            {tone === "held" ? " held" : ""}
          </p>
          <h2 className="mt-5 font-medium">Scored exercises</h2>
          <ul className="mt-2 space-y-2">
            {result.items.map((item) => (
              <li key={item.itemId} className="flex justify-between gap-3 text-sm">
                <span className="text-muted">
                  {lessonsFor(instrument).find((lesson) => lesson.id === item.lessonId)?.title ??
                    "Exercise"}
                </span>
                <span className="shrink-0 tabular">
                  {item.stars}★ · {Math.round(item.accuracy * 100)}%
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Scores reflect the cues checked during play. When chord pitches were unclear, only
            timing counted.
          </p>
          <div className="mt-5 border-t border-border pt-5">
            <CheckinRow value={progress.lastCheckin} onPick={noteCheckin} />
          </div>
          {newMarks.length ? (
            <div className="mt-6 border-t border-border pt-5">
              <p className="studio-label mb-3">Marks</p>
              <MarkList ids={newMarks} />
            </div>
          ) : null}
        </section>
      ) : null}
      <div className="px-5 pt-6">
        <WeekPulseRow pulse={week} />
        <p className="mt-1 text-xs text-muted">Practice days across all instruments</p>
        <Button
          asChild
          size="lg"
          className="mt-5 w-full"
          variant={canConfirm && !logged ? "secondary" : "primary"}
        >
          <Link to="/today">Back to today</Link>
        </Button>
        {instrument === "guitar" && (scored || logged) && (
          <div className="mt-5 border-t border-border pt-4">
            <p className="text-sm leading-relaxed text-muted">
              {data.milestones.guitar
                ? "Bring the beat back to your Em → G piece."
                : "Try Em → G in a four-bar piece. Start with one bar or play with bass and drums."}
            </p>
            <Button asChild variant="secondary" className="mt-3 w-full">
              <Link to="/milestone" search={{ instrument: "guitar" }}>
                {data.milestones.guitar ? "Return to Em → G" : "Try Em → G"}
              </Link>
            </Button>
          </div>
        )}
        {scored || logged ? (
          <Button asChild variant="ghost" className="mt-2 w-full">
            <Link to="/progress">View practice history</Link>
          </Button>
        ) : null}
      </div>
    </AppShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-display text-2xl font-semibold tabular">{value}</p>
      <p className="studio-label">{label}</p>
    </div>
  );
}
