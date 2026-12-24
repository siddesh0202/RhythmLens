export type ChannelName = 'r' | 'g' | 'b';

export type SignalSourceType = 'camera' | 'synthetic';

export type QualityGrade = 'Good' | 'Moderate' | 'Poor';

export interface RawSample {
  /** Monotonic timestamp in milliseconds from performance.now() */
  timestampMs: number;
  /** Mean red channel intensity in central ROI [0, 255] */
  r: number;
  /** Mean green channel intensity in central ROI [0, 255] */
  g: number;
  /** Mean blue channel intensity in central ROI [0, 255] */
  b: number;
  /** Relative luminance estimate in central ROI [0, 255] */
  luma: number;
  /** Fraction of ROI pixels saturated near 0 or 255 [0, 1] */
  saturationRatio: number;
}

export interface RoiExtractionResult {
  r: number;
  g: number;
  b: number;
  luma: number;
  saturationRatio: number;
  redDominanceRatio: number;
  pixelCount: number;
  roiBox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  lightingState: 'ok' | 'too-dark' | 'overexposed' | 'no-finger';
}

export interface BandpassConfig {
  /** Lower cutoff frequency in Hz (default 0.70 Hz = 42 BPM) */
  lowHz: number;
  /** Upper cutoff frequency in Hz (default 3.20 Hz = 192 BPM) */
  highHz: number;
}

export interface SamplingDiagnostics {
  originalCount: number;
  durationSec: number;
  meanDtMs: number;
  medianDtMs: number;
  minDtMs: number;
  maxDtMs: number;
  measuredFps: number;
  medianFps: number;
  jitterMs: number;
  droppedFrameCount: number;
  droppedFrameRatio: number;
  intervalsMs: number[];
}

export interface ResampledChannels {
  timestampsMs: number[];
  timesSec: number[];
  r: number[];
  g: number[];
  b: number[];
  sampleRateHz: number;
  diagnostics: SamplingDiagnostics;
}

export interface ChannelMetric {
  channel: ChannelName;
  dcMean: number;
  acRms: number;
  acDcRatioPercent: number;
  cardiacSnrDb: number;
  saturationPenalty: number;
  compositeScore: number;
}

export interface ChannelSelectionResult {
  selectedChannel: ChannelName;
  autoSelectedChannel: ChannelName;
  overrideApplied: boolean;
  metrics: ChannelMetric[];
  reason: string;
}

export interface DetrendResult {
  baseline: number[];
  detrended: number[];
  linearSlopePerSec: number;
  windowSamples: number;
}

export interface NormalizationResult {
  normalized: number[];
  mean: number;
  stdDev: number;
  clippedCount: number;
}

export interface FFTResult {
  frequenciesHz: number[];
  bpmAxis: number[];
  magnitudes: number[];
  normalizedPower: number[];
  dominantFreqHz: number;
  dominantPeriodSamples: number;
  dominantBpm: number;
  peakContrastRatio: number;
  bandSnrDb: number;
  fftSize: number;
  binResolutionHz: number;
  durationMs: number;
}

export interface HeatmapWindow {
  windowStartSec: number;
  windowEndSec: number;
  centerSec: number;
  dominantBpm: number;
  peakRatio: number;
  /** Normalized energy values aligned with RamanujanResult.periods */
  profile: number[];
}

export interface RamanujanResult {
  periods: number[];
  bpmAxis: number[];
  rawBranchEnergy: number[];
  fundamentalEnergy: number[];
  normalizedEnergy: number[];
  dominantPeriodSamples: number;
  dominantFreqHz: number;
  dominantBpm: number;
  peakContrastRatio: number;
  subspaceSnrDb: number;
  pMin: number;
  pMax: number;
  heatmapWindows: HeatmapWindow[];
  durationMs: number;
}

export interface QualityTimelineSegment {
  startSec: number;
  endSec: number;
  grade: QualityGrade;
  score: number;
  localBpm: number | null;
  peakContrast: number;
  motionFlag: boolean;
}

export interface SignalQualityReport {
  grade: QualityGrade;
  reliable: boolean;
  overallScore: number;
  snrDb: number;
  measuredFps: number;
  fpsAdequate: boolean;
  jitterMs: number;
  motionArtifactRatio: number;
  methodAgreementBpmDiff: number;
  /** Experimental signal stability metric (0-100), explicitly not a medical score */
  periodicityStabilityScore: number;
  estimatedUncertaintyBpm: number;
  reasons: string[];
  timeline: QualityTimelineSegment[];
}

export interface PipelineOptions {
  bandpass: BandpassConfig;
  channelOverride?: ChannelName | 'auto';
  /** Uniform analysis resampling rate in Hz (default 60 Hz for fine integer-period Ramanujan resolution) */
  analysisSampleRateHz?: number;
}

export interface RecordingDataset {
  id: string;
  label: string;
  source: SignalSourceType;
  recordedAtIso: string;
  targetDurationSec: number;
  groundTruthBpm?: number;
  groundTruthNotes?: string;
  presetKey?: SyntheticPresetKey;
  rawSamples: RawSample[];
  cameraMeta?: {
    deviceLabel: string;
    torchUsed: boolean;
    resolution: string;
  };
}

export interface PipelineOutput {
  dataset: RecordingDataset;
  options: Required<PipelineOptions>;
  resampled: ResampledChannels;
  channelSelection: ChannelSelectionResult;
  rawSelectedChannel: number[];
  detrend: DetrendResult;
  filtered: number[];
  normalization: NormalizationResult;
  fft: FFTResult;
  ramanujan: RamanujanResult;
  quality: SignalQualityReport;
  consensusBpm: number | null;
  totalPipelineMs: number;
}

export type SyntheticPresetKey =
  | 'clean'
  | 'additive-noise'
  | 'motion-artefact'
  | 'changing-period'
  | 'irregular';

export interface SyntheticPresetInfo {
  key: SyntheticPresetKey;
  name: string;
  shortLabel: string;
  description: string;
  groundTruthBpm: number;
  groundTruthNotes: string;
  durationSec: number;
}

export interface BenchmarkTrialRow {
  presetKey: SyntheticPresetKey;
  name: string;
  groundTruthBpm: number;
  ramanujanBpm: number;
  fftBpm: number;
  ramanujanAbsErrorBpm: number;
  fftAbsErrorBpm: number;
  ramanujanDurationMs: number;
  fftDurationMs: number;
  ramanujanScore: number;
  fftScore: number;
  qualityGrade: QualityGrade;
  reliable: boolean;
}

export interface SmartwatchComparisonEntry {
  id: string;
  timestampIso: string;
  smartwatchBpm: number;
  rhythmlensBpm: number;
  absoluteDiffBpm: number;
  signedDiffBpm: number;
  scanDurationSec: number;
  signalQuality: QualityGrade;
  deviceNote: string;
}
