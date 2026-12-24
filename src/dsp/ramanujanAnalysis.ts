import { BandpassConfig, HeatmapWindow, RamanujanResult } from './types';

/**
 * Greatest common divisor via Euclidean algorithm.
 */
export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

/**
 * Euler's totient function phi(q): count of integers 1 <= k <= q coprime to q.
 */
export function eulerTotient(q: number): number {
  let n = Math.trunc(q);
  if (n <= 0) return 0;
  let result = n;
  for (let p = 2; p * p <= n; p++) {
    if (n % p === 0) {
      while (n % p === 0) n = Math.trunc(n / p);
      result -= Math.trunc(result / p);
    }
  }
  if (n > 1) {
    result -= Math.trunc(result / n);
  }
  return result;
}

/**
 * Mobius function mu(n):
 *  1  if n is square-free with an even number of prime factors
 * -1  if n is square-free with an odd number of prime factors
 *  0  if n is divisible by the square of a prime
 */
export function mobius(n: number): number {
  let v = Math.trunc(n);
  if (v <= 0) return 0;
  if (v === 1) return 1;
  let primeCount = 0;
  for (let p = 2; p * p <= v; p++) {
    if (v % p === 0) {
      v = Math.trunc(v / p);
      if (v % p === 0) return 0; // divisible by p^2
      primeCount++;
    }
  }
  if (v > 1) primeCount++;
  return primeCount % 2 === 0 ? 1 : -1;
}

/**
 * Exact integer Ramanujan's sum c_q(n) via Holder's identity:
 *
 *   c_q(n) = sum_{1 <= k <= q, gcd(k,q)=1} cos(2*pi*k*n / q)
 *          = mu(q / d) * phi(q) / phi(q / d),   where d = gcd(q, n)
 *
 * Holder's identity produces exact integers with zero floating-point drift.
 */
export function ramanujanSum(q: number, n: number): number {
  const qi = Math.trunc(q);
  if (qi <= 0) return 0;
  const d = gcd(qi, n);
  const ratio = Math.trunc(qi / d);
  const muVal = mobius(ratio);
  if (muVal === 0) return 0;
  return Math.round((muVal * eulerTotient(qi)) / eulerTotient(ratio));
}

/**
 * Direct trigonometric definition of Ramanujan's sum c_q(n) for verification
 * against Holder's integer formula.
 */
export function ramanujanSumTrig(q: number, n: number): number {
  const qi = Math.trunc(q);
  if (qi <= 0) return 0;
  let sum = 0;
  for (let k = 1; k <= qi; k++) {
    if (gcd(k, qi) === 1) {
      sum += Math.cos((2 * Math.PI * k * n) / qi);
    }
  }
  return sum;
}

/**
 * Generates one full period [c_q(0), c_q(1), ..., c_q(q - 1)] of Ramanujan's sum.
 */
export function ramanujanSequence(q: number): number[] {
  const qi = Math.max(1, Math.trunc(q));
  const seq = new Array<number>(qi);
  for (let n = 0; n < qi; n++) {
    seq[n] = ramanujanSum(qi, n);
  }
  return seq;
}

/**
 * Ramanujan Filter Bank (RFB) periodicity analysis based on:
 *   P. P. Vaidyanathan (2014), "Ramanujan Sums in the Context of Signal Processing"
 *   S. V. Tenneti & P. P. Vaidyanathan (2015), "Ramanujan Filter Banks for Estimation
 *   and Tracking of Periodicity".
 *
 * Mathematical pipeline:
 * 1. For each candidate integer period q spanning [lowHz, highHz] at uniform rate fs:
 *    Construct the Ramanujan FIR filter h_q[m] = c_q(m mod q) / (R_q * q) of length
 *    L_q = R_q * q. By periodicity of c_q, convolution is computed identically via a
 *    single-period filter u_q[n] = (1/q) * sum_{j=0}^{q-1} c_q(j) x[n - j] followed by
 *    an exact O(1) strided R_q-period accumulator y_q[n] = (1/R_q) sum_{r=0}^{R_q-1} u_q[n - r*q].
 *
 * 2. Because the DFT of c_q(n) has unit gain at ALL coprime harmonics k/q (gcd(k,q)=1),
 *    a high-frequency cardiac pulse at f0 can also pass through a larger prime period
 *    q' ≈ k*q via its k-th coprime harmonic (k >= 2). To resolve fundamental periods
 *    without heuristic suppression, we compute each branch's local fundamental-to-subspace
 *    energy fraction gamma_q = E_{k=1}(y_q) / E_total(y_q) over short 3-period coherent
 *    blocks (preserving sensitivity to drifting/chirp periods).
 *
 * 3. Simultaneously evaluates time-windowed periodicity profiles from y_q[n] to build
 *    the Time x BPM Ramanujan periodicity heatmap.
 */
