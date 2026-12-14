import { useState } from "react";
import { DrumPads } from "@/components/drum-pads";
import { Button } from "@/components/ui/button";
import { useTunerMic } from "@/components/use-tuner-mic";
import { drumHit } from "@/lib/spark/audio";

export function DrumHeadTuner() {
  const mic = useTunerMic(35, 900, "drum");
  const [reference, setReference] = useState<number | null>(null);
  const active = mic.status === "starting" || mic.status === "live";
  const cents = reference !== null && mic.hz !== null ? 1200 * Math.log2(mic.hz / reference) : null;

  return (
    <div className="space-y-8">
      <section className="space-y-4" aria-label="Drumhead tuning">
        <h2 className="font-display text-xl font-semibold">Match the lugs on one head</h2>
        <p className="text-sm leading-relaxed text-muted">
          Start the mic. Tap the head lightly near a tension rod and let it ring. Save that tap as
          your reference, then tap the same distance from the rim at the opposite rod. If the next
          tap reads low, tighten that rod a little. If it reads high, loosen it a little. Work
          across the head and recheck the first lug.
        </p>
        <a
          className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline underline-offset-4"
          href="https://support.dwdrums.com/hc/en-us/articles/18798461437339-How-do-I-tune-my-drums"
          target="_blank"
          rel="noreferrer"
        >
          Watch John Good tune a drumhead for DW Drums
        </a>
        <div className="space-y-2 rounded-xl border border-border bg-surface p-4 tabular">
          <p>
            Reference lug <strong>{reference === null ? "—" : `${reference.toFixed(1)} Hz`}</strong>
          </p>
          <p>
            Last clear lug tap <strong>{mic.hz === null ? "—" : `${mic.hz.toFixed(1)} Hz`}</strong>
          </p>
          {cents !== null && (
            <p aria-live="polite" className="font-semibold">
              {Math.round(cents) > 0 ? "+" : ""}
              {Math.round(cents)} cents ·{" "}
              {Math.abs(cents) < 8 ? "Matched" : cents < 0 ? "Low" : "High"}
            </p>
          )}
          {mic.status === "live" && mic.hz === null && (
            <p className="text-sm text-muted">
              {reference === null ? "Tap near the first lug." : "Tap near another lug."} Let one tap
              die away before the next. If the drum buzzes, release the snare wires and try again.
            </p>
          )}
        </div>
        {mic.error && (
          <p role="alert" className="text-sm text-warn">
            {mic.error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant={active ? "secondary" : "primary"}
            onClick={() => (active ? mic.stop() : void mic.start())}
          >
            {mic.status === "starting"
              ? "Cancel mic request"
              : active
                ? "Stop mic"
                : "Listen with mic"}
          </Button>
          <Button
            variant="secondary"
            disabled={mic.hz === null}
            onClick={() => {
              if (mic.hz === null) return;
              setReference(mic.hz);
              mic.pauseForReference(0);
            }}
          >
            {reference === null ? "Save reference lug" : "Use this tap as reference"}
          </Button>
        </div>
      </section>
      <section className="space-y-3" aria-label="Kit sounds">
        <h2 className="font-display text-xl font-semibold">Kit sounds</h2>
        <p className="text-sm text-muted">
          Tap a pad to hear the electronic kit. Cymbals have no tension rods to match.
        </p>
        <DrumPads
          active={null}
          onHit={(pad) => {
            mic.pauseForReference(0.6);
            drumHit(pad);
          }}
        />
      </section>
    </div>
  );
}
