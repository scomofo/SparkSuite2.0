import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { scheduleRun, unlockAudio, type AudioRun } from "@/lib/spark/audio";
import { soundPracticeCue } from "@/components/lesson-practice-player";
import { lessonExercise } from "@/lib/spark/lesson-practice";
import { cn } from "@/lib/utils";

const exercise = lessonExercise("guitar-first-sound")!;
const phrase = exercise.cues.filter((cue) => cue.beat < 4);
const beat = 60 / exercise.bpm;

/** The opening bar is playable before setup. Listening and taps do not grant credit. */
export function GuitarPhrase() {
  const [current, setCurrent] = useState<number | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const run = useRef<AudioRun | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  function stop() {
    run.current?.stop();
    run.current = null;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setCurrent(null);
  }

  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") stop();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    window.addEventListener("keydown", escape);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("keydown", escape);
    };
  }, []);

  function hear(tap?: number) {
    if (tap === undefined && current !== null) return stop();
    stop();
    const audio = unlockAudio();
    setUnavailable(!audio);
    setCurrent(tap ?? 0);
    if (audio) {
      const start = audio.currentTime + 0.05;
      run.current = scheduleRun(() => {
        for (const cue of phrase) {
          if (tap === undefined || tap === cue.beat)
            soundPracticeCue(cue, start + (tap === undefined ? cue.beat * beat : 0), exercise.bpm);
        }
      });
    }
    if (tap !== undefined) {
      timers.current.push(setTimeout(stop, 50 + beat * 1000));
      return;
    }
    timers.current = phrase
      .slice(1)
      .map((cue) => setTimeout(() => setCurrent(cue.beat), 50 + cue.beat * beat * 1000));
    timers.current.push(setTimeout(stop, 50 + 4 * beat * 1000));
  }

  return (
    <div className="mt-3 grid items-center gap-x-8 gap-y-3 lg:grid-cols-2">
      <p className="text-sm leading-relaxed">
        Pluck the thickest string open, press just behind the first fret and pluck again. Lift your
        finger and play it open once more.
      </p>
      <ol className="grid grid-cols-4 gap-2 lg:row-span-2" aria-label="First guitar phrase">
        {phrase.map((cue) => (
          <li
            key={cue.beat}
            aria-current={current === cue.beat ? "step" : undefined}
            className={cn(
              "rounded-md border text-center",
              current === cue.beat
                ? "border-accent bg-accent text-accent-fg"
                : "border-border bg-raised",
            )}
          >
            {cue.notes ? (
              <button
                type="button"
                className="w-full rounded-md py-2 hover:ring-1 hover:ring-ember lg:py-5"
                onClick={() => hear(cue.beat)}
                aria-label={`Play ${cue.label}, ${cue.detail}, beat ${cue.beat + 1}`}
              >
                <span className="block font-display text-lg font-semibold">{cue.label}</span>
                <span className="text-xs">{cue.label === "F" ? "Fret 1" : "Open"}</span>
              </button>
            ) : (
              <div className="py-2 lg:py-5">
                <span className="block text-lg">–</span>
                <span className="text-xs">Rest</span>
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-x-5">
        <Button
          variant="secondary"
          aria-label={current === null ? "Play reference" : "Stop reference"}
          onClick={() => hear()}
        >
          {current === null ? <Play aria-hidden="true" /> : <Square aria-hidden="true" />}
          {current === null ? "Hear E–F–E" : "Stop reference"}
        </Button>
        <Link
          to="/tuner"
          search={{ instrument: "guitar" }}
          className="inline-flex min-h-11 items-center text-sm text-ember"
        >
          Tune guitar
        </Link>
      </div>
      {unavailable && (
        <p role="status" className="mt-2 text-sm text-muted">
          Sound is unavailable. Follow the four moving counts above.
        </p>
      )}
    </div>
  );
}