export function runRamanujanFilterBank(
  signal: number[],
  sampleRateHz: number,
  bandpass: BandpassConfig
): RamanujanResult {
  const tStart = performance.now();
  const n = signal.length;

  if (n < 32) {
    return {
      periods: [],
      bpmAxis: [],
      rawBranchEnergy: [],
      fundamentalEnergy: [],
      normalizedEnergy: [],
      dominantPeriodSamples: 0,
      dominantFreqHz: 0,
      dominantBpm: 0,
      peakContrastRatio: 0,
      subspaceSnrDb: -20,
      pMin: 0,
      pMax: 0,
      heatmapWindows: [],
      durationMs: performance.now() - tStart,
    };
  }

  const pMin = Math.max(4, Math.floor(sampleRateHz / Math.max(0.5, bandpass.highHz)));
  const pMax = Math.min(
    Math.floor(n / 2.5),
    Math.ceil(sampleRateHz / Math.max(0.3, bandpass.lowHz))
  );

  if (pMax <= pMin) {
    return {
      periods: [],
      bpmAxis: [],
      rawBranchEnergy: [],
      fundamentalEnergy: [],
      normalizedEnergy: [],
      dominantPeriodSamples: 0,
      dominantFreqHz: 0,
      dominantBpm: 0,
      peakContrastRatio: 0,
      subspaceSnrDb: -20,
      pMin,
      pMax,
      heatmapWindows: [],
      durationMs: performance.now() - tStart,
    };
  }

  const periods: number[] = [];
  const bpmAxis: number[] = [];
  const rawBranchEnergy: number[] = [];
  const fundamentalEnergy: number[] = [];

  // Configure sliding windows for time-frequency periodicity heatmap (~5s windows, 1s step)
  const durationSec = n / sampleRateHz;
  const heatmapWinSec = Math.min(5.0, Math.max(3.0, durationSec * 0.25));
  const heatmapStepSec = durationSec > 18 ? 1.5 : 1.0;
  const heatmapWinSamples = Math.max(16, Math.round(heatmapWinSec * sampleRateHz));
  const heatmapStepSamples = Math.max(8, Math.round(heatmapStepSec * sampleRateHz));

  const windowStarts: number[] = [];
  for (let ws = 0; ws + heatmapWinSamples <= n; ws += heatmapStepSamples) {
    windowStarts.push(ws);
  }
  if (windowStarts.length === 0) {
    windowStarts.push(0);
  }
  const numWindows = windowStarts.length;
  const numPeriods = pMax - pMin + 1;

  // Store raw window-period energy matrix: heatmapRaw[w][pIdx]
  const heatmapRaw: number[][] = Array.from({ length: numWindows }, () =>
    new Array<number>(numPeriods).fill(0)
  );

  // Reusable buffers
  const uBuf = new Float64Array(n);
  const yBuf = new Float64Array(n);

  for (let pIdx = 0; pIdx < numPeriods; pIdx++) {
    const q = pMin + pIdx;
    const cq = ramanujanSequence(q);

    // Choose multi-period repetition count R_q balancing selectivity (~4.5s) and time coverage
    const targetFilterSamples = Math.min(Math.floor(n * 0.38), Math.round(sampleRateHz * 4.5));
    const repeats = Math.max(2, Math.floor(targetFilterSamples / q));
    const filterLen = repeats * q;

    // Step 1a: Single-period Ramanujan FIR pass u_q[i] = (1/q) * sum_{j=0}^{q-1} c_q(j) x[i - j]
    const invQ = 1 / q;
    uBuf.fill(0, 0, q - 1);
    for (let i = q - 1; i < n; i++) {
      let acc = 0;
      for (let j = 0; j < q; j++) {
        acc += cq[j] * signal[i - j];
      }
      uBuf[i] = acc * invQ;
    }

    // Step 1b: Exact strided R_q-period average y_q[i] = (1/R_q) * sum_{r=0}^{R_q-1} u_q[i - r*q]
    const invR = 1 / repeats;
    yBuf.fill(0, 0, filterLen - 1);
    for (let i = filterLen - 1; i < n; i++) {
      if (i < filterLen - 1 + q) {
        let sum = 0;
        for (let r = 0; r < repeats; r++) {
          sum += uBuf[i - r * q];
        }
        yBuf[i] = sum * invR;
      } else {
        // O(1) recurrence: y[i] = y[i - q] + (u[i] - u[i - R*q]) / R
        yBuf[i] = yBuf[i - q] + (uBuf[i] - uBuf[i - filterLen]) * invR;
      }
    }

    const validStart = filterLen - 1;
    const validCount = Math.max(1, n - validStart);

    // Step 2: Compute branch total energy and local-block fundamental k=1 coherence ratio
    let totalSq = 0;
    for (let i = validStart; i < n; i++) {
      const v = yBuf[i];
      totalSq += v * v;
    }
    const branchEnergy = totalSq / validCount;

    // Evaluate fundamental k=1 energy across short coherent blocks (2*q samples)
    // to separate true period-q oscillations from higher coprime harmonics (k >= 2)
    // while remaining accurate for drifting/changing-period signals.
    const blockLen = Math.min(validCount, Math.max(q, 2 * q));
    const blockStep = Math.max(q, Math.floor(blockLen / 2));
    const twoPiOverQ = (2 * Math.PI) / q;

    // Precompute cos/sin lookup table over one period q
    const cosTab = new Float64Array(q);
    const sinTab = new Float64Array(q);
    for (let m = 0; m < q; m++) {
      cosTab[m] = Math.cos(twoPiOverQ * m);
      sinTab[m] = Math.sin(twoPiOverQ * m);
    }

    let fundEnergyWeightedSum = 0;
    let totalBlockWeight = 0;

    for (let bStart = validStart; bStart < n; bStart += blockStep) {
      const bEnd = Math.min(n, bStart + blockLen);
      const len = bEnd - bStart;
      if (len < q) break;

      // Trim to integer multiple of q for exact orthogonality of k=1 vs k>=2
      const exactLen = Math.floor(len / q) * q;
      const exactEnd = bStart + exactLen;

      let c1 = 0;
      let s1 = 0;
      let blkEnergy = 0;
      for (let i = bStart; i < exactEnd; i++) {
        const v = yBuf[i];
        const phaseIdx = (i - bStart) % q;
        c1 += v * cosTab[phaseIdx];
        s1 += v * sinTab[phaseIdx];
        blkEnergy += v * v;
      }
      const meanBlkE = blkEnergy / exactLen;
      const cNorm = (2 * c1) / exactLen;
      const sNorm = (2 * s1) / exactLen;
      const fundE = 0.5 * (cNorm * cNorm + sNorm * sNorm);

      // Weight block by its actual energy contribution
      const clampedFund = Math.min(meanBlkE, fundE);
      fundEnergyWeightedSum += clampedFund * exactLen;
      totalBlockWeight += exactLen;

      if (bEnd >= n) break;
    }

    const fundE = totalBlockWeight > 0 ? fundEnergyWeightedSum / totalBlockWeight : 0;

    periods.push(q);
    bpmAxis.push((sampleRateHz / q) * 60);
    rawBranchEnergy.push(branchEnergy);
    fundamentalEnergy.push(fundE);

    // Step 3: Populate time-windowed heatmap using shorter 2-period local filter u_q
    // aligned to window centers so time localization is sharp even at signal start
    for (let w = 0; w < numWindows; w++) {
      const ws = windowStarts[w];
      const we = Math.min(n, ws + heatmapWinSamples);
      // Use yBuf where valid, falling back to uBuf at the start of the recording
      const effStart = Math.max(ws, q - 1);
      const effLen = Math.floor((we - effStart) / q) * q;
      if (effLen < q) {
        heatmapRaw[w][pIdx] = 0;
        continue;
      }
      const effEnd = effStart + effLen;
      let wc = 0;
      let wsSin = 0;
      for (let i = effStart; i < effEnd; i++) {
        const val = i >= validStart ? yBuf[i] : uBuf[i];
        const phaseIdx = (i - effStart) % q;
        wc += val * cosTab[phaseIdx];
        wsSin += val * sinTab[phaseIdx];
      }
      const cn = (2 * wc) / effLen;
      const sn = (2 * wsSin) / effLen;
      heatmapRaw[w][pIdx] = 0.5 * (cn * cn + sn * sn);
    }
  }

  // Locate dominant period peak in fundamental-resolved Ramanujan energy
  let peakIdx = 0;
  let peakVal = -1;
  for (let i = 0; i < fundamentalEnergy.length; i++) {
    if (fundamentalEnergy[i] > peakVal) {
      peakVal = fundamentalEnergy[i];
      peakIdx = i;
    }
  }

  const normalizedEnergy = fundamentalEnergy.map((e) => (peakVal > 1e-18 ? e / peakVal : 0));

  // Parabolic sub-period refinement around dominant integer period q*
  let dominantPeriodSamples = periods[peakIdx] ?? 0;
  if (peakIdx > 0 && peakIdx < fundamentalEnergy.length - 1 && peakVal > 1e-18) {
    const yL = fundamentalEnergy[peakIdx - 1];
    const yC = fundamentalEnergy[peakIdx];
    const yR = fundamentalEnergy[peakIdx + 1];
    const denom = yL - 2 * yC + yR;
    if (Math.abs(denom) > 1e-12) {
      const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (yL - yR)) / denom));
      dominantPeriodSamples = periods[peakIdx] + delta;
    }
  }

  const dominantFreqHz = dominantPeriodSamples > 0 ? sampleRateHz / dominantPeriodSamples : 0;
  const dominantBpm = dominantFreqHz * 60;

  // Compute Ramanujan periodicity contrast ratio & SNR outside main lobe
  const nonPeakVals: number[] = [];
  let sigSum = 0;
  let noiseSum = 0;
  for (let i = 0; i < fundamentalEnergy.length; i++) {
    if (Math.abs(periods[i] - dominantPeriodSamples) <= Math.max(2, dominantPeriodSamples * 0.08)) {
      sigSum += fundamentalEnergy[i];
    } else {
      noiseSum += fundamentalEnergy[i];
      nonPeakVals.push(fundamentalEnergy[i]);
    }
  }
  nonPeakVals.sort((a, b) => a - b);
  const medianOffPeak =
    nonPeakVals.length > 0 ? nonPeakVals[Math.floor(nonPeakVals.length / 2)] : 1e-12;
  const peakContrastRatio = medianOffPeak > 1e-18 ? peakVal / medianOffPeak : 0;
  const subspaceSnrDb =
    noiseSum > 1e-18 && sigSum > 1e-18 ? 10 * Math.log10(sigSum / noiseSum) : -20;

  // Build normalized heatmap windows
  const heatmapWindows: HeatmapWindow[] = windowStarts.map((ws, wIdx) => {
    const row = heatmapRaw[wIdx];
    let wMax = 0;
    let wPeakIdx = 0;
    for (let p = 0; p < row.length; p++) {
      if (row[p] > wMax) {
        wMax = row[p];
        wPeakIdx = p;
      }
    }
    const sorted = [...row].sort((a, b) => a - b);
    const wMed = sorted[Math.floor(sorted.length / 2)] || 1e-12;
    const peakRatio = wMed > 1e-18 ? wMax / wMed : 0;

    // Parabolic sub-period refinement for window dominant BPM
    let wPeriod = periods[wPeakIdx] ?? dominantPeriodSamples;
    if (wPeakIdx > 0 && wPeakIdx < row.length - 1 && wMax > 1e-18) {
      const a = row[wPeakIdx - 1];
      const b = row[wPeakIdx];
      const c = row[wPeakIdx + 1];
      const den = a - 2 * b + c;
      if (Math.abs(den) > 1e-12) {
        const d = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den));
        wPeriod = periods[wPeakIdx] + d;
      }
    }

    const startSec = ws / sampleRateHz;
    const endSec = Math.min(n, ws + heatmapWinSamples) / sampleRateHz;
    return {
      windowStartSec: startSec,
      windowEndSec: endSec,
      centerSec: (startSec + endSec) / 2,
      dominantBpm: wPeriod > 0 ? (sampleRateHz / wPeriod) * 60 : 0,
      peakRatio,
      profile: row.map((v) => (wMax > 1e-18 ? v / wMax : 0)),
    };
  });

  return {
    periods,
    bpmAxis,
    rawBranchEnergy,
    fundamentalEnergy,
    normalizedEnergy,
    dominantPeriodSamples,
    dominantFreqHz,
    dominantBpm,
    peakContrastRatio,
    subspaceSnrDb,
    pMin,
    pMax,
    heatmapWindows,
    durationMs: performance.now() - tStart,
  };
}
