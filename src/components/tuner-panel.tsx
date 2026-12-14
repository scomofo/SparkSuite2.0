import { useState } from "react";
import { pluck, pluckDuration, pianoTone } from "@/lib/spark/audio";
import { frequencyToMidi } from "@/lib/spark/acoustic-input";
import { midiToFreq, type InstrumentDef } from "@/lib/spark/instruments";
import { noteName } from "@/lib/spark/theory";
import { nearestString } from "@/lib/spark/tuner";
import { useTunerMic } from "@/components/use-tuner-mic";
import { Button } from "@/components/ui/button";
import { MicSignalMeter } from "@/components/mic-signal-meter";
import { cn } from "@/lib/utils";

function pitchName(hz: number) {
  const midi = frequencyToMidi(hz);
  return noteName(midi % 12) + (Math.floor(midi / 12) - 1);
}

export function TunerPanel({ inst }: { inst: InstrumentDef }) {
  const instrument = inst.id;
  const isString = inst.surface === "strings";
  const freqs = isString ? inst.openFreq : [130.81, 261.63, 523.25];
  const mic = useTunerMic(
    isString ? Math.min(...freqs) * 0.7 : instrument === "piano" ? 26 : 50,
    isString ? 1200 : instrument === "piano" ? 4400 : 2100,
  );
  const [locked, setLocked] = useState<number | null>(null);
  const active = mic.status === "live" || mic.status === "starting";
  const detected = isString && mic.hz !== null ? nearestString(mic.hz, freqs).index : null;
  const index = locked ?? detected;
  const target =
    index !== null ? freqs[index] : mic.hz !== null ? midiToFreq(frequencyToMidi(mic.hz)) : null;
  const cents = mic.hz !== null && target ? 1200 * Math.log2(mic.hz / target) : null;
  const inTune = cents !== null && Math.abs(cents) < 8;

  function playReference(i: number) {
    const f = freqs[i];
    setLocked(i);
    if (isString) {
      mic.pauseForReference(pluckDuration(f));
      pluck(f, undefined, 0.55);
    } else {
      mic.pauseForReference(1.5);
      pianoTone(f, undefined, 0.4);
    }
  }

  let feedback = "Mic off";
  if (mic.status === "starting") feedback = "Waiting for microphone permission";
  if (mic.status === "live") feedback = isString ? "Play one open string" : "Sound one note";
  if (cents !== null) {
    if (inTune) feedback = "In tune";
    else if (isString && Math.abs(cents) >= 600) feedback = "Check the string and octave";
    else if (inst.surface === "keys") feedback = cents < 0 ? "Below target" : "Above target";
    else if (isString) feedback = cents < 0 ? "Flat · tune up" : "Sharp · tune down";
    else feedback = cents < 0 ? "Flat · sing higher" : "Sharp · sing lower";
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-border bg-surface px-5 py-4 text-center">
        <p className="text-xs text-muted">
          {locked === null ? "Auto-detect" : "Target"}
          {target ? " · " + pitchName(target) : ""}
        </p>
        <p className="mt-1 font-display text-4xl font-semibold tabular-nums">
          {mic.hz !== null ? pitchName(mic.hz) : "—"}
        </p>
        <p
          role="status"
          className={cn("mt-1 text-sm font-medium", inTune ? "text-good" : "text-fg")}
        >
          {feedback}
        </p>
        <div aria-hidden="true" className="relative mx-1 my-3 h-5">
          <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
          <div className="absolute left-1/2 top-0 h-full w-px bg-accent" />
          {cents !== null ? (
            <div
              className={cn(
                "absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full",
                inTune ? "bg-good" : "bg-ember",
              )}
              style={{ left: 50 + Math.max(-50, Math.min(50, cents)) * 0.96 + "%" }}
            />
          ) : null}
        </div>
        <div className="flex justify-between gap-2 text-xs text-muted tabular-nums">
          <span>Flat</span>
          <span>
            {cents !== null && mic.hz !== null
              ? (Math.round(cents) > 0 ? "+" : "") +
                Math.round(cents) +
                " cents · " +
                mic.hz.toFixed(1) +
                " Hz"
              : "0 cents at center"}
          </span>
          <span>Sharp</span>
        </div>
      </div>
      <div className="space-y-2">
        <Button
          className="w-full"
          variant={active ? "secondary" : "primary"}
          onClick={() => (active ? mic.stop() : void mic.start())}
        >
          {mic.status === "starting"
            ? "Cancel mic request"
            : active
              ? "Stop mic"
              : "Listen with mic"}
        </Button>
        {mic.error ? (
          <p role="alert" className="text-sm text-warn">
            {mic.error} You can still tune by ear below.
          </p>
        ) : null}
        {mic.status === "live" ? <MicSignalMeter level={mic.level} context="tuner" /> : null}
      </div>

      <section aria-label="Tuning targets">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">
            {instrument === "mandolin" ? "Choose a course" : "Choose a target"}
          </h2>
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={locked === null}
            onClick={() => setLocked(null)}
          >
            Auto-detect
          </Button>
        </div>
        <p className="mb-3 text-sm text-muted">
          Tap a note to hear it and keep the tuner on that pitch.
        </p>
        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: "repeat(" + freqs.length + ", minmax(0, 1fr))" }}
          role="group"
          aria-label="Reference pitches"
        >
          {freqs.map((f, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={locked === i}
              aria-label={"Play reference and tune to " + pitchName(f)}
              onClick={() => playReference(i)}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center rounded-lg border text-sm font-semibold",
                index === i
                  ? "border-ember bg-raised text-ember"
                  : "border-border bg-surface text-fg hover:border-ember/50",
              )}
            >
              {instrument === "mandolin" ? (
                <span className="mb-1 mt-2 flex h-5 items-stretch gap-1" aria-hidden="true">
                  <span className="rounded-full bg-current" style={{ width: 2.5 - i * 0.5 }} />
                  <span className="rounded-full bg-current" style={{ width: 2.5 - i * 0.5 }} />
                </span>
              ) : null}
              <span>{pitchName(f)}</span>
              <span className="text-[10px] font-normal text-muted tabular-nums">
                {f.toFixed(1)} Hz
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Compact live cents vs a target pitch — used in the vocal session. */
export function PitchMatch({ targetFreq, targetName }: { targetFreq: number; targetName: string }) {
  const mic = useTunerMic(80, 900);
  const live = mic.status === "live";
  const starting = mic.status === "starting";
  const cents =
    mic.hz != null && Number.isFinite(targetFreq) && targetFreq > 0
      ? 1200 * Math.log2(mic.hz / targetFreq)
      : null;
  const inTune = cents != null && Math.abs(cents) < 20;

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-[11px] uppercase tracking-[0.18em] text-dim">
        Target {targetName} · {inTune ? "in tune" : live ? "listen" : "mic off"}
      </p>
      <div className="relative h-10 w-full max-w-xs">
        <div className="absolute inset-x-4 top-1/2 h-px bg-border" />
        <div className="absolute left-1/2 top-1 h-8 w-px bg-accent" />
        {cents != null ? (
          <div
            className={cn(
              "absolute top-2 size-3 -translate-x-1/2 rounded-full",
              inTune ? "bg-good" : "bg-ember",
            )}
            style={{ left: `${50 + Math.max(-50, Math.min(50, cents)) * 0.8}%` }}
          />
        ) : null}
      </div>
      {mic.error ? (
        <p role="alert" className="text-center text-xs text-warn">
          {mic.error}
        </p>
      ) : null}
      <Button
        size="sm"
        variant={live ? "secondary" : "ghost"}
        onClick={() => (live || starting ? mic.stop() : void mic.start())}
      >
        {live ? "Stop mic" : starting ? "Cancel mic request" : "Match with mic"}
      </Button>
      {live ? <MicSignalMeter level={mic.level} context="tuner" /> : null}
      <button
        type="button"
        onClick={() => {
          mic.pauseForReference(1.5);
          pianoTone(targetFreq, undefined, 0.35);
        }}
        className="text-xs text-muted underline-offset-2 hover:text-fg hover:underline"
      >
        Hear the drone
      </button>
    </div>
  );
}
