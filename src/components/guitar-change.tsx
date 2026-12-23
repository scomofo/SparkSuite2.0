import { useEffect, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { soundPracticeCue } from "@/components/lesson-practice-player";
import { click, scheduleRun, unlockAudio, type AudioRun } from "@/lib/spark/audio";
import { changeOffset } from "@/lib/spark/change-timing";
import { milestoneSequence, musicalMilestone, type MilestoneRecord } from "@/lib/spark/milestones";
import { useLearning } from "@/store/learning";

const piece = musicalMilestone("guitar");
const chords = milestoneSequence(piece, false, "change").cues.filter((cue) => cue.notes);

/** Two bars from the actual arrangement. The timing drill replays just the two
 * downstrokes, at the interval the player tapped, over a steady reference. */
export function GuitarChange({ record }: { record?: MilestoneRecord }) {
  const bpm = record?.bpm ?? piece.bpm;
  const changes = record?.changes ?? [];
  const save = useLearning((s) => s.milestoneAction);
  const [active, setActive] = useState<string>();
  const [message, setMessage] = useState("");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const runs = useRef<AudioRun[]>([]);
  const firstTap = useRef<number | null>(null);
  const canTap = record?.phase === "play";
  function stop() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    runs.current.forEach((run) => run.stop());
    runs.current = [];
    firstTap.current = null;
    setActive(undefined);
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

  function play(
    label: string,
    kind: "tap" | "arrangement" | "replay",
    tempo: number,
    variation: boolean,
    elapsedMs?: number,
  ) {
    stop();
    setMessage("");
    const audio = unlockAudio();
    if (!audio) {
      setMessage("Sound is unavailable. Follow the written pattern instead.");
      return;
    }
    const beat = 60 / tempo;
    const start = audio.currentTime + 0.03;
    if (kind === "tap") firstTap.current = performance.now();
    const sequence = milestoneSequence(piece, variation, "change");
    const run = scheduleRun(() => {
      for (let i = 0; i < (kind === "arrangement" ? 8 : 5); i++)
        click(i % 4 === 0, start + i * beat);
      if (kind === "arrangement") {
        for (const cue of sequence.cues) soundPracticeCue(cue, start + cue.beat * beat, tempo);
      } else {
        soundPracticeCue(chords[0], start, tempo);
        if (elapsedMs !== undefined) soundPracticeCue(chords[1], start + elapsedMs / 1000, tempo);
      }
    });
    if (run) runs.current.push(run);
    setActive(label);
    const seconds =
      kind === "arrangement"
        ? 8 * beat
        : kind === "tap"
          ? 6 * beat
          : Math.max(5 * beat, elapsedMs! / 1000 + beat);
    timers.current.push(
      setTimeout(
        () => {
          if (firstTap.current !== null) setMessage("Try again. Tap G on the next strong click.");
          stop();
        },
        seconds * 1000 + 40,
      ),
    );
  }

  function tap() {
    if (firstTap.current === null) return play("Tap", "tap", bpm, false);
    const elapsedMs = Math.round(performance.now() - firstTap.current);
    firstTap.current = null;
    if (elapsedMs < 1 || elapsedMs > (6 * 60_000) / bpm) {
      stop();
      setMessage("Tap Em to start another bar.");
      return;
    }
    const audio = unlockAudio();
    if (audio) {
      const run = scheduleRun(() => soundPracticeCue(chords[1], audio.currentTime + 0.03, bpm));
      if (run) runs.current.push(run);
    }
    setActive("Finishing");
    save("guitar", { type: "tap", bpm, elapsedMs });
  }

  const saved = record?.saved;
  const compareSaved = !!saved && (saved.variation !== record?.variation || saved.bpm !== bpm);
  const versions = compareSaved
    ? [
        { title: "Saved", bpm: saved.bpm, variation: saved.variation },
        { title: "Current", bpm, variation: !!record?.variation },
      ]
    : [
        { title: "Original", bpm, variation: false },
        { title: "Second strum", bpm, variation: true },
      ];
  return (
    <div className="mt-4 border-t border-border pt-4">
      <h3 className="font-medium">Hear the change · Em → G</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        {compareSaved
          ? "Compare the first two bars of both arrangements."
          : "Listen for the extra strum on beat 3 of each bar."}{" "}
        Synthesized examples, with a click.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {versions.map((version) => (
          <Button
            key={version.title}
            variant="secondary"
            className="h-auto min-h-11 whitespace-normal py-2"
            onClick={() =>
              active === version.title
                ? stop()
                : play(version.title, "arrangement", version.bpm, version.variation)
            }
          >
            {active === version.title ? <Square aria-hidden="true" /> : <Play aria-hidden="true" />}
            {active === version.title ? "Stop " : "Hear "}
            {version.title} · {version.bpm} BPM
          </Button>
        ))}
      </div>
      {canTap && (
        <details
          className="mt-3"
          onToggle={(event) => {
            if (!event.currentTarget.open) stop();
          }}
        >
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-ember">
            Try the timing with two taps
          </summary>
          <p className="text-sm leading-relaxed">
            Tap Em on 1. Count 2, 3, 4, then tap G on the next 1. The last two tap intervals stay
            with this piece. No microphone or score.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button className="min-w-36 touch-manipulation" onClick={tap}>
              {active === "Tap" ? "Tap G" : "Tap Em"}
            </Button>
            {active && (
              <Button variant="ghost" onClick={stop}>
                Stop
              </Button>
            )}
          </div>
          <div aria-live="polite">
            {changes.map((take, index) => {
              const label = index === changes.length - 1 ? "Latest" : "Previous";
              const offset = changeOffset(take);
              return (
                <div
                  key={label}
                  className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted"
                >
                  <Button
                    variant="secondary"
                    onClick={() =>
                      active === label
                        ? stop()
                        : play(label, "replay", take.bpm, false, take.elapsedMs)
                    }
                  >
                    {active === label ? "Stop" : "Hear"} {label}
                  </Button>
                  <span>
                    {take.bpm} BPM ·{" "}
                    {offset === 0
                      ? "On the beat"
                      : `G about ${Math.abs(offset)} ms ${offset < 0 ? "early" : "late"}`}
                  </span>
                </div>
              );
            })}
          </div>
          {changes.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              This estimates the space between taps. Device latency can affect what you hear.
            </p>
          )}
        </details>
      )}
      {message && (
        <p role="status" className="mt-2 text-sm text-muted">
          {message}
        </p>
      )}
    </div>
  );
}
