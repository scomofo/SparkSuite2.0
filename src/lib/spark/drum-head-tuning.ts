import { rmsLevel } from "./strum-detection.ts";

// Drum modes are inharmonic. Compare the prominent ringing mode near a lug
// directly rather than inferring a musical fundamental from its overtones.
function ringingPeak(spectrum: Float32Array, binHz: number) {
  let totalPower = 0;
  let peak = 0;
  const end = Math.min(spectrum.length - 2, Math.ceil(3000 / binHz));
  for (let i = 1; i <= end; i++) {
    const power = 10 ** (spectrum[i] / 10);
    totalPower += power;
    if (!peak || spectrum[i] > spectrum[peak]) peak = i;
  }
  if (peak < 2 || spectrum[peak] < -68 || !totalPower) return null;
  let bandPower = 0;
  for (let i = peak - 2; i <= Math.min(end, peak + 2); i++) bandPower += 10 ** (spectrum[i] / 10);
  if (bandPower / totalPower < 0.45) return null;
  const left = spectrum[peak - 1];
  const middle = spectrum[peak];
  const right = spectrum[peak + 1];
  const shift = (left - right) / (2 * (left - 2 * middle + right));
  if (!Number.isFinite(shift) || Math.abs(shift) > 0.5) return null;
  const hz = (peak + shift) * binHz;
  return hz >= 35 && hz <= 900 ? hz : null;
}

export class DrumTapDetector {
  private previousLevel = 0;
  private started = -Infinity;
  private peakLevel = 0;
  private ringEstimates: number[] = [];
  private listening = false;

  /** Returns one frequency after a distinct attack, a consistent ring and some decay. */
  measure(samples: Float32Array, spectrum: Float32Array, rate: number, now: number) {
    const tail = samples.subarray(-Math.round(rate * 0.012));
    const level = rmsLevel(tail);
    if (now - this.started > 160 && level > 0.003 && level > this.previousLevel * 1.8 + 0.001) {
      this.started = now;
      this.peakLevel = level;
      this.ringEstimates = [];
      this.listening = true;
    }
    this.previousLevel = level;
    if (!this.listening) return null;
    this.peakLevel = Math.max(this.peakLevel, level);
    const ageMs = now - this.started;
    if (ageMs > 420) this.listening = false;
    // Early estimates can shift while the impact moves through the FFT window.
    if (!this.listening || ageMs < (650 * samples.length) / rate) return null;
    const hz = ringingPeak(spectrum, rate / samples.length);
    if (hz === null) {
      this.ringEstimates = [];
      return null;
    }
    this.ringEstimates.push(hz);
    if (this.ringEstimates.length > 3) this.ringEstimates.shift();
    if (this.ringEstimates.length < 3 || level > this.peakLevel * 0.8) return null;
    const [first, previous, latest] = this.ringEstimates;
    if (Math.abs(1200 * Math.log2(latest / previous)) > 5) return null;
    this.listening = false;
    return [first, previous, latest].sort((a, b) => a - b)[1];
  }
}
