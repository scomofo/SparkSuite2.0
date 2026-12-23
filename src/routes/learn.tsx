import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle2, Clock, Coffee } from "lucide-react";
import { SharedPhrase } from "@/components/shared-phrase";
import { AppShell } from "@/components/app-shell";
import { CoachLink } from "@/components/coach-link";
import { MilestoneCard } from "@/components/milestone-card";
import { GuitarPhrase } from "@/components/guitar-phrase";
import { LessonDemo } from "@/components/lesson-demo";
import { LessonHelp } from "@/components/lesson-help";
import { Button } from "@/components/ui/button";
import { LEARNING_LEVELS, lessonCheck, learningLesson } from "@/lib/spark/curriculum";
import { lessonVoice } from "@/lib/spark/curriculum-voice";
import { INSTRUMENTS, instrumentById, type InstrumentId } from "@/lib/spark/instruments";
import { isDueReview, learningPace, learningSummary } from "@/lib/spark/learning";
import { labSearchFor } from "@/lib/spark/labs";
import { lessonExercise } from "@/lib/spark/lesson-practice";
import { sideQuestsFor } from "@/lib/spark/side-quests";
import { useLearning } from "@/store/learning";
import { useSpark } from "@/store/spark";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/learn")({ component: LearnPage });
const STEPS = ["Meet the idea", "Play with it", "Check it"];

