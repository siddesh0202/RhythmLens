import { NormalizationResult } from './types';

/**
 * Z-score normalizes a filtered PPG signal to zero mean and unit variance.
 * Optionally applies gentle soft-clipping beyond +/- clipSigma to keep
 * extreme single-sample motion spikes from dominating spectral projections,
 * while recording the exact number of affected samples for transparency.
 */
export function normalizeSignal(
  signal: number[],
  clipSigma = 4.5
): NormalizationResult {
  const n = signal.length;
  if (n === 0) {
    return { normalized: [], mean: 0, stdDev: 0, clippedCount: 0 };
  }

  let sum = 0;
  for (let i = 0; i < n; i++) sum += signal[i];
  const mean = sum / n;

  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const d = signal[i] - mean;
    sumSq += d * d;
  }
  const stdDev = Math.sqrt(sumSq / n);

  if (stdDev < 1e-10) {
    return {
      normalized: signal.map(() => 0),
      mean,
      stdDev: 0,
      clippedCount: 0,
    };
  }

  const normalized = new Array<number>(n);
  let clippedCount = 0;

  for (let i = 0; i < n; i++) {
    let z = (signal[i] - mean) / stdDev;
    if (clipSigma > 0 && Math.abs(z) > clipSigma) {
      z = Math.sign(z) * (clipSigma + Math.tanh(Math.abs(z) - clipSigma));
      clippedCount++;
    }
    normalized[i] = z;
  }

  return {
    normalized,
    mean,
    stdDev,
    clippedCount,
  };
}
