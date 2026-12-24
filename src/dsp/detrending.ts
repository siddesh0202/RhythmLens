import { DetrendResult } from './types';

/**
 * Removes linear drift and low-frequency wander (respiration, finger pressure)
 * from a uniformly resampled PPG signal.
 *
 * Stage 1: Ordinary least-squares linear trend removal.
 * Stage 2: Zero-phase symmetric moving-average baseline subtraction
 *          (window ~1.25 s, reflected boundary padding to prevent edge transients).
 */
export function detrendSignal(
  signal: number[],
  sampleRateHz: number,
  movingWindowSec = 1.25
): DetrendResult {
  const n = signal.length;
  if (n < 4) {
    return {
      baseline: [...signal],
      detrended: signal.map(() => 0),
      linearSlopePerSec: 0,
      windowSamples: 1,
    };
  }

  // Stage 1: Linear regression y = a + b*i
  const meanX = (n - 1) / 2;
  let sumY = 0;
  for (let i = 0; i < n; i++) sumY += signal[i];
  const meanY = sumY / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = i - meanX;
    num += dx * (signal[i] - meanY);
    den += dx * dx;
  }
  const slopePerSample = den > 0 ? num / den : 0;
  const intercept = meanY - slopePerSample * meanX;

  const linearRemoved = new Array<number>(n);
  const linearBaseline = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const lin = intercept + slopePerSample * i;
    linearBaseline[i] = lin;
    linearRemoved[i] = signal[i] - lin;
  }

  // Stage 2: Symmetric moving-average trend removal with reflection padding
  let halfWin = Math.max(2, Math.round((movingWindowSec * sampleRateHz) / 2));
  halfWin = Math.min(halfWin, Math.max(2, Math.floor(n / 4)));
  const winLen = 2 * halfWin + 1;

  // Build reflected buffer of length n + 2 * halfWin
  const padded = new Array<number>(n + 2 * halfWin);
  for (let i = 0; i < halfWin; i++) {
    const srcIdx = Math.min(n - 1, halfWin - i);
    padded[i] = 2 * linearRemoved[0] - linearRemoved[srcIdx];
  }
  for (let i = 0; i < n; i++) {
    padded[halfWin + i] = linearRemoved[i];
  }
  for (let i = 0; i < halfWin; i++) {
    const srcIdx = Math.max(0, n - 2 - i);
    padded[halfWin + n + i] = 2 * linearRemoved[n - 1] - linearRemoved[srcIdx];
  }

  // O(N) prefix-sum moving average
  const smoothTrend = new Array<number>(n);
  let rollingSum = 0;
  for (let i = 0; i < winLen; i++) {
    rollingSum += padded[i];
  }
  smoothTrend[0] = rollingSum / winLen;

  for (let i = 1; i < n; i++) {
    rollingSum += padded[i + winLen - 1] - padded[i - 1];
    smoothTrend[i] = rollingSum / winLen;
  }

  const baseline = new Array<number>(n);
  const detrended = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    baseline[i] = linearBaseline[i] + smoothTrend[i];
    detrended[i] = linearRemoved[i] - smoothTrend[i];
  }

  return {
    baseline,
    detrended,
    linearSlopePerSec: slopePerSample * sampleRateHz,
    windowSamples: winLen,
  };
}
