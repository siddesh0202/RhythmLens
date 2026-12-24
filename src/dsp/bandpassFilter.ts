import { BandpassConfig } from './types';

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/**
 * Computes 2nd-order Butterworth low-pass biquad coefficients via bilinear transform.
 */
function designButterworthLowPass(cutoffHz: number, sampleRateHz: number): BiquadCoeffs {
  const nyquist = sampleRateHz / 2;
  const fc = Math.max(0.05, Math.min(nyquist * 0.92, cutoffHz));
  const k = Math.tan((Math.PI * fc) / sampleRateHz);
  const k2 = k * k;
  const sqrt2 = Math.SQRT2;
  const norm = 1 / (1 + sqrt2 * k + k2);

  return {
    b0: k2 * norm,
    b1: 2 * k2 * norm,
    b2: k2 * norm,
    a1: 2 * (k2 - 1) * norm,
    a2: (1 - sqrt2 * k + k2) * norm,
  };
}

/**
 * Computes 2nd-order Butterworth high-pass biquad coefficients via bilinear transform.
 */
function designButterworthHighPass(cutoffHz: number, sampleRateHz: number): BiquadCoeffs {
  const nyquist = sampleRateHz / 2;
  const fc = Math.max(0.05, Math.min(nyquist * 0.92, cutoffHz));
  const k = Math.tan((Math.PI * fc) / sampleRateHz);
  const k2 = k * k;
  const sqrt2 = Math.SQRT2;
  const norm = 1 / (1 + sqrt2 * k + k2);

  return {
    b0: 1 * norm,
    b1: -2 * norm,
    b2: 1 * norm,
    a1: 2 * (k2 - 1) * norm,
    a2: (1 - sqrt2 * k + k2) * norm,
  };
}

/**
 * Applies a single direct-form II transposed biquad filter pass.
 */
function applyBiquadForward(input: number[], c: BiquadCoeffs): number[] {
  const n = input.length;
  const out = new Array<number>(n);
  let z1 = 0;
  let z2 = 0;

  for (let i = 0; i < n; i++) {
    const x = input[i];
    const y = c.b0 * x + z1;
    z1 = c.b1 * x - c.a1 * y + z2;
    z2 = c.b2 * x - c.a2 * y;
    out[i] = y;
  }
  return out;
}

/**
 * Zero-phase forward-backward filtering (filtfilt) with odd-symmetric edge reflection
 * to suppress startup transients and guarantee zero phase distortion.
 */
function filtfiltBiquad(signal: number[], c: BiquadCoeffs): number[] {
  const n = signal.length;
  if (n < 8) return [...signal];

  const padLen = Math.min(n - 1, 48);
  const padded = new Array<number>(n + 2 * padLen);

  for (let i = 0; i < padLen; i++) {
    padded[i] = 2 * signal[0] - signal[padLen - i];
  }
  for (let i = 0; i < n; i++) {
    padded[padLen + i] = signal[i];
  }
  for (let i = 0; i < padLen; i++) {
    padded[padLen + n + i] = 2 * signal[n - 1] - signal[n - 2 - i];
  }

  const forward = applyBiquadForward(padded, c);
  forward.reverse();
  const backward = applyBiquadForward(forward, c);
  backward.reverse();

  return backward.slice(padLen, padLen + n);
}

/**
 * Applies a configurable zero-phase Butterworth bandpass filter (effective 4th-order
 * roll-off per edge) across [lowHz, highHz].
 */
export function applyBandpassFilter(
  signal: number[],
  sampleRateHz: number,
  config: BandpassConfig
): number[] {
  if (signal.length < 8) return [...signal];

  const nyquist = sampleRateHz / 2;
  const lowHz = Math.max(0.25, Math.min(nyquist * 0.7, config.lowHz));
  const highHz = Math.max(lowHz + 0.3, Math.min(nyquist * 0.9, config.highHz));

  const hp = designButterworthHighPass(lowHz, sampleRateHz);
  const lp = designButterworthLowPass(highHz, sampleRateHz);

  const highPassed = filtfiltBiquad(signal, hp);
  return filtfiltBiquad(highPassed, lp);
}
