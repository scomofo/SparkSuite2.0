import { OPEN_FREQ, STRING_NAMES } from "./guitar.ts";

/** YIN pitch detection. Returns Hz or -1. */
export function yinPitch(buf: Float32Array, sampleRate: number, threshold = 0.12): number {
  const n = buf.length;
  if (n < 64 || !Number.isFinite(sampleRate) || sampleRate <= 0) return -1;
  // Silence gate: skip O(n²) work on quiet frames (mic idle).
  let energy = 0;
  for (let i = 0; i < n; i += 4) energy += buf[i] * buf[i];
  if (energy / (n / 4) < 1e-6) return -1;
  const half = Math.floor(n / 2);
  const d = new Float32Array(half);
  for (let tau = 1; tau < half; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const diff = buf[i] - buf[i + tau];
      sum += diff * diff;
    }
    d[tau] = sum;
  }
  const cmnd = new Float32Array(half);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau < half; tau++) {
    running += d[tau];
    cmnd[tau] = (d[tau] * tau) / running;
  }
  let tau = 2;
  for (; tau < half; tau++) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 < half && cmnd[tau + 1] < cmnd[tau]) tau++;
      break;
    }
  }
  // A dip that is still falling at the final lag has no measured minimum.
  if (tau >= half - 1 || cmnd[tau] >= threshold) return -1;
  const s0 = cmnd[tau - 1];
  const s1 = cmnd[tau];
  const s2 = cmnd[tau + 1];
  const denom = 2 * (2 * s1 - s2 - s0);
  if (!Number.isFinite(denom) || denom === 0) return sampleRate / tau;
  const better = tau + (s2 - s0) / denom;
  if (!Number.isFinite(better) || better <= 0) return -1;
  return sampleRate / better;
}

export function nearestString(
  freq: number,
  freqs: number[] = OPEN_FREQ,
  names: readonly string[] = STRING_NAMES,
) {
  if (!Number.isFinite(freq) || freq <= 0 || freqs.length === 0) {
    return { index: -1, name: "-", cents: Number.NaN, target: Number.NaN };
  }
  let best = 0;
  let bestC = Infinity;
  for (let i = 0; i < freqs.length; i++) {
    const ref = freqs[i];
    if (!Number.isFinite(ref) || ref <= 0) continue;
    const cents = 1200 * Math.log2(freq / ref);
    if (Math.abs(cents) < Math.abs(bestC)) {
      bestC = cents;
      best = i;
    }
  }
  return { index: best, name: names[best] ?? "-", cents: bestC, target: freqs[best] ?? Number.NaN };
}

/**
 * Downsampled YIN for per-frame tuner ticks (review 2026-09).
 * Box-averages `decimate` samples into one (fewer taus AND fewer samples ≈
 * decimate² cheaper) then rescales. Call sites should ALSO throttle to
 * ~10-15Hz, not every rAF.
 *
 * The lowest detectable pitch is 2 × sampleRate / buf.length regardless of
 * `decimate`, so a low instrument needs a longer buffer, not less decimation:
 * 2048 samples floor at ~47 Hz on a 48 kHz mic (above bass low E, 41.2 Hz);
 * 8192 samples floor at ~12 Hz. Pair 8192 with decimate 4 for the same cost.
 */
export function yinPitchFast(buf: Float32Array, sampleRate: number, threshold = 0.12, decimate = 2): number {
  const step = Math.max(1, Math.floor(decimate));
  if (step === 1 || buf.length <= 128 * step) return yinPitch(buf, sampleRate, threshold);
  const len = Math.floor(buf.length / step);
  const down = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let sum = 0;
    for (let k = 0; k < step; k++) sum += buf[i * step + k];
    down[i] = sum / step;
  }
  return yinPitch(down, sampleRate / step, threshold);
}

/** Analyser length that puts `lowestHz` comfortably inside the YIN range. */
export function analyserSizeFor(lowestHz: number, sampleRate = 48000) {
  let size = 2048;
  while (size < 32768 && (2 * sampleRate) / size > lowestHz * 0.8) size *= 2;
  return size;
}

/** Use the capture context's rate for the window and keep YIN near 22 kHz on high-rate inputs. */
export function tunerWindow(lowestHz: number, sampleRate: number) {
  return {
    fftSize: analyserSizeFor(lowestHz, sampleRate),
    decimate: Math.max(1, Math.floor(sampleRate / 22050)),
  };
}

/** Measure several cycles together for treble notes, which have few samples per cycle. */
function refineTreblePitch(frame: Float32Array, sampleRate: number, estimate: number) {
  const period = sampleRate / estimate;
  const cycles = Math.max(1, Math.round(frame.length / (4 * period)));
  const center = cycles * period;
  const start = Math.max(1, Math.floor(center - period / 3));
  const end = Math.ceil(center + period / 3);
  const length = frame.length - end - 1;
  function difference(lag: number) {
    let sum = 0;
    for (let i = 0; i < length; i++) {
      const delta = frame[i + lag] - frame[i];
      sum += delta * delta;
    }
    return sum;
  }
  let best = start;
  let minimum = difference(start);
  for (let lag = start + 1; lag <= end; lag++) {
    const value = difference(lag);
    if (value < minimum) {
      minimum = value;
      best = lag;
    }
  }
  const left = difference(best - 1);
  const right = difference(best + 1);
  const curvature = left + right - 2 * minimum;
  if (best === start || best === end || curvature <= 0) return estimate;
  const refinedLag = best + (left - right) / (2 * curvature);
  return cycles * sampleRate / refinedLag;
}

/** Use a short high-resolution window for treble and the longer YIN window for bass. */
export function detectTunerPitch(buffer: Float32Array, sampleRate: number, decimate: number, highestHz: number) {
  if (highestHz > 1200) {
    const frame = buffer.subarray(-Math.round(0.016 * sampleRate));
    // Near C8 the first minimum can fall between samples. Allow a shallower
    // dip here, then measure multiple periods at the original sample rate.
    const treble = yinPitchFast(frame, sampleRate, 0.22, Math.max(1, Math.floor(sampleRate / 44100)));
    if (treble > 1000) return refineTreblePitch(frame, sampleRate, treble);
  }
  return yinPitchFast(buffer, sampleRate, 0.12, decimate);
}

export async function startMicAnalyser(fftSize = 2048, deviceId?: string): Promise<{
  analyser: AnalyserNode;
  ctx: AudioContext;
  stream: MediaStream;
  stop: () => void;
} | null> {
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  try {
    if (!navigator.mediaDevices?.getUserMedia) return null;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC({ latencyHint: "interactive" });
    if (ctx.state === "suspended") await ctx.resume();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = fftSize;
    src.connect(analyser);
    // Keep the microphone's WebAudio graph connected to a rendering sink.
    // Some browsers can suspend processing of an analyser-only dangling graph.
    // The zero-gain sink ensures live samples without playing the mic into the
    // speakers (which would create howl/echo and corrupt instrument detection).
    const silentSink = ctx.createGain();
    silentSink.gain.value = 0;
    analyser.connect(silentSink);
    silentSink.connect(ctx.destination);
    const activeStream = stream;
    const activeContext = ctx;
    return {
      analyser,
      ctx,
      stream,
      stop() {
        activeStream.getTracks().forEach((t) => t.stop());
        src.disconnect();
        analyser.disconnect();
        silentSink.disconnect();
        void activeContext.close();
      },
    };
  } catch {
    stream?.getTracks().forEach((t) => t.stop());
    if (ctx && ctx.state !== "closed") void ctx.close();
    return null;
  }
}
