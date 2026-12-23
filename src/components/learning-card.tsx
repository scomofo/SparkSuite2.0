import { Link } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuitarPhrase } from "@/components/guitar-phrase";
import { GUIDE_NAMES, guitarPart, milestoneReady } from "@/lib/spark/milestones";
import { CoachLink } from "@/components/coach-link";
import { nextLearningAction } from "@/lib/spark/next-learning-action";
import { timePlan } from "@/lib/spark/learning-profile";
import { labSearchFor } from "@/lib/spark/labs";
import { lessonExercise } from "@/lib/spark/lesson-practice";
import { useLearning } from "@/store/learning";
import { useSpark } from "@/store/spark";

/** One recommendation follows the selected instrument from the studio into Today. */
export function LearningCard() {
  const instrument = useSpark((s) => s.instrument);
  const day = useSpark((s) => s.plan.date);
  const sparkReady = useSpark((s) => s.hydrated);
  const { data, hydrated, storageOk, begin, skipSetup } = useLearning();
  if (!hydrated || !sparkReady) return null;
  const next = nextLearningAction(data, instrument, day);
  const profile = data.profiles[instrument];
  const hasWork =
    next.summary.lessons.some((lesson) => data.records[lesson.id]) || data.milestones[instrument];
  const showSetup = !profile && !data.skippedSetup[instrument] && !hasWork;
  const record = next.kind === "lesson" ? data.records[next.lesson.id] : undefined;
  const resumePractice = next.reason === "resume" && record?.step === 1 && record.practice;
  const activeExercise = next.kind === "lesson" ? lessonExercise(next.lesson.id) : undefined;
  const piece = data.milestones[instrument];
  const firstPhrase =
    next.kind === "lesson" &&
    next.lesson.id === "guitar-first-sound" &&
    (!record || record.step === 0);
  const { due, active } = next.summary;
  const review = !active && due[0] && next.reason !== "review" ? due[0] : undefined;
  const alternative = review ?? (next.reason === "review" ? next.summary.next : undefined);
  const guitarReturn = instrument === "guitar" && next.kind === "milestone" && piece;
  const showPiece =
    next.kind === "lesson" &&
    instrument === "guitar" &&
    !active &&
    (piece || next.summary.completed > 0);
  return (
    <section
      aria-label="Guided learning"
      className="rounded-xl border border-border bg-surface p-5 sm:p-6"
    >
      <div className="flex items-center gap-2 text-ember">
        <BookOpen className="size-5" aria-hidden="true" />
        <p className="studio-label">
          {showSetup
            ? "Your starting point"
            : profile
              ? `Room for ${profile.minutes} minutes`
              : "One small step"}
        </p>
      </div>
      <h2 className="mt-3 font-display text-xl font-semibold">
        {showSetup && firstPhrase
          ? "Your first guitar melody"
          : showSetup
            ? "Start where you are."
            : next.kind === "milestone"
              ? next.piece.title
              : next.lesson.title}
      </h2>
      {firstPhrase ? (
        <GuitarPhrase />
      ) : guitarReturn ? (
        <div className="mt-3">
          <p className="text-sm font-medium text-ember">
            {guitarPart(guitarReturn.scope)} · {guitarReturn.bpm} BPM ·{" "}
            {GUIDE_NAMES[guitarReturn.guide]}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {guitarReturn.phase === "reflect"
              ? "You tried the full piece. Choose what to remember for next time."
              : guitarReturn.scope === "first"
                ? "Let Em ring. Count all four beats before you stop."
                : guitarReturn.variation
                  ? "Add the second strum on beat 3. Move to G on the next 1."
                  : "Move your fingers on 3 and 4. Can you land on G on the next 1?"}
          </p>
          {guitarReturn.note && (
            <p className="mt-2 break-words text-sm">Your note · {guitarReturn.note}</p>
          )}
        </div>
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {showSetup
            ? "Choose your instrument, experience, and time for one clear next step."
            : next.kind === "milestone"
              ? next.piece.goal
              : next.lesson.outcome}
        </p>
      )}
      {showSetup ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button asChild className="h-auto min-h-11 whitespace-normal py-3">
            <Link to="/start">Choose my starting point</Link>
          </Button>
          <Button variant="ghost" onClick={() => skipSetup(instrument)}>
            Skip setup
          </Button>
        </div>
      ) : (
        <>
          <p className="mt-3 text-xs text-muted">
            {profile
              ? timePlan(profile.minutes)
              : `${next.summary.completed} / ${next.summary.lessons.length} lessons explored · Start with about 2 minutes`}
          </p>
          {next.kind === "milestone" ? (
            <Link
              to="/milestone"
              search={{ instrument }}
              className="mt-3 inline-flex min-h-11 items-center gap-2 font-medium text-ember"
            >
              {next.reason === "resume" ? "Resume my piece" : "Try my first piece"}
              <span aria-hidden="true">→</span>
            </Link>
          ) : resumePractice ? (
            <Link
              to="/techniques"
              search={{ ...labSearchFor(instrument), lesson: next.lesson.id }}
              className="mt-3 inline-flex min-h-11 items-center gap-2 font-medium text-ember"
            >
              {activeExercise?.project ? "Resume guided project" : "Resume guided exercise"}{" "}
              <span aria-hidden="true">→</span>
            </Link>
          ) : (
            <Link
              to="/learn"
              onClick={() => {
                if (profile) begin(next.lesson.id);
              }}
              className="mt-3 inline-flex min-h-11 items-center gap-2 font-medium text-ember"
            >
              {next.reason === "resume"
                ? "Resume learning"
                : next.reason === "review"
                  ? "Revisit one idea"
                  : profile
                    ? "Start my next lesson"
                    : "Open learning path"}
              <span aria-hidden="true">→</span>
            </Link>
          )}
          {showPiece && (
            <div className="mt-3 border-t border-border pt-3">
              <p className="text-sm font-medium">
                {piece?.saved
                  ? "Your version"
                  : milestoneReady(data, instrument)
                    ? "Ready for your first piece"
                    : "Hear where this leads"}
                {" · "}Em → G → Em → Em
              </p>
              {piece?.saved && (
                <p className="mt-1 break-words text-sm text-muted">
                  {piece.saved.bpm} BPM · {GUIDE_NAMES[piece.saved.guide]} ·{" "}
                  {piece.saved.variation ? "A second strum" : "Original"}
                  {piece.saved.note && <> · {piece.saved.note}</>}
                </p>
              )}
              <Link
                to="/milestone"
                search={{ instrument }}
                className="inline-flex min-h-11 items-center text-sm font-medium text-ember"
              >
                {piece?.saved ? "Return to my arrangement" : "Explore the first piece"}
              </Link>
            </div>
          )}
          {alternative ? (
            <div className="mt-2">
              <Link
                to="/learn"
                onClick={() => begin(alternative.id)}
                className="inline-flex min-h-11 items-center text-sm text-ember"
              >
                {review ? "Short review" : "Try something new"} · {alternative.title}
              </Link>
            </div>
          ) : null}
          <div>
            <Link
              to="/start"
              className="inline-flex min-h-11 items-center text-xs text-muted underline underline-offset-4"
            >
              {profile ? "Adjust my starting point or time" : "Choose a starting point"}
            </Link>
          </div>
        </>
      )}
      <CoachLink className="mt-4" />
      {!storageOk ? (
        <p role="status" className="mt-3 text-sm text-warn">
          This browser could not save your learning. Keep this tab open to keep your place.
        </p>
      ) : null}
    </section>
  );
}
