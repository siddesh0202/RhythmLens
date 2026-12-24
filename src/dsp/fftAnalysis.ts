import { BandpassConfig, FFTResult } from './types';

/**
 * In-place iterative Radix-2 Cooley-Tukey Fast Fourier Transform.
 * Expects real and imag arrays of power-of-two length N.
 */
export function radix2FFT(real: Float64Array, imag: Float64Array): void {
  const n = real.length;
  if (n <= 1) return;

  // Bit-reversal permutation
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }

  // Butterfly stages
  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wLenCos = Math.cos(ang);
    const wLenSin = Math.sin(ang);

    for (let i = 0; i < n; i += len) {
      let wCos = 1;
      let wSin = 0;
      for (let k = 0; k < halfLen; k++) {
        const uRe = real[i + k];
        const uIm = imag[i + k];
        const vRe = real[i + k + halfLen] * wCos - imag[i + k + halfLen] * wSin;
        const vIm = real[i + k + halfLen] * wSin + imag[i + k + halfLen] * wCos;

        real[i + k] = uRe + vRe;
        imag[i + k] = uIm + vIm;
        real[i + k + halfLen] = uRe - vRe;
        imag[i + k + halfLen] = uIm - vIm;

        const nextCos = wCos * wLenCos - wSin * wLenSin;
        wSin = wCos * wLenSin + wSin * wLenCos;
        wCos = nextCos;
      }
    }
  }
}

function nextPowerOfTwo(v: number): number {
  let p = 1;
  while (p < v) p <<= 1;
  return p;
}

/**
 * Conventional FFT-based periodicity estimation on a uniformly resampled,
 * preprocessed PPG signal.
 *
 * Uses a Hann window to suppress spectral leakage, zero-padding to >= 4096
 * samples for fine frequency grid evaluation, and parabolic peak interpolation
 * around the dominant cardiac-band bin.
 */
export function runFFTAnalysis(
  signal: number[],
  sampleRateHz: number,
  bandpass: BandpassConfig
): FFTResult {
  const tStart = performance.now();
  const n = signal.length;

  if (n < 16) {
    return {
      frequenciesHz: [],
      bpmAxis: [],
      magnitudes: [],
      normalizedPower: [],
      dominantFreqHz: 0,
      dominantPeriodSamples: 0,
      dominantBpm: 0,
      peakContrastRatio: 0,
      bandSnrDb: -20,
      fftSize: 0,
      binResolutionHz: 0,
      durationMs: performance.now() - tStart,
    };
  }

  const fftSize = Math.max(4096, nextPowerOfTwo(n * 2));
  const real = new Float64Array(fftSize);
  const imag = new Float64Array(fftSize);

  // Apply Hann window and remove any residual mean
  let mean = 0;
  for (let i = 0; i < n; i++) mean += signal[i];
  mean /= n;

  let windowSum = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    real[i] = (signal[i] - mean) * w;
    windowSum += w;
  }

  radix2FFT(real, imag);

  const binResolutionHz = sampleRateHz / fftSize;
  const minBin = Math.max(1, Math.floor(bandpass.lowHz / binResolutionHz));
  const maxBin = Math.min(
    Math.floor(fftSize / 2) - 1,
    Math.ceil(bandpass.highHz / binResolutionHz)
  );

  const frequenciesHz: number[] = [];
  const bpmAxis: number[] = [];
  const magnitudes: number[] = [];
  const powers: number[] = [];

  let peakIdx = 0;
  let peakPower = -1;

  for (let bin = minBin; bin <= maxBin; bin++) {
    const freq = bin * binResolutionHz;
    const mag = Math.hypot(real[bin], imag[bin]) / Math.max(1e-9, windowSum);
    const pwr = mag * mag;

    frequenciesHz.push(freq);
    bpmAxis.push(freq * 60);
    magnitudes.push(mag);
    powers.push(pwr);

    if (pwr > peakPower) {
      peakPower = pwr;
      peakIdx = powers.length - 1;
    }
  }

  const normalizedPower = powers.map((p) => (peakPower > 1e-18 ? p / peakPower : 0));

  // Parabolic interpolation in log-power domain for sub-bin accuracy
  let dominantFreqHz = frequenciesHz[peakIdx] ?? 0;
  if (peakIdx > 0 && peakIdx < powers.length - 1 && peakPower > 1e-18) {
    const eps = 1e-18;
    const alpha = Math.log(powers[peakIdx - 1] + eps);
    const beta = Math.log(powers[peakIdx] + eps);
    const gamma = Math.log(powers[peakIdx + 1] + eps);
    const denom = alpha - 2 * beta + gamma;
    if (Math.abs(denom) > 1e-12) {
      const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (alpha - gamma)) / denom));
      dominantFreqHz = (minBin + peakIdx + delta) * binResolutionHz;
    }
  }

  const dominantBpm = dominantFreqHz * 60;
  const dominantPeriodSamples = dominantFreqHz > 0 ? sampleRateHz / dominantFreqHz : 0;

  // Spectral SNR & peak contrast ratio within cardiac band
  // Signal power = +/- 0.12 Hz around dominant peak; noise power = remaining band bins
  const peakHalfWidthHz = 0.12;
  let signalPowerSum = 0;
  let noisePowerSum = 0;
  let noiseCount = 0;
  const nonPeakPowers: number[] = [];

  for (let i = 0; i < powers.length; i++) {
    if (Math.abs(frequenciesHz[i] - dominantFreqHz) <= peakHalfWidthHz) {
      signalPowerSum += powers[i];
    } else {
      noisePowerSum += powers[i];
      noiseCount++;
      nonPeakPowers.push(powers[i]);
    }
  }

  const bandSnrDb =
    noisePowerSum > 1e-18 && signalPowerSum > 1e-18
      ? 10 * Math.log10(signalPowerSum / noisePowerSum)
      : -20;

  nonPeakPowers.sort((a, b) => a - b);
  const medianNoisePower =
    nonPeakPowers.length > 0 ? nonPeakPowers[Math.floor(nonPeakPowers.length / 2)] : 1e-12;
  const peakContrastRatio =
    medianNoisePower > 1e-18 ? peakPower / medianNoisePower : 0;

  return {
    frequenciesHz,
    bpmAxis,
    magnitudes,
    normalizedPower,
    dominantFreqHz,
    dominantPeriodSamples,
    dominantBpm,
    peakContrastRatio,
    bandSnrDb,
    fftSize,
    binResolutionHz,
    durationMs: performance.now() - tStart,
  };
}
