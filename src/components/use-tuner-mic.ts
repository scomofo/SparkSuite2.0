import { useCallback, useEffect, useRef, useState } from "react";
import { unlockAudio } from "@/lib/spark/audio";
import { DrumTapDetector } from "@/lib/spark/drum-head-tuning";
import { initMicrophone } from "@/lib/spark/mic-session";
import { rmsLevel } from "@/lib/spark/strum-detection";
import { detectTunerPitch, startMicAnalyser, tunerWindow } from "@/lib/spark/tuner";

type MicStatus = "idle" | "starting" | "live" | "error";
type TunerSession = { id: number; release?: () => void };

/** Capture a measured pitch. Each tuner decides how that pitch maps to its current target. */
export function useTunerMic(lowestHz: number, highestHz = 1200, mode: "note" | "drum" = "note") {
  const [hz, setHz] = useState<number | null>(null);
  const [level, setLevel] = useState(0);
  const [status, setStatus] = useState<MicStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const session = useRef<TunerSession | null>(null);
  const referenceEndsAt = useRef(-Infinity);

  const release = useCallback(() => {
    const current = session.current;
    session.current = null;
    current?.release?.();
  }, []);

  const stop = useCallback(() => {
    release();
    setHz(null);
    setLevel(0);
    setError(null);
    setStatus("idle");
  }, [release]);

  useEffect(() => {
    stop();
    return release;
  }, [lowestHz, highestHz, mode, stop, release]);

  function pauseForReference(durationSeconds: number) {
    referenceEndsAt.current = Math.max(
      referenceEndsAt.current,
      performance.now() + 1000 * durationSeconds,
    );
    setHz(null);
  }

  async function start() {
    if (session.current) return;
    const current: TunerSession = { id: ++sequence.current };
    session.current = current;
    setHz(null);
    setLevel(0);
    setError(null);
    setStatus("starting");
    unlockAudio();
    const result = await initMicrophone({
      startAnalyser: startMicAnalyser,
      request: current.id,
      isCurrent: (id) => session.current?.id === id,
      isSecureContext: window.isSecureContext,
    });
    // A stop or unmount can also occur between initMicrophone resolving and this continuation.
    if (session.current !== current) {
      if (result.status === "started") result.mic.stop();
      return;
    }
    if (result.status !== "started") {
      session.current = null;
      if (result.status === "blocked") {
        setError(result.error);
        setStatus("error");
      }
      return;
    }
    const mic = result.mic;
    let frame = 0;
    const track = mic.stream.getAudioTracks()[0];
    function inputEnded() {
      if (session.current !== current) return;
      stop();
      setError("Microphone disconnected. Check your input, then try again.");
      setStatus("error");
    }
    current.release = () => {
      cancelAnimationFrame(frame);
      track?.removeEventListener("ended", inputEnded);
      mic.stop();
    };
    if (!track || track.readyState === "ended") {
      inputEnded();
      return;
    }
    track.addEventListener("ended", inputEnded);
    const rate = mic.ctx.sampleRate;
    const { fftSize, decimate } = tunerWindow(lowestHz, rate);
    mic.analyser.fftSize = fftSize;
    const buffer = new Float32Array(fftSize);
    const drum = mode === "drum" ? new DrumTapDetector() : null;
    const spectrum = drum ? new Float32Array(mic.analyser.frequencyBinCount) : null;
    if (drum) mic.analyser.smoothingTimeConstant = 0;
    const windowMs = (1000 * fftSize) / rate;
    let lastFrame = -Infinity;
    let lastPitch = -Infinity;
    const tick = (now: number) => {
      if (session.current !== current) return;
      if (now - lastFrame >= (drum ? 20 : 80)) {
        lastFrame = now;
        mic.analyser.getFloatTimeDomainData(buffer);
        setLevel(rmsLevel(buffer));
        // Wait for the reference to finish and leave the analyser's rolling sample window.
        const canMeasure = now >= referenceEndsAt.current + windowMs;
        if (canMeasure && drum && spectrum) {
          mic.analyser.getFloatFrequencyData(spectrum);
          const tapHz = drum.measure(buffer, spectrum, rate, now);
          if (tapHz !== null) setHz(tapHz);
        } else if (canMeasure) {
          const measured = detectTunerPitch(buffer, rate, decimate, highestHz);
          if (measured >= lowestHz && measured <= highestHz) {
            lastPitch = now;
            setHz(measured);
          } else if (now - lastPitch >= 250) {
            setHz(null);
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };
    setStatus("live");
    frame = requestAnimationFrame(tick);
  }

  return { hz, level, status, error, start, stop, pauseForReference };
}
