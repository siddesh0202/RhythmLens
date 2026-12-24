import {
  FFTResult,
  QualityGrade,
  QualityTimelineSegment,
  RamanujanResult,
  ResampledChannels,
  SignalQualityReport,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function median(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Evaluates signal quality, recording reliability, motion artefact ratio,
 * method agreement, time-based quality timeline, and the experimental
 * Periodicity Stability Score (explicitly NOT a medical score).
 *
 * Explicitly rejects unreliable recordings (reliable = false) rather than
 * outputting misleading pulse rate numbers.
 */
export function evaluateSignalQuality(
  normalizedSignal: number[],
  resampled: ResampledChannels,
  fft: FFTResult,
  ramanujan: RamanujanResult
): SignalQualityReport {
  const { diagnostics, sampleRateHz } = resampled;
  const n = normalizedSignal.length;
  const reasons: string[] = [];

  const measuredFps = diagnostics.measuredFps;
  const fpsAdequate = measuredFps >= 15;
  const jitterMs = diagnostics.jitterMs;

  if (diagnostics.durationSec < 8) {
    reasons.push(
      `Recording duration (${diagnostics.durationSec.toFixed(1)} s) is shorter than the 8 s minimum required for stable cardiac periodicity.`
    );
  }
  if (measuredFps < 12) {
    reasons.push(
      `Measured frame rate (${measuredFps.toFixed(1)} FPS) is too low for reliable pulse waveform reconstruction (minimum 12 FPS, recommended >= 20 FPS).`
    );
  } else if (measuredFps < 15) {
    reasons.push(
      `Measured frame rate (${measuredFps.toFixed(1)} FPS) is marginal; higher frame rates improve harmonic fidelity.`
    );
  }

  if (diagnostics.droppedFrameRatio > 0.18) {
    reasons.push(
      `High dropped-frame ratio (${(diagnostics.droppedFrameRatio * 100).toFixed(1)}%) degraded uniform resampling accuracy.`
    );
  }

  // Motion artefact detection via sliding 1.5-second window RMS excursions
  const winSamples = Math.max(12, Math.round(sampleRateHz * 1.5));
  const stepSamples = Math.max(6, Math.round(sampleRateHz * 0.75));
  const windowRms: number[] = [];
  const windowStarts: number[] = [];

  for (let start = 0; start + winSamples <= n; start += stepSamples) {
    let sq = 0;
    for (let i = start; i < start + winSamples; i++) {
      const v = normalizedSignal[i];
      sq += v * v;
    }
    windowRms.push(Math.sqrt(sq / winSamples));
    windowStarts.push(start);
  }

  const medRms = median(windowRms);
  let motionCount = 0;
  for (let i = 0; i < windowRms.length; i++) {
    if (medRms > 1e-6 && (windowRms[i] > medRms * 2.15 || windowRms[i] < medRms * 0.25)) {
      motionCount++;
    }
  }
  const motionArtifactRatio = windowRms.length > 0 ? motionCount / windowRms.length : 1;

  if (motionArtifactRatio > 0.35) {
    reasons.push(
      `Excessive amplitude excursions detected in ${(motionArtifactRatio * 100).toFixed(0)}% of windows, consistent with fingertip movement or pressure changes.`
    );
  } else if (motionArtifactRatio > 0.15) {
    reasons.push(
      `Moderate transient disturbances observed in ${(motionArtifactRatio * 100).toFixed(0)}% of windows.`
    );
  }

  // Method agreement between FFT and Ramanujan Filter Bank
  const methodAgreementBpmDiff =
    fft.dominantBpm > 0 && ramanujan.dominantBpm > 0
      ? Math.abs(fft.dominantBpm - ramanujan.dominantBpm)
      : 999;

  if (methodAgreementBpmDiff > 10) {
    reasons.push(
      `Large disagreement between Ramanujan Filter Bank (${ramanujan.dominantBpm.toFixed(1)} BPM) and FFT (${fft.dominantBpm.toFixed(1)} BPM) indicates weak or multi-modal periodicity.`
    );
  } else if (methodAgreementBpmDiff > 4) {
    reasons.push(
      `Noticeable spread (${methodAgreementBpmDiff.toFixed(1)} BPM) between Ramanujan and FFT estimates, suggesting non-stationary rate or noise.`
    );
  }

  // Combine cardiac band SNR from FFT and Ramanujan subspace contrast
  const snrDb = fft.bandSnrDb;
  if (snrDb < -1.0) {
    reasons.push(
      `Cardiac-band spectral SNR (${snrDb.toFixed(1)} dB) is below the minimum detectability threshold.`
    );
  } else if (snrDb < 2.5) {
    reasons.push(
      `Elevated in-band noise floor (SNR ${snrDb.toFixed(1)} dB); keep fingertip steady with consistent illumination.`
    );
  }

  // Build time-based signal quality timeline from Ramanujan heatmap windows + motion flags
  const timeline: QualityTimelineSegment[] = ramanujan.heatmapWindows.map((hw) => {
    // Check if any motion window overlaps [hw.windowStartSec, hw.windowEndSec]
    let motionFlag = false;
    for (let i = 0; i < windowStarts.length; i++) {
      const wsSec = windowStarts[i] / sampleRateHz;
      const weSec = (windowStarts[i] + winSamples) / sampleRateHz;
      if (weSec >= hw.windowStartSec && wsSec <= hw.windowEndSec) {
        if (medRms > 1e-6 && windowRms[i] > medRms * 2.15) {
          motionFlag = true;
          break;
        }
      }
    }

    // Score each window from local Ramanujan peak contrast and motion status
    const contrastNorm = clamp((hw.peakRatio - 1.5) / 8.5, 0, 1);
    const motionPenalty = motionFlag ? 0.35 : 0;
    const rawSegScore = clamp((contrastNorm - motionPenalty) * 100, 0, 100);

    let segGrade: QualityGrade = 'Poor';
    if (rawSegScore >= 60 && !motionFlag) segGrade = 'Good';
    else if (rawSegScore >= 32) segGrade = 'Moderate';

    return {
      startSec: hw.windowStartSec,
      endSec: hw.windowEndSec,
      grade: segGrade,
      score: Math.round(rawSegScore),
      localBpm: hw.peakRatio >= 1.8 && hw.dominantBpm > 0 ? hw.dominantBpm : null,
      peakContrast: hw.peakRatio,
      motionFlag,
    };
  });

  // Experimental Periodicity Stability Score (0-100)
  // Measures temporal consistency of dominant period across heatmap sub-windows,
  // Ramanujan peak contrast, and FFT/Ramanujan consensus.
  const validWindowBpms = timeline
    .map((seg) => seg.localBpm)
    .filter((v): v is number => v !== null && v > 0);

  let bpmTemporalStd = 25;
  if (validWindowBpms.length >= 2) {
    const meanBpm = validWindowBpms.reduce((a, b) => a + b, 0) / validWindowBpms.length;
    const variance =
      validWindowBpms.reduce((acc, v) => acc + (v - meanBpm) * (v - meanBpm), 0) /
      validWindowBpms.length;
    bpmTemporalStd = Math.sqrt(variance);
  } else if (validWindowBpms.length === 1) {
    bpmTemporalStd = 6;
  }

  const temporalConsistencyComponent = clamp(1 - bpmTemporalStd / 14, 0, 1);
  const contrastComponent = clamp((ramanujan.peakContrastRatio - 1.4) / 10, 0, 1);
  const agreementComponent = clamp(1 - methodAgreementBpmDiff / 12, 0, 1);

  const periodicityStabilityScore = Math.round(
    clamp(
      (0.45 * temporalConsistencyComponent +
        0.35 * contrastComponent +
        0.2 * agreementComponent) *
        100,
      0,
      100
    )
  );

  // Overall composite quality score (0-100)
  const snrComponent = clamp((snrDb + 3) / 11, 0, 1);
  const fpsComponent = clamp((measuredFps - 10) / 15, 0, 1);
  const motionComponent = clamp(1 - motionArtifactRatio * 1.8, 0, 1);
  const durationComponent = clamp(diagnostics.durationSec / 15, 0, 1);
  const rfContrastComponent = clamp((ramanujan.peakContrastRatio - 1.2) / 9, 0, 1);

  const overallScore = Math.round(
    clamp(
      (0.32 * snrComponent +
        0.22 * rfContrastComponent +
        0.18 * agreementComponent +
        0.14 * motionComponent +
        0.09 * fpsComponent +
        0.05 * durationComponent) *
        100,
      0,
      100
    )
  );

  // Hard rejection criteria to prevent misleading estimates
  const hardReject =
    diagnostics.durationSec < 8 ||
    measuredFps < 12 ||
    n < 64 ||
    (snrDb < -1.5 && ramanujan.peakContrastRatio < 2.2) ||
    (methodAgreementBpmDiff > 14 && ramanujan.peakContrastRatio < 3.5) ||
    motionArtifactRatio > 0.55 ||
    overallScore < 34;

  let grade: QualityGrade = 'Poor';
  if (!hardReject && overallScore >= 68 && snrDb >= 2.0 && methodAgreementBpmDiff <= 4.5) {
    grade = 'Good';
  } else if (!hardReject && overallScore >= 40) {
    grade = 'Moderate';
  } else {
    grade = 'Poor';
  }

  const reliable = grade !== 'Poor' && !hardReject;

  // Estimate uncertainty (+/- BPM) from method spread, temporal drift, and spectral resolution
  const resolutionFloor = Math.max(0.5, (60 / Math.max(8, diagnostics.durationSec)) * 0.35);
  const estimatedUncertaintyBpm = Number(
    Math.min(
      18,
      Math.max(
        resolutionFloor,
        0.5 * methodAgreementBpmDiff + 0.28 * Math.min(18, bpmTemporalStd)
      )
    ).toFixed(1)
  );

  if (reasons.length === 0) {
    reasons.push(
      `Consistent periodicity detected across both methods (SNR ${snrDb.toFixed(1)} dB, ${measuredFps.toFixed(1)} FPS, agreement within ${methodAgreementBpmDiff.toFixed(1)} BPM).`
    );
  }

  return {
    grade,
    reliable,
    overallScore,
    snrDb,
    measuredFps,
    fpsAdequate,
    jitterMs,
    motionArtifactRatio,
    methodAgreementBpmDiff,
    periodicityStabilityScore,
    estimatedUncertaintyBpm,
    reasons,
    timeline,
  };
}
