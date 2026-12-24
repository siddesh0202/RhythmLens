import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Play } from 'lucide-react';
import {
  BenchmarkTrialRow,
  PipelineOutput,
  SYNTHETIC_PRESETS,
  SyntheticPresetKey,
} from '../dsp';

interface BenchmarkViewProps {
  activeOutput: PipelineOutput | null;
  hasRealCameraScan: boolean;
  benchmarkRows: BenchmarkTrialRow[];
  onSelectCameraSource: () => void;
  onSelectSyntheticSource: (key: SyntheticPresetKey) => void;
  onRunAllSyntheticBenchmarks: () => void;
}

export const BenchmarkView: React.FC<BenchmarkViewProps> = ({
  activeOutput,
  hasRealCameraScan,
  benchmarkRows,
  onSelectCameraSource,
  onSelectSyntheticSource,
  onRunAllSyntheticBenchmarks,
}) => {
  // Prepare side-by-side FFT and Ramanujan profile plots sorted in ascending BPM
  const chartData = useMemo(() => {
    if (!activeOutput) return { fftSeries: [], ramanujanSeries: [] };

    const fftSeries = activeOutput.fft.bpmAxis.map((bpm, i) => ({
      bpm: Number(bpm.toFixed(1)),
      power: Number(activeOutput.fft.normalizedPower[i].toFixed(4)),
    }));

    // Ramanujan periods run from pMin (high BPM) to pMax (low BPM), reverse for ascending BPM axis
    const ramanujanSeries = activeOutput.ramanujan.periods
      .map((period, i) => ({
        period,
        bpm: Number(activeOutput.ramanujan.bpmAxis[i].toFixed(1)),
        energy: Number(activeOutput.ramanujan.normalizedEnergy[i].toFixed(4)),
      }))
      .sort((a, b) => a.bpm - b.bpm);

    return { fftSeries, ramanujanSeries };
  }, [activeOutput]);

  const groundTruthBpm =
    activeOutput?.dataset.source === 'synthetic'
      ? activeOutput.dataset.groundTruthBpm
      : undefined;

  // Empirical summary across benchmark rows (purely computed from live runs, no unverified claims)
  const suiteSummary = useMemo(() => {
    if (benchmarkRows.length === 0) return null;
    const meanRfErr =
      benchmarkRows.reduce((s, r) => s + r.ramanujanAbsErrorBpm, 0) / benchmarkRows.length;
    const meanFftErr =
      benchmarkRows.reduce((s, r) => s + r.fftAbsErrorBpm, 0) / benchmarkRows.length;
    const meanRfMs =
      benchmarkRows.reduce((s, r) => s + r.ramanujanDurationMs, 0) / benchmarkRows.length;
    const meanFftMs =
      benchmarkRows.reduce((s, r) => s + r.fftDurationMs, 0) / benchmarkRows.length;
    return { meanRfErr, meanFftErr, meanRfMs, meanFftMs };
  }, [benchmarkRows]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Ramanujan Filter Bank vs FFT Benchmark
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Both algorithms receive the exact same uniformly resampled, detrended, bandpass-filtered, normalized signal array.
          </p>
        </div>

        <button
          type="button"
          onClick={onRunAllSyntheticBenchmarks}
          className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold rounded-md transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Run All 5 Synthetic Presets</span>
        </button>
      </div>

      {/* Dataset Selector: Clearly Distinguishes Real Camera vs Synthetic Validation */}
      <section className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-3 space-y-1.5">
            <div className="text-xs font-medium text-cyan-300">Real Camera Recording</div>
            <button
              type="button"
              disabled={!hasRealCameraScan}
              onClick={onSelectCameraSource}
              className={`w-full py-2 px-3 text-xs font-medium rounded border text-left transition-colors ${
                !hasRealCameraScan
                  ? 'border-slate-800 bg-[#060911] text-slate-600 cursor-not-allowed'
                  : activeOutput?.dataset.source === 'camera'
                  ? 'border-cyan-400 bg-cyan-500/15 text-cyan-100'
                  : 'border-slate-700 bg-[#060911] text-slate-200 hover:border-slate-500'
              }`}
            >
              {hasRealCameraScan
                ? 'Analyze Latest Camera PPG'
                : 'No Camera Recording Yet'}
            </button>
          </div>

          <div className="md:col-span-9 space-y-1.5">
            <div className="text-xs font-medium text-violet-300">
              Synthetic Validation Presets (Known Ground Truth)
            </div>
            <div className="flex flex-wrap gap-2">
              {SYNTHETIC_PRESETS.map((preset) => {
                const selected =
                  activeOutput?.dataset.source === 'synthetic' &&
                  activeOutput.dataset.presetKey === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => onSelectSyntheticSource(preset.key)}
                    className={`px-3 py-2 text-xs font-medium rounded border transition-colors ${
                      selected
                        ? 'border-violet-400 bg-violet-500/15 text-violet-100'
                        : 'border-slate-800 bg-[#060911] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {activeOutput && (
          <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={
                  activeOutput.dataset.source === 'camera'
                    ? 'font-semibold text-cyan-300'
                    : 'font-semibold text-amber-300'
                }
              >
                {activeOutput.dataset.source === 'camera'
                  ? 'REAL CAMERA RECORDING'
                  : 'SYNTHETIC TEST PRESET'}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-slate-200">{activeOutput.dataset.label}</span>
              {activeOutput.dataset.groundTruthNotes && (
                <>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-slate-400">
                    {activeOutput.dataset.groundTruthNotes}
                  </span>
                </>
              )}
            </div>
            <div className="font-mono text-slate-400 tabular-nums">
              Quality: {activeOutput.quality.grade} ({activeOutput.quality.overallScore}/100)
            </div>
          </div>
        )}
      </section>

      {/* Side-by-Side Comparison Metrics & Dual Spectrum Plots */}
      {activeOutput && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Ramanujan Filter Bank Panel */}
          <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-cyan-300">
                  Ramanujan Filter Bank
                </h2>
                <div className="text-xs text-slate-400 font-mono">
                  Periods q ∈ [{activeOutput.ramanujan.pMin}, {activeOutput.ramanujan.pMax}] at{' '}
                  {activeOutput.resampled.sampleRateHz} Hz
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-2xl font-semibold text-slate-50">
                  {activeOutput.ramanujan.dominantBpm.toFixed(2)}{' '}
                  <span className="text-xs text-slate-400">BPM</span>
                </div>
                {groundTruthBpm !== undefined && (
                  <div className="text-xs text-slate-400">
                    |Error| ={' '}
                    <span className="text-cyan-300">
                      {Math.abs(activeOutput.ramanujan.dominantBpm - groundTruthBpm).toFixed(2)} BPM
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums pt-1">
              <div className="p-2.5 rounded bg-[#060911] border border-slate-800/80">
                <div className="text-slate-400 font-sans">Dominant Period</div>
                <div className="mt-1 text-slate-100 font-medium">
                  {activeOutput.ramanujan.dominantPeriodSamples.toFixed(2)} smp
                </div>
              </div>
              <div className="p-2.5 rounded bg-[#060911] border border-slate-800/80">
                <div className="text-slate-400 font-sans">Periodicity Score</div>
                <div className="mt-1 text-slate-100 font-medium">
                  {activeOutput.ramanujan.peakContrastRatio.toFixed(2)}x
                </div>
              </div>
              <div className="p-2.5 rounded bg-[#060911] border border-slate-800/80">
                <div className="text-slate-400 font-sans">Runtime</div>
                <div className="mt-1 text-slate-100 font-medium">
                  {activeOutput.ramanujan.durationMs.toFixed(2)} ms
                </div>
              </div>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData.ramanujanSeries}
                  margin={{ top: 8, right: 10, left: -18, bottom: 2 }}
                >
                  <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="bpm"
                    type="number"
                    domain={[
                      Math.round(activeOutput.options.bandpass.lowHz * 60),
                      Math.round(activeOutput.options.bandpass.highHz * 60),
                    ]}
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    tickFormatter={(v) => `${v}`}
                  />
                  <YAxis
                    stroke="#64748B"
                    domain={[0, 1.05]}
                    tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#060911',
                      border: '1px solid #1E293B',
                      fontSize: '12px',
                      fontFamily: 'IBM Plex Mono',
                    }}
                    formatter={(val: unknown) => [
                      Number(val ?? 0).toFixed(3),
                      'Norm. RFB Energy',
                    ]}
                    labelFormatter={(bpm) => `${bpm} BPM`}
                  />
                  {groundTruthBpm !== undefined && (
                    <ReferenceLine
                      x={groundTruthBpm}
                      stroke="#F59E0B"
                      strokeDasharray="4 4"
                      label={{
                        value: `GT ${groundTruthBpm}`,
                        position: 'insideTopRight',
                        fill: '#F59E0B',
                        fontSize: 10,
                        fontFamily: 'IBM Plex Mono',
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="energy"
                    stroke="#22D3EE"
                    fill="#22D3EE"
                    fillOpacity={0.14}
                    strokeWidth={1.75}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Conventional FFT Panel */}
          <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-violet-300">
                  Conventional FFT Spectrum
                </h2>
                <div className="text-xs text-slate-400 font-mono">
                  Radix-2 N = {activeOutput.fft.fftSize} · Δf ={' '}
                  {activeOutput.fft.binResolutionHz.toFixed(4)} Hz
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-2xl font-semibold text-slate-50">
                  {activeOutput.fft.dominantBpm.toFixed(2)}{' '}
                  <span className="text-xs text-slate-400">BPM</span>
                </div>
                {groundTruthBpm !== undefined && (
                  <div className="text-xs text-slate-400">
                    |Error| ={' '}
                    <span className="text-violet-300">
                      {Math.abs(activeOutput.fft.dominantBpm - groundTruthBpm).toFixed(2)} BPM
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums pt-1">
              <div className="p-2.5 rounded bg-[#060911] border border-slate-800/80">
                <div className="text-slate-400 font-sans">Dominant Freq</div>
                <div className="mt-1 text-slate-100 font-medium">
                  {activeOutput.fft.dominantFreqHz.toFixed(3)} Hz
                </div>
              </div>
              <div className="p-2.5 rounded bg-[#060911] border border-slate-800/80">
                <div className="text-slate-400 font-sans">Spectral Contrast</div>
                <div className="mt-1 text-slate-100 font-medium">
                  {activeOutput.fft.peakContrastRatio.toFixed(2)}x
                </div>
              </div>
              <div className="p-2.5 rounded bg-[#060911] border border-slate-800/80">
                <div className="text-slate-400 font-sans">Runtime</div>
                <div className="mt-1 text-slate-100 font-medium">
                  {activeOutput.fft.durationMs.toFixed(2)} ms
                </div>
              </div>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData.fftSeries}
                  margin={{ top: 8, right: 10, left: -18, bottom: 2 }}
                >
                  <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="bpm"
                    type="number"
                    domain={[
                      Math.round(activeOutput.options.bandpass.lowHz * 60),
                      Math.round(activeOutput.options.bandpass.highHz * 60),
                    ]}
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    tickFormatter={(v) => `${v}`}
                  />
                  <YAxis
                    stroke="#64748B"
                    domain={[0, 1.05]}
                    tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#060911',
                      border: '1px solid #1E293B',
                      fontSize: '12px',
                      fontFamily: 'IBM Plex Mono',
                    }}
                    formatter={(val: unknown) => [
                      Number(val ?? 0).toFixed(3),
                      'Norm. FFT Power',
                    ]}
                    labelFormatter={(bpm) => `${bpm} BPM`}
                  />
                  {groundTruthBpm !== undefined && (
                    <ReferenceLine
                      x={groundTruthBpm}
                      stroke="#F59E0B"
                      strokeDasharray="4 4"
                      label={{
                        value: `GT ${groundTruthBpm}`,
                        position: 'insideTopRight',
                        fill: '#F59E0B',
                        fontSize: 10,
                        fontFamily: 'IBM Plex Mono',
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="power"
                    stroke="#A78BFA"
                    fill="#A78BFA"
                    fillOpacity={0.14}
                    strokeWidth={1.75}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}

      {/* Synthetic Ground-Truth Experiment Table */}
      <section className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Synthetic Ground-Truth Experiment Table
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Measured live in your browser on identical preprocessed synthetic test signals (never real camera data).
            </p>
          </div>
          {suiteSummary && (
            <div className="text-xs font-mono tabular-nums text-slate-300 flex flex-wrap gap-3">
              <span>
                RFB Mean |Err|: <strong className="text-cyan-300">{suiteSummary.meanRfErr.toFixed(2)} BPM</strong> (
                {suiteSummary.meanRfMs.toFixed(1)} ms)
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span>
                FFT Mean |Err|: <strong className="text-violet-300">{suiteSummary.meanFftErr.toFixed(2)} BPM</strong> (
                {suiteSummary.meanFftMs.toFixed(1)} ms)
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono">
                <th className="py-2.5 pr-3 font-medium">Synthetic Preset</th>
                <th className="py-2.5 px-2 font-medium text-right">Ground Truth</th>
                <th className="py-2.5 px-2 font-medium text-right">Ramanujan</th>
                <th className="py-2.5 px-2 font-medium text-right">RFB |Err|</th>
                <th className="py-2.5 px-2 font-medium text-right">FFT</th>
                <th className="py-2.5 px-2 font-medium text-right">FFT |Err|</th>
                <th className="py-2.5 px-2 font-medium text-right">RFB / FFT Time</th>
                <th className="py-2.5 pl-2 font-medium text-right">Quality</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums divide-y divide-slate-800/70">
              {benchmarkRows.map((row) => {
                const gradeTone =
                  row.qualityGrade === 'Good'
                    ? 'text-emerald-400'
                    : row.qualityGrade === 'Moderate'
                    ? 'text-amber-400'
                    : 'text-rose-400';
                return (
                  <tr
                    key={row.presetKey}
                    onClick={() => onSelectSyntheticSource(row.presetKey)}
                    className="hover:bg-slate-900/60 cursor-pointer transition-colors"
                  >
                    <td className="py-3 pr-3 font-sans font-medium text-slate-200">
                      {row.name}
                    </td>
                    <td className="py-3 px-2 text-right text-amber-300">
                      {row.groundTruthBpm.toFixed(1)}
                    </td>
                    <td className="py-3 px-2 text-right text-cyan-300">
                      {row.ramanujanBpm.toFixed(2)}
                    </td>
                    <td className="py-3 px-2 text-right text-slate-100">
                      {row.ramanujanAbsErrorBpm.toFixed(2)}
                    </td>
                    <td className="py-3 px-2 text-right text-violet-300">
                      {row.fftBpm.toFixed(2)}
                    </td>
                    <td className="py-3 px-2 text-right text-slate-100">
                      {row.fftAbsErrorBpm.toFixed(2)}
                    </td>
                    <td className="py-3 px-2 text-right text-slate-400">
                      {row.ramanujanDurationMs.toFixed(1)} / {row.fftDurationMs.toFixed(1)} ms
                    </td>
                    <td className={`py-3 pl-2 text-right font-sans font-medium ${gradeTone}`}>
                      {row.qualityGrade}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          Interpretation note: Neither method is assumed universally superior. Radix-2 FFT typically executes faster with uniform frequency bins, while the Ramanujan Filter Bank decomposes directly over integer period subspaces <span className="font-mono text-slate-300">S_q</span> and naturally rejects subharmonics (<span className="font-mono text-slate-300">2q, 3q</span>). Click any preset row above to inspect its spectra side-by-side.
        </p>
      </section>
    </div>
  );
};
