import { applyBandpassFilter } from './bandpassFilter';
import { selectBestChannel } from './channelSelection';
import { detrendSignal } from './detrending';
import { runFFTAnalysis } from './fftAnalysis';
import { normalizeSignal } from './normalization';
import { runRamanujanFilterBank } from './ramanujanAnalysis';
import { resampleNonUniformSamples } from './resampling';
import { evaluateSignalQuality } from './signalQuality';
import { generateSyntheticDataset, SYNTHETIC_PRESETS } from './syntheticPresets';
import {
  BenchmarkTrialRow,
  PipelineOptions,
  PipelineOutput,
  RecordingDataset,
} from './types';

export const DEFAULT_PIPELINE_OPTIONS: Required<PipelineOptions> = {
  bandpass: {
    lowHz: 0.7,
    highHz: 3.2,
  },
  channelOverride: 'auto',
  analysisSampleRateHz: 60,
};

/**
 * Executes the complete RhythmLens pure-TypeScript signal-processing pipeline:
 *  1. Nonuniform timestamp diagnostics & monotone cubic Hermite resampling
 *  2. Objective RGB channel selection (or user override)
 *  3. Linear + zero-phase moving-average baseline detrending
 *  4. Configurable zero-phase Butterworth bandpass filtering
 *  5. Z-score normalization
 *  6. Conventional FFT periodicity analysis (on exact same normalized signal)
 *  7. Ramanujan Filter Bank periodicity analysis (on exact same normalized signal)
 *  8. Signal quality, stability score, timeline, and unreliable-recording gating
 */
export function runSignalPipeline(
  dataset: RecordingDataset,
  partialOptions?: Partial<PipelineOptions>
): PipelineOutput {
  const tStart = performance.now();

  const options: Required<PipelineOptions> = {
    bandpass: {
      lowHz: partialOptions?.bandpass?.lowHz ?? DEFAULT_PIPELINE_OPTIONS.bandpass.lowHz,
      highHz: partialOptions?.bandpass?.highHz ?? DEFAULT_PIPELINE_OPTIONS.bandpass.highHz,
    },
    channelOverride:
      partialOptions?.channelOverride ?? DEFAULT_PIPELINE_OPTIONS.channelOverride,
    analysisSampleRateHz:
      partialOptions?.analysisSampleRateHz ??
      DEFAULT_PIPELINE_OPTIONS.analysisSampleRateHz,
  };

  // Stage 1: Resample nonuniform performance.now() samples to uniform analysis grid
  const resampled = resampleNonUniformSamples(
    dataset.rawSamples,
    options.analysisSampleRateHz
  );

  // Stage 2: Objective channel quality selection
  const channelSelection = selectBestChannel(
    resampled,
    options.bandpass,
    options.channelOverride
  );
  const rawSelectedChannel = resampled[channelSelection.selectedChannel];

  // Stage 3: Detrending and baseline removal
  const detrend = detrendSignal(rawSelectedChannel, resampled.sampleRateHz);

  // Stage 4: Configurable zero-phase Butterworth bandpass filter
  const filtered = applyBandpassFilter(
    detrend.detrended,
    resampled.sampleRateHz,
    options.bandpass
  );

  // Stage 5: Z-score normalization
  const normalization = normalizeSignal(filtered);

  // Stage 6 & 7: Feed EXACTLY the same normalized signal into both algorithms
  const fft = runFFTAnalysis(
    normalization.normalized,
    resampled.sampleRateHz,
    options.bandpass
  );
  const ramanujan = runRamanujanFilterBank(
    normalization.normalized,
    resampled.sampleRateHz,
    options.bandpass
  );

  // Stage 8: Confidence, quality grading, and rejection gating
  const quality = evaluateSignalQuality(
    normalization.normalized,
    resampled,
    fft,
    ramanujan
  );

  // Consensus BPM is only exposed when the recording passes reliability gating
  let consensusBpm: number | null = null;
  if (quality.reliable && fft.dominantBpm > 0 && ramanujan.dominantBpm > 0) {
    consensusBpm = Number(((fft.dominantBpm + ramanujan.dominantBpm) / 2).toFixed(1));
  }

  return {
    dataset,
    options,
    resampled,
    channelSelection,
    rawSelectedChannel,
    detrend,
    filtered,
    normalization,
    fft,
    ramanujan,
    quality,
    consensusBpm,
    totalPipelineMs: performance.now() - tStart,
  };
}

/**
 * Runs all five synthetic ground-truth presets through the identical
 * pipeline and returns live measured error and timing rows.
 */
export function runSyntheticBenchmarkSuite(
  options?: Partial<PipelineOptions>
): BenchmarkTrialRow[] {
  return SYNTHETIC_PRESETS.map((preset) => {
    const dataset = generateSyntheticDataset(preset.key);
    const out = runSignalPipeline(dataset, options);
    const gt = preset.groundTruthBpm;

    return {
      presetKey: preset.key,
      name: preset.name,
      groundTruthBpm: gt,
      ramanujanBpm: Number(out.ramanujan.dominantBpm.toFixed(2)),
      fftBpm: Number(out.fft.dominantBpm.toFixed(2)),
      ramanujanAbsErrorBpm: Number(Math.abs(out.ramanujan.dominantBpm - gt).toFixed(2)),
      fftAbsErrorBpm: Number(Math.abs(out.fft.dominantBpm - gt).toFixed(2)),
      ramanujanDurationMs: Number(out.ramanujan.durationMs.toFixed(2)),
      fftDurationMs: Number(out.fft.durationMs.toFixed(2)),
      ramanujanScore: Number(out.ramanujan.peakContrastRatio.toFixed(2)),
      fftScore: Number(out.fft.peakContrastRatio.toFixed(2)),
      qualityGrade: out.quality.grade,
      reliable: out.quality.reliable,
    };
  });
}
