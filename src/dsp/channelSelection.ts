import { applyBandpassFilter } from './bandpassFilter';
import { detrendSignal } from './detrending';
import { runFFTAnalysis } from './fftAnalysis';
import {
  BandpassConfig,
  ChannelMetric,
  ChannelName,
  ChannelSelectionResult,
  ResampledChannels,
} from './types';

function evaluateChannel(
  channel: ChannelName,
  values: number[],
  sampleRateHz: number,
  bandpass: BandpassConfig
): ChannelMetric {
  const n = values.length;
  if (n < 16) {
    return {
      channel,
      dcMean: 0,
      acRms: 0,
      acDcRatioPercent: 0,
      cardiacSnrDb: -20,
      saturationPenalty: 1,
      compositeScore: -100,
    };
  }

  let sum = 0;
  let clipped = 0;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    sum += v;
    if (v >= 252 || v <= 3) clipped++;
  }
  const dcMean = sum / n;
  const clippedFrac = clipped / n;

  const { detrended } = detrendSignal(values, sampleRateHz);
  const filtered = applyBandpassFilter(detrended, sampleRateHz, bandpass);

  let sq = 0;
  for (let i = 0; i < filtered.length; i++) {
    sq += filtered[i] * filtered[i];
  }
  const acRms = Math.sqrt(sq / filtered.length);
  const acDcRatioPercent = dcMean > 1 ? (acRms / dcMean) * 100 : 0;

  const fft = runFFTAnalysis(filtered, sampleRateHz, bandpass);

  // Penalize severely dark, clipped, or flat channels
  let saturationPenalty = clippedFrac * 12;
  if (dcMean < 8) saturationPenalty += 10;
  if (dcMean > 250) saturationPenalty += 8;
  if (acRms < 0.015) saturationPenalty += 12;

  // Reward strong cardiac-band spectral SNR and reasonable pulsatile modulation
  const perfusionBonus = Math.min(3.5, Math.log10(1 + acDcRatioPercent * 10) * 2.2);
  const contrastBonus = Math.min(4.0, Math.log10(1 + fft.peakContrastRatio) * 2.0);
  const compositeScore = fft.bandSnrDb + perfusionBonus + contrastBonus - saturationPenalty;

  return {
    channel,
    dcMean,
    acRms,
    acDcRatioPercent,
    cardiacSnrDb: fft.bandSnrDb,
    saturationPenalty,
    compositeScore,
  };
}

/**
 * Evaluates R, G, and B channels objectively using cardiac-band SNR,
 * AC/DC perfusion ratio, and saturation/clipping penalties.
 */
export function selectBestChannel(
  resampled: ResampledChannels,
  bandpass: BandpassConfig,
  override: ChannelName | 'auto' = 'auto'
): ChannelSelectionResult {
  const metrics: ChannelMetric[] = [
    evaluateChannel('r', resampled.r, resampled.sampleRateHz, bandpass),
    evaluateChannel('g', resampled.g, resampled.sampleRateHz, bandpass),
    evaluateChannel('b', resampled.b, resampled.sampleRateHz, bandpass),
  ];

  const ranked = [...metrics].sort((a, b) => b.compositeScore - a.compositeScore);
  const best = ranked[0];
  const autoSelectedChannel = best.channel;
  const overrideApplied = override !== 'auto';
  const selectedChannel = overrideApplied ? override : autoSelectedChannel;

  const chosenMetric = metrics.find((m) => m.channel === selectedChannel) ?? best;
  const channelLabel =
    selectedChannel === 'r' ? 'Red' : selectedChannel === 'g' ? 'Green' : 'Blue';

  const reason = overrideApplied
    ? `Manual override active (${channelLabel} channel; cardiac SNR ${chosenMetric.cardiacSnrDb.toFixed(1)} dB, AC/DC ${chosenMetric.acDcRatioPercent.toFixed(2)}%).`
    : `Auto-selected ${channelLabel} channel based on highest composite cardiac-band SNR (${best.cardiacSnrDb.toFixed(1)} dB) and non-saturated perfusion modulation (${best.acDcRatioPercent.toFixed(2)}% AC/DC).`;

  return {
    selectedChannel,
    autoSelectedChannel,
    overrideApplied,
    metrics,
    reason,
  };
}