function LearnPage() {
  const instrument = useSpark((s) => s.instrument);
  const selectInstrument = useSpark((s) => s.selectInstrument);
  const sparkReady = useSpark((s) => s.hydrated);
  const day = useSpark((s) => s.plan.date);
  const { data, hydrated, storageOk, saving, begin, advance, answer, finish, assist, setPace } =
    useLearning();
  const [selected, setSelected] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const initializedFor = useRef<InstrumentId | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const inst = instrumentById(instrument);
  const summary = learningSummary(data, instrument, day);
  const pace = learningPace(data, instrument);
  const candidate = selected ? learningLesson(selected) : undefined;
  const lesson = candidate?.instrument === instrument ? candidate : undefined;
  const record = lesson ? data.records[lesson.id] : undefined;
  const step = record?.step ?? 0;
  const check = lesson
    ? lessonCheck(lesson, !!record?.completedOn, record?.reviews ?? 0)
    : undefined;
  const ready = hydrated && sparkReady;

  useEffect(() => {
    if (!ready || saving || initializedFor.current === instrument) return;
    initializedFor.current = instrument;
    const id = data.active[instrument];
    setSelected(id && data.records[id]?.step < 3 ? id : null);
    setPaused(false);
  }, [ready, saving, instrument, data]);
  const lessonId = lesson?.id;
  useEffect(() => {
    if (lessonId) heading.current?.focus();
  }, [lessonId, step, paused]);

  function open(id: string) {
    begin(id);
    setSelected(id);
    setPaused(false);
  }
  function nextStep() {
    if (!lesson) return;
    advance(lesson.id);
    // Keep the invitation to play connected to the actual guitar exercise.
    if (pace === "step" && !(step === 0 && instrument === "guitar")) setPaused(true);
  }
  function showPath() {
    setSelected(null);
    setPaused(false);
  }
  const prerequisite = lesson?.prerequisite ? learningLesson(lesson.prerequisite) : undefined;
  const firstPhrase = lesson?.id === "guitar-first-sound";
  const exercise = lessonExercise(lesson?.id);
  const voice = lesson ? lessonVoice(lesson) : undefined;

  return (
    <AppShell wide>
      <div className="mx-auto max-w-3xl px-5 pt-8 md:px-8">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 max-w-full">
            <p className="studio-label">Learn / Make music at your pace</p>
            <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight sm:text-4xl">
              {inst.name} learning
            </h1>
          </div>
          <label className="flex flex-col gap-2 text-xs text-muted">
            Instrument
            <select
              aria-label="Learning instrument"
              value={instrument}
              disabled={!ready}
              onChange={(event) => selectInstrument(event.target.value as InstrumentId)}
              className="min-h-11 rounded-md border border-border bg-surface px-3 text-sm text-fg"
            >
              {INSTRUMENTS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </header>

        {!ready ? (
          <p role="status" className="mt-8 text-muted">
            Finding your place…
          </p>
        ) : (
          <>
            {saving ? (
              <p role="status" className="mt-5 text-sm text-muted">
                Saving your learning progress…
              </p>
            ) : null}
            {!storageOk ? (
              <p
                role="status"
                className="mt-5 rounded-md border border-warn p-4 text-sm text-muted"
              >
                This browser could not save your learning. You can keep going here, but your place
                may be lost when you leave or reload.
              </p>
            ) : null}

            {lesson && record ? (
              <>
                <Button variant="ghost" className="mt-5" onClick={showPath}>
                  <ArrowLeft className="size-4" aria-hidden="true" /> Learning path
                </Button>
                <section
                  key={lesson.id}
                  aria-label="Current lesson"
                  className="mt-2 rounded-xl border border-border bg-surface p-4 sm:p-8"
                >
                  {step < 3 ? (
                    <ol aria-label="Lesson steps" className="mb-4 flex gap-3 text-xs sm:gap-6">
                      {STEPS.map((name, index) => (
                        <li
                          key={name}
                          aria-current={index === step ? "step" : undefined}
                          className={cn(
                            "flex items-center gap-2",
                            index === step ? "font-semibold text-ember" : "text-muted",
                          )}
                        >
                          {index < step ? (
                            <Check className="size-4" aria-hidden="true" />
                          ) : (
                            <span className="tabular">{index + 1}</span>
                          )}
                          {name}
                        </li>
                      ))}
                    </ol>
                  ) : null}

                  {step === 3 ? (
                    <>
                      <CheckCircle2 className="size-8 text-good" aria-hidden="true" />
                      <h2
                        ref={heading}
                        tabIndex={-1}
                        className="mt-4 font-display text-2xl font-semibold"
                      >
                        A useful step forward.
                      </h2>
                      <p className="mt-3 text-muted">You worked on: {lesson.outcome}</p>
                      <p className="mt-3 text-sm leading-relaxed text-muted">
                        {summary.completed} of {summary.lessons.length} lessons explored. This
                        records your practice attempt and understanding check; keep developing the
                        skill at your own pace.
                      </p>
                      <p className="mt-3 text-sm text-muted">
                        This idea will be offered for another look from {record.reviewOn}. No
                        progress disappears if you take a break.
                      </p>
                      <Button asChild className="mt-6 w-full" size="lg">
                        <Link to="/">Done for now</Link>
                      </Button>
                      {summary.next ? (
                        <Button
                          variant="ghost"
                          className="mt-3 min-h-11 h-auto w-full py-3"
                          onClick={() => open(summary.next!.id)}
                        >
                          Next when ready: {summary.next.title}
                          <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                        </Button>
                      ) : (
                        <p className="mt-4 text-sm text-muted">
                          {summary.completed === summary.lessons.length
                            ? "You have explored the whole path. Revisit a project, try another instrument, or bring these ideas into a longer piece."
                            : "You have explored the lessons from your starting point. Earlier lessons stay open if you want to revisit a foundation."}
                        </p>
                      )}
                      <MilestoneCard instrument={instrument} />
                    </>
                  ) : paused && !saving ? (
                    <>
                      <Coffee className="size-8 text-ember" aria-hidden="true" />
                      <h2
                        ref={heading}
                        tabIndex={-1}
                        className="mt-4 font-display text-2xl font-semibold"
                      >
                        That step counts.
                      </h2>
                      <p className="mt-3 text-muted">{lesson.title}</p>
                      <p className="mt-3 text-sm leading-relaxed text-muted">
                        {storageOk
                          ? `Your place is saved at “${STEPS[step]}”. Come back when you have room for it.`
                          : `Your next step is “${STEPS[step]}”. Keep this tab open to keep your place.`}
                      </p>
                      <Button asChild className="mt-6 w-full" size="lg">
                        <Link to="/">Done for now</Link>
                      </Button>
                      <Button
                        variant="ghost"
                        className="mt-3 w-full"
                        onClick={() => setPaused(false)}
                      >
                        Continue this lesson
                      </Button>
                    </>
                  ) : (
                    <>
                      <p className="studio-label">
                        Step {step + 1} of 3 · {STEPS[step]}
                      </p>
                      <h2
                        ref={heading}
                        tabIndex={-1}
                        className="mt-2 font-display text-2xl font-semibold sm:text-3xl"
                      >
                        {lesson.title}
                      </h2>
                      <p className="mt-3 font-medium text-ember">{lesson.outcome}</p>
                      {step === 0 ? (
                        <>
                          {firstPhrase && <GuitarPhrase />}
                          {firstPhrase && (
                            <Button className="mt-3 w-full" size="lg" onClick={nextStep}>
                              Let me try it <ArrowRight className="size-4" aria-hidden="true" />
                            </Button>
                          )}
                          <p className="mt-4 leading-relaxed text-muted">{lesson.explanation}</p>
                          {lesson.id === "mandolin-gdae" ? (
                            <Link
                              to="/tuner"
                              search={{ instrument: "mandolin" }}
                              className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-4 hover:underline"
                            >
                              Tune the four pairs before you play
                            </Link>
                          ) : null}
                          <details className="mt-4 text-sm text-muted">
                            <summary className="min-h-11 cursor-pointer">
                              How to use this in practice
                            </summary>
                            <p className="leading-relaxed">{voice?.whyItMatters}</p>
                          </details>
                          {!firstPhrase && (
                            <>
                              <div className="mt-5 rounded-lg bg-raised p-4">
                                <p className="studio-label">Hear it in context</p>
                                <p className="mt-2 text-sm leading-relaxed">{lesson.example}</p>
                                <p className="mt-3 text-sm leading-relaxed text-ember">
                                  {voice?.listenFor}
                                </p>
                                {lesson.demo ? (
                                  <LessonDemo
                                    key={lesson.id}
                                    demo={lesson.demo}
                                    instrument={lesson.instrument}
                                  />
                                ) : null}
                              </div>
                              <Button className="mt-5 w-full" size="lg" onClick={nextStep}>
                                Let me try it <ArrowRight className="size-4" aria-hidden="true" />
                              </Button>
                            </>
                          )}
                          {prerequisite && !data.records[prerequisite.id]?.completedOn ? (
                            <p className="mt-4 text-sm leading-relaxed text-muted">
                              Builds on{" "}
                              <button
                                className="min-h-11 text-left text-ember underline underline-offset-4"
                                onClick={() => open(prerequisite.id)}
                              >
                                {prerequisite.title}
                              </button>
                              . You can explore this level now or revisit that first.
                            </p>
                          ) : null}
                          <details className="mt-4 text-sm text-muted">
                            <summary className="min-h-11 cursor-pointer">
                              Optional refresher: chord and rhythm terms
                            </summary>
                            <p className="leading-relaxed">
                              A root names a chord. Its third and fifth are counted from that root,
                              including the starting note. An inversion changes the lowest sounding
                              chord note. A scale degree numbers a note within a key. I is the home
                              chord; V is its dominant. V7/V means the dominant seventh of the V
                              chord. Here, a beat is the quarter-note pulse; subdivision splits it
                              into smaller equal parts.
                            </p>
                          </details>
                        </>
                      ) : step === 1 ? (
                        <>
                          {exercise ? (
                            <div className="mt-5 rounded-lg border border-ember/40 p-4">
                              <p className="font-medium">{exercise.title}</p>
                              <p className="mt-2 text-sm leading-relaxed text-muted">
                                {exercise.goal}
                              </p>
                              <Button
                                asChild
                                className="mt-4 h-auto min-h-12 w-full whitespace-normal py-3"
                              >
                                <Link
                                  to="/techniques"
                                  search={{ ...labSearchFor(instrument), lesson: lesson.id }}
                                >
                                  {record.practice
                                    ? exercise.project
                                      ? "Resume guided project"
                                      : "Resume guided exercise"
                                    : exercise.project
                                      ? "Open guided project"
                                      : "Open guided exercise"}
                                  <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                                </Link>
                              </Button>
                              <p className="mt-2 text-xs leading-relaxed text-muted">
                                Matching notes and rhythm, a tempo you choose, and a return to this
                                lesson.
                              </p>
                            </div>
                          ) : null}
                          {exercise?.project ? (
                            <p className="mt-4 text-xs leading-relaxed text-muted">
                              Finish Build, Choose, and Refine in the guided project to open the
                              lesson check. Your progress is saved between stages.
                            </p>
                          ) : (
                            <>
                              <Button
                                className="mt-6 w-full"
                                variant={exercise ? "secondary" : "primary"}
                                size="lg"
                                onClick={nextStep}
                              >
                                I tried it
                                <ArrowRight className="size-4" aria-hidden="true" />
                              </Button>
                              <p className="mt-2 text-xs leading-relaxed text-muted">
                                Your own practice check-in. The app does not listen to or grade your
                                instrument here.
                              </p>
                            </>
                          )}
                          <aside
                            aria-label="Listening focus"
                            className="mt-5 rounded-lg bg-raised p-4"
                          >
                            <p className="studio-label">Listen for one thing</p>
                            <p className="mt-2 text-sm leading-relaxed">{voice?.listenFor}</p>
                          </aside>
                          <LessonHelp key={`${lesson.id}-practice`} lesson={lesson} />
                          <ol className="mt-5 space-y-4">
                            {lesson.practice.map((instruction, index) => (
                              <li key={instruction} className="flex gap-3 leading-relaxed">
                                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-raised text-sm text-ember">
                                  {index + 1}
                                </span>
                                <span>{instruction}</span>
                              </li>
                            ))}
                          </ol>
                          <p className="mt-5 rounded-lg bg-raised p-4 text-sm leading-relaxed">
                            {voice?.permission}
                          </p>
                          <div className="mt-5 rounded-lg border border-border p-4">
                            <p className="studio-label">After you play</p>
                            <p className="mt-2 text-sm leading-relaxed">{voice?.reflection}</p>
                          </div>
                          <details className="mt-4 text-sm text-muted">
                            <summary className="min-h-11 cursor-pointer">
                              Optional: try it with less guidance
                            </summary>
                            <p className="leading-relaxed">
                              After one guided attempt, repeat just one bar with the reference
                              stopped. Keep the same notes and pulse. Notice one thing you can now
                              remember, or listen again and describe it instead. Stop there; a
                              longer performance is optional.
                            </p>
                          </details>
                        </>
                      ) : (
                        <>
                          <p className="mt-4 text-sm leading-relaxed text-muted">
                            {record.completedOn
                              ? "Try recalling the idea before opening help. A correction still counts, and your earlier completion stays saved."
                              : "Check the idea you just explored. This checks understanding; your playing develops through practice."}
                          </p>
                          <fieldset className="mt-6 min-w-0">
                            <legend className="text-lg font-medium">{check?.question}</legend>
                            <div className="mt-4 space-y-3">
                              {check!.options
                                .map((option, index) => ({ option, index }))
                                .sort(
                                  (a, b) =>
                                    ((a.index + (record.reviews + (record.completedOn ? 1 : 0))) %
                                      lesson.options.length) -
                                    ((b.index + (record.reviews + (record.completedOn ? 1 : 0))) %
                                      lesson.options.length),
                                )
                                .map(({ option, index }) => (
                                  <label
                                    key={option}
                                    className={cn(
                                      "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-4 text-sm leading-relaxed",
                                      record.answer === index
                                        ? "border-ember bg-raised"
                                        : "border-border",
                                    )}
                                  >
                                    <input
                                      type="radio"
                                      name={`answer-${lesson.id}`}
                                      value={index}
                                      checked={record.answer === index}
                                      onChange={() => answer(lesson.id, index)}
                                      className="size-4 shrink-0 accent-accent"
                                    />
                                    <span>{option}</span>
                                  </label>
                                ))}
                            </div>
                          </fieldset>
                          {record.answer !== undefined ? (
                            <div
                              role="status"
                              className="mt-4 rounded-lg bg-raised p-4 text-sm leading-relaxed"
                            >
                              <p className="font-semibold text-ember">
                                {record.answer === lesson.answer
                                  ? "Yes — that's the musical idea."
                                  : "Not quite yet. Here's the useful bit to revisit."}
                              </p>
                              <p className="mt-2">{check?.feedback}</p>
                              {record.answer === lesson.answer ? (
                                <p className="mt-2 text-muted">
                                  {record.firstAnswer !== lesson.answer
                                    ? "Useful correction. Carry that clue into your next attempt."
                                    : record.assisted
                                      ? "You used the example to work it out. That counts as supported practice."
                                      : isDueReview(record, day)
                                        ? "Recalled independently. Carry this idea into the next play-through."
                                        : "You identified the idea. Try noticing it in your next play-through."}
                                </p>
                              ) : (
                                <p className="mt-2 text-muted">
                                  Compare that clue with the choices, then choose again. Open the
                                  explanation below if you want to hear or read the example.
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="mt-4 text-sm text-muted">
                              Take your time. You can change your answer; there is no penalty.
                            </p>
                          )}
                          <LessonHelp
                            key={`${lesson.id}-check`}
                            lesson={lesson}
                            checking
                            onReveal={() => assist(lesson.id)}
                          />
                          <Button
                            className="mt-6 w-full"
                            size="lg"
                            disabled={record.answer !== lesson.answer}
                            onClick={() => finish(lesson.id)}
                          >
                            Wrap up this lesson
                            <Check className="size-4" aria-hidden="true" />
                          </Button>
                        </>
                      )}
                      <Button
                        variant="ghost"
                        className="mt-3 w-full"
                        onClick={() => setPaused(true)}
                      >
                        {storageOk ? "Save and stop" : "Pause here"}
                      </Button>
                    </>
                  )}
                </section>
              </>
            ) : (
              <>
                <p className="mt-4 leading-relaxed text-muted">
                  One idea, one attempt, one check. Start from zero or explore a later level. Every
                  level is open.
                </p>
                <section
                  aria-label="Your next learning step"
                  className="mt-6 rounded-xl border border-border bg-surface p-5 sm:p-7"
                >
                  <p className="studio-label">
                    {summary.reason === "resume"
                      ? "Your place is waiting"
                      : summary.reason === "review"
                        ? "Bring one idea back"
                        : summary.reason === "explore"
                          ? "Your path, revisited"
                          : "Your next small step"}
                  </p>
                  <h2 className="mt-3 font-display text-2xl font-semibold">
                    {summary.recommended.title}
                  </h2>
                  <p className="mt-3 text-muted">{summary.recommended.outcome}</p>
                  {summary.active ? (
                    <p className="mt-3 text-sm text-ember">
                      Next: {STEPS[data.records[summary.active.id].step]}
                    </p>
                  ) : summary.reason === "review" ? (
                    <p className="mt-3 text-sm text-ember">
                      A short recall check. Help is available, and your earlier completion stays
                      saved.
                    </p>
                  ) : null}
                  <fieldset className="mt-6 min-w-0">
                    <legend className="text-sm font-medium">How much room do you have?</legend>
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {(
                        [
                          ["step", "One step", "Start with about 2 minutes"],
                          ["lesson", "A whole lesson", "About 5–10 minutes, at your pace"],
                        ] as const
                      ).map(([choice, title, detail]) => (
                        <label
                          key={choice}
                          className={cn(
                            "flex min-h-16 cursor-pointer items-center gap-3 rounded-lg border p-4",
                            pace === choice ? "border-ember bg-raised" : "border-border",
                          )}
                        >
                          <input
                            type="radio"
                            name="learning-pace"
                            value={choice}
                            checked={pace === choice}
                            onChange={() => setPace(choice, instrument)}
                            className="size-4 shrink-0 accent-accent"
                          />
                          <span>
                            <span className="block text-sm font-medium">{title}</span>
                            <span className="mt-1 block text-xs leading-relaxed text-muted">
                              {detail}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <Button
                    className="mt-5 w-full"
                    size="lg"
                    onClick={() => open(summary.recommended.id)}
                  >
                    <BookOpen className="size-4" aria-hidden="true" />
                    {summary.reason === "resume"
                      ? "Continue where I left off"
                      : summary.reason === "review"
                        ? "Review this idea"
                        : "Start learning"}
                  </Button>
                  {summary.reason === "new" && summary.due.length > 0 && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                      <span>Also due · {summary.due[0].title}</span>
                      <Button variant="secondary" onClick={() => open(summary.due[0].id)}>
                        Review this idea
                      </Button>
                    </div>
                  )}
                  {summary.reason === "review" && summary.next ? (
                    <Button
                      variant="ghost"
                      className="mt-2 w-full"
                      onClick={() => open(summary.next!.id)}
                    >
                      Learn something new instead
                    </Button>
                  ) : null}
                  <p className="mt-3 text-xs leading-relaxed text-muted">
                    {storageOk
                      ? "Your place saves in this browser, even across days. Stop whenever you need."
                      : "Saving is unavailable. Keep this tab open if you take a break."}
                  </p>
                </section>

                <Link
                  to="/start"
                  className="mt-3 inline-flex min-h-11 items-center text-sm text-muted underline underline-offset-4"
                >
                  Adjust my starting point or time
                </Link>
                <SharedPhrase key={instrument} instrument={instrument} />
                <CoachLink className="mt-4" />
                <MilestoneCard instrument={instrument} />
                <section aria-label="Curriculum roadmap" className="mt-8">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <h2 className="font-display text-2xl font-semibold">Your learning path</h2>
                    <p className="text-sm text-muted">
                      {summary.completed} / {summary.lessons.length} lessons explored
                    </p>
                  </div>
                  <progress
                    className="studio-progress mt-4"
                    max={summary.lessons.length}
                    value={summary.completed}
                    aria-label="Learning lessons explored"
                  />
                  <div className="mt-5 space-y-3">
                    {LEARNING_LEVELS.map((level, levelIndex) => {
                      const lessons = summary.lessons.filter((item) => item.level === level.id);
                      const count = lessons.filter(
                        (item) => data.records[item.id]?.completedOn,
                      ).length;
                      return (
                        <details
                          key={`${instrument}-${level.id}`}
                          open={level.id === summary.recommended.level ? true : undefined}
                          className="rounded-lg border border-border bg-surface p-4 sm:p-5"
                        >
                          <summary className="min-h-11 cursor-pointer font-medium">
                            <span className="ml-2">
                              {levelIndex + 1}. {level.title}
                            </span>
                            <span className="ml-3 text-xs text-muted">
                              {count}/{lessons.length}
                            </span>
                          </summary>
                          <p className="mt-2 text-sm text-muted">{level.outcome}</p>
                          <ul className="mt-4 divide-y divide-border">
                            {lessons.map((item) => {
                              const saved = data.records[item.id];
                              const inProgress = saved && saved.step < 3;
                              const due =
                                saved && isDueReview(saved, day);
                              const status = inProgress
                                ? `${saved.completedOn ? "Review in progress" : "In progress"} · ${STEPS[saved.step]}`
                                : due
                                  ? "Ready for a short review"
                                  : saved?.completedOn
                                    ? "Explored · Revisit any time"
                                    : "Ready to explore";
                              return (
                                <li key={item.id}>
                                  <button
                                    onClick={() => open(item.id)}
                                    className="flex min-h-16 w-full items-center gap-3 py-4 text-left"
                                  >
                                    {due && !inProgress ? (
                                      <Clock
                                        className="size-5 shrink-0 text-ember"
                                        aria-hidden="true"
                                      />
                                    ) : saved?.completedOn && !inProgress ? (
                                      <CheckCircle2
                                        className="size-5 shrink-0 text-good"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <BookOpen
                                        className="size-5 shrink-0 text-muted"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span className="min-w-0 flex-1">
                                      <span className="block font-medium">{item.title}</span>
                                      <span className="mt-1 block text-xs text-muted">
                                        {status}
                                      </span>
                                    </span>
                                    <ArrowRight
                                      className="size-4 shrink-0 text-muted"
                                      aria-hidden="true"
                                    />
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                          {sideQuestsFor(instrument, level.id).map((quest) => (
                            <details
                              key={quest.id}
                              className="mt-4 rounded-lg border border-dashed border-border bg-raised/40 p-4"
                            >
                              <summary className="min-h-11 cursor-pointer text-sm font-medium">
                                Side quest · {quest.title}
                              </summary>
                              <p className="mt-2 text-sm leading-relaxed text-muted">
                                {quest.purpose}
                              </p>
                              <p className="mt-3 text-sm leading-relaxed">
                                <span className="font-medium">Try: </span>
                                {quest.challenge}
                              </p>
                              <p className="mt-2 text-sm leading-relaxed text-muted">
                                <span className="font-medium text-fg">Listen for: </span>
                                {quest.listenFor}
                              </p>
                              <p className="mt-3 text-xs leading-relaxed text-muted">
                                Optional. No score, no streak, no prerequisite—just musicianship.
                              </p>
                              <Button asChild variant="secondary" className="mt-4 w-full">
                                <Link
                                  to="/techniques"
                                  search={{ ...labSearchFor(instrument), quest: quest.id }}
                                >
                                  Open playable side quest
                                  <ArrowRight className="size-4" aria-hidden="true" />
                                </Link>
                              </Button>
                            </details>
                          ))}
                        </details>
                      );
                    })}
                  </div>
                </section>
                <section
                  aria-label="Keep making music"
                  className="mt-6 mb-5 rounded-lg border border-border p-5"
                >
                  <p className="flex items-center gap-2 font-medium">
                    <Clock className="size-4" aria-hidden="true" /> Put an idea into practice
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Use the technique lab or today's timed loop alongside these lessons. Learning
                    milestones and on-screen timing scores track different kinds of practice.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                    <Link
                      to="/techniques"
                      search={labSearchFor(instrument)}
                      className="inline-flex min-h-11 items-center text-sm text-ember"
                    >
                      Open technique lab
                    </Link>
                    <Link
                      to="/today"
                      className="inline-flex min-h-11 items-center text-sm text-ember"
                    >
                      Open today's loop
                    </Link>
                  </div>
                </section>
              </>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
