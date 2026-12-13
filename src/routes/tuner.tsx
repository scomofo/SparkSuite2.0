import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { PlayCircle } from "lucide-react";
import { TunerPanel } from "@/components/tuner-panel";
import { DrumHeadTuner } from "@/components/drum-head-tuner";
import {
  INSTRUMENTS,
  instrumentById,
  isInstrumentId,
  type InstrumentId,
} from "@/lib/spark/instruments";
import { useSpark } from "@/store/spark";

export const Route = createFileRoute("/tuner")({
  validateSearch: (raw: Record<string, unknown>): { instrument?: InstrumentId } =>
    isInstrumentId(raw.instrument) ? { instrument: raw.instrument } : {},
  component: TunerPage,
});

const stringSetup: Partial<Record<InstrumentId, string>> = {
  guitar:
    "Start at the thickest string, E2. Work across to E4, the thin high E. Mute the other strings so only the one you pluck rings.",
  bass: "Start at the thickest string, E1. Pluck gently and let the low note settle. If you use an electric bass, place the microphone near your amp at a comfortable volume.",
  ukulele:
    "This is standard high-G tuning. In playing position start with the string nearest your face, G4, then C4, E4 and A4. The second string you tune sounds lower than the first.",
  banjo:
    "In open-G tuning the short fifth string is G4. Work across the other four strings from D3 through G3 and B3 to D4. The two D strings sound an octave apart.",
  violin:
    "Start with A4, then check D4, G3 and E5. Pluck once or draw a slow bow on one open string. Use a fine tuner for small adjustments if your violin has one.",
  lapsteel:
    "For standard six-string C6, lift the bar and pick one string at a time. Work from low C3 to high E4. Mute neighboring strings with your picking hand.",
};

function TunerPage() {
  const stand = useSpark((s) => s.instrument);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const instrument = search.instrument ?? stand;
  const inst = instrumentById(instrument);
  const kicker =
    inst.surface === "pads"
      ? "Kick · snare · hat · tom"
      : inst.surface === "keys" || inst.surface === "voice"
        ? "C3 · C4 · C5"
        : inst.stringNames.join(" ");
  return (
    <AppShell>
      <header className="px-5 pb-6 pt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] uppercase tracking-[0.22em] text-dim">{kicker}</p>
          <label className="flex items-center gap-2 text-sm text-muted">
            Instrument
            <select
              value={instrument}
              onChange={(event) => {
                const id = event.currentTarget.value;
                if (isInstrumentId(id))
                  void navigate({ search: { instrument: id }, replace: true });
              }}
              className="min-h-11 rounded-md border border-border bg-surface px-2 text-fg"
            >
              {INSTRUMENTS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight">
          {inst.surface === "pads" ? "Drum tuner" : inst.name + " tuner"}
        </h1>
        <p className="mt-3 text-muted">
          {inst.surface === "pads"
            ? "Match the pitch around an acoustic drumhead, or tap a pad to hear a kit sound."
            : instrument === "mandolin"
              ? "Start with the thickest pair. Tune one string at a time, then check the pair together."
              : inst.surface === "strings"
                ? "Pluck one open string and let it ring. The microphone compares its pitch with the nearest tuning target."
                : "Auto-detect names the note you play or sing. Tap a C reference to practice matching a fixed pitch."}
        </p>
      </header>
      <div className="px-5">
        {inst.surface === "pads" ? <DrumHeadTuner /> : <TunerPanel key={instrument} inst={inst} />}
        {inst.surface !== "pads" ? (
          <section className="mt-7 border-t border-border pt-5">
            <h2 className="font-display text-xl font-semibold">
              {instrument === "mandolin" ? "Tune your first pair" : "How to use the tuner"}
            </h2>
            {instrument === "mandolin" ? (
              <>
                <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-muted marker:font-semibold marker:text-fg">
                  <li>
                    <strong className="text-fg">Find G3.</strong> The eight strings form four pairs,
                    called courses. From thickest to thinnest they are G3, D4, A4 and E5. Tap G3 to
                    hear the target for both strings in the thickest pair.
                  </li>
                  <li>
                    <strong className="text-fg">Isolate one string.</strong> Tap{" "}
                    <b>Listen with mic</b> and allow microphone access. Let the reference fade. Rest
                    a fingertip lightly on one G string to quiet it, then pluck its partner without
                    pressing a fret.
                  </li>
                  <li>
                    <strong className="text-fg">Adjust its peg.</strong> Trace the ringing string to
                    its tuning peg. If the meter says flat, tighten a tiny amount and pluck again.
                    If sharp, loosen just below the target, then come up slowly until the meter
                    reads <b>In tune</b>.
                  </li>
                  <li>
                    <strong className="text-fg">Match its partner.</strong> Swap which string you
                    mute and tune the second one to G3. Pick both together. If you hear a pulsing
                    sound, recheck each string on its own. Repeat for D4, A4 and E5, then check all
                    four pairs once more.
                  </li>
                </ol>
                <a
                  className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-accent underline-offset-4 hover:underline"
                  href="https://mandolincompass.com/lessons/beginner/tuning/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <PlayCircle className="size-4 shrink-0" aria-hidden="true" />
                  Watch Brad Laird tune a mandolin
                </a>
              </>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-muted">
                {inst.surface === "strings"
                  ? [
                      stringSetup[instrument],
                      "Tap the target note, let it fade, then pluck. Flat means the string needs a little more tension. Sharp means it needs a little less. Make a small adjustment, then pluck again.",
                    ].join(" ")
                  : inst.surface === "keys"
                    ? "In Auto-detect, start the mic and play a single key with the sustain pedal up. The tuner compares it with equal temperament at A4 = 440 Hz. To check middle C by ear, tap C4 and play the key after the reference fades."
                    : "In Auto-detect, start the mic and hum a comfortable note on one breath. For pitch practice, tap a C, let it fade and hum it back. If the marker sits left of center, raise your pitch a little. If it sits to the right, lower your pitch."}
              </p>
            )}
            <p className="mt-3 text-sm leading-relaxed text-muted">
              To match by ear, leave the mic off. Tap a target, listen, then compare your note with
              it.
            </p>
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}
