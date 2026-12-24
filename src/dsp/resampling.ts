import { RawSample, ResampledChannels, SamplingDiagnostics } from './types';

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function stdDev(values: number[], mean: number): number {
  if (values.length < 2) return 0;
  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - mean;
    sumSq += d * d;
  }
  return Math.sqrt(sumSq / values.length);
}

/**
 * Monotone piecewise cubic Hermite interpolation (Fritsch-Carlson method).
 * Prevents overshoot/ringing when resampling PPG signals captured with
 * nonuniform smartphone camera frame timestamps onto a uniform time grid.
 */
function monotoneCubicInterpolate(
  xs: number[],
  ys: number[],
  queryXs: number[]
): number[] {
  const n = xs.length;
  if (n === 0) return [];
  if (n === 1) return queryXs.map(() => ys[0]);
  if (n === 2) {
    const slope = (ys[1] - ys[0]) / Math.max(1e-9, xs[1] - xs[0]);
    return queryXs.map((q) => ys[0] + slope * (q - xs[0]));
  }

  const h = new Array<number>(n - 1);
  const d = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = Math.max(1e-6, xs[i + 1] - xs[i]);
    d[i] = (ys[i + 1] - ys[i]) / h[i];
  }

  const m = new Array<number>(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }

  // Clamp endpoint tangents for monotonicity
  if (m[0] * d[0] <= 0) m[0] = 0;
  else if (Math.abs(m[0]) > 3 * Math.abs(d[0])) m[0] = 3 * d[0];

  if (m[n - 1] * d[n - 2] <= 0) m[n - 1] = 0;
  else if (Math.abs(m[n - 1]) > 3 * Math.abs(d[n - 2])) m[n - 1] = 3 * d[n - 2];

  const out = new Array<number>(queryXs.length);
  let seg = 0;

  for (let qIdx = 0; qIdx < queryXs.length; qIdx++) {
    const q = queryXs[qIdx];
    while (seg < n - 2 && q > xs[seg + 1]) {
      seg++;
    }
    const x0 = xs[seg];
    const hi = h[seg];
    const t = Math.min(1, Math.max(0, (q - x0) / hi));
    const t2 = t * t;
    const t3 = t2 * t;

    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;

    out[qIdx] =
      h00 * ys[seg] +
      h10 * hi * m[seg] +
      h01 * ys[seg + 1] +
      h11 * hi * m[seg + 1];
  }

  return out;
}

/**
 * Analyzes actual nonuniform frame intervals (from performance.now()) and
 * resamples R, G, B series onto a strictly uniform time grid using
 * monotone cubic Hermite interpolation.
 *
 * Never assumes a constant 30 FPS camera stream.
 */
export function resampleNonUniformSamples(
  rawSamples: RawSample[],
  targetSampleRateHz = 60
): ResampledChannels {
  // Enforce strictly increasing timestamps (guard against duplicate callbacks)
  const clean: RawSample[] = [];
  for (let i = 0; i < rawSamples.length; i++) {
    const s = rawSamples[i];
    if (clean.length === 0 || s.timestampMs > clean[clean.length - 1].timestampMs + 0.5) {
      clean.push(s);
    }
  }

  if (clean.length < 4) {
    const emptyDiag: SamplingDiagnostics = {
      originalCount: clean.length,
      durationSec: 0,
      meanDtMs: 0,
      medianDtMs: 0,
      minDtMs: 0,
      maxDtMs: 0,
      measuredFps: 0,
      medianFps: 0,
      jitterMs: 0,
      droppedFrameCount: 0,
      droppedFrameRatio: 0,
      intervalsMs: [],
    };
    return {
      timestampsMs: [],
      timesSec: [],
      r: [],
      g: [],
      b: [],
      sampleRateHz: targetSampleRateHz,
      diagnostics: emptyDiag,
    };
  }

  const t0 = clean[0].timestampMs;
  const relTimesMs = clean.map((s) => s.timestampMs - t0);
  const intervalsMs: number[] = [];
  for (let i = 1; i < relTimesMs.length; i++) {
    intervalsMs.push(relTimesMs[i] - relTimesMs[i - 1]);
  }

  const totalDurationMs = relTimesMs[relTimesMs.length - 1];
  const durationSec = totalDurationMs / 1000;
  const meanDtMs = totalDurationMs / intervalsMs.length;
  const medianDtMs = median(intervalsMs);
  const minDtMs = Math.min(...intervalsMs);
  const maxDtMs = Math.max(...intervalsMs);
  const jitterMs = stdDev(intervalsMs, meanDtMs);
  const measuredFps = meanDtMs > 0 ? 1000 / meanDtMs : 0;
  const medianFps = medianDtMs > 0 ? 1000 / medianDtMs : 0;

  // Frame intervals exceeding 1.75x median interval indicate dropped frames
  const dropThresholdMs = medianDtMs * 1.75;
  let droppedFrameCount = 0;
  for (let i = 0; i < intervalsMs.length; i++) {
    if (intervalsMs[i] > dropThresholdMs) {
      droppedFrameCount += Math.max(1, Math.round(intervalsMs[i] / medianDtMs) - 1);
    }
  }
  const droppedFrameRatio = droppedFrameCount / Math.max(1, clean.length + droppedFrameCount);

  // Build uniform target time grid
  const stepMs = 1000 / targetSampleRateHz;
  const uniformCount = Math.max(4, Math.floor(totalDurationMs / stepMs) + 1);
  const uniformRelMs = new Array<number>(uniformCount);
  const uniformTimesSec = new Array<number>(uniformCount);
  const uniformAbsMs = new Array<number>(uniformCount);

  for (let i = 0; i < uniformCount; i++) {
    const rel = i * stepMs;
    uniformRelMs[i] = rel;
    uniformTimesSec[i] = rel / 1000;
    uniformAbsMs[i] = t0 + rel;
  }

  const rawR = clean.map((s) => s.r);
  const rawG = clean.map((s) => s.g);
  const rawB = clean.map((s) => s.b);

  const resampledR = monotoneCubicInterpolate(relTimesMs, rawR, uniformRelMs);
  const resampledG = monotoneCubicInterpolate(relTimesMs, rawG, uniformRelMs);
  const resampledB = monotoneCubicInterpolate(relTimesMs, rawB, uniformRelMs);

  return {
    timestampsMs: uniformAbsMs,
    timesSec: uniformTimesSec,
    r: resampledR,
    g: resampledG,
    b: resampledB,
    sampleRateHz: targetSampleRateHz,
    diagnostics: {
      originalCount: clean.length,
      durationSec,
      meanDtMs,
      medianDtMs,
      minDtMs,
      maxDtMs,
      measuredFps,
      medianFps,
      jitterMs,
      droppedFrameCount,
      droppedFrameRatio,
      intervalsMs,
    },
  };
}
