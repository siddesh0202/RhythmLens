import React, { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Camera, Watch } from 'lucide-react';
import { PipelineOutput } from '../dsp';
import { PageId } from './NavigationShell';

interface ResultsViewProps {
  activeOutput: PipelineOutput | null;
  onNavigate: (page: PageId) => void;
  onSendToSmartwatchLog: () => void;
}

/** Discrete scientific color ramp (obsidian -> deep violet -> cyan -> bright ice) */
function heatmapColor(val: number): string {
  const v = Math.max(0, Math.min(1, val));
  if (v < 0.2) return '#090E1B';
  if (v < 0.4) return '#1B1F42';
  if (v < 0.6) return '#3B2F70';
  if (v < 0.78) return '#136F8A';
  if (v < 0.92) return '#17B8D4';
  return '#7CF2FF';
}

export const ResultsView: React.FC<ResultsViewProps> = ({
  activeOutput,
  onNavigate,
  onSendToSmartwatchLog,
}) => {
  const waveformData = useMemo(() => {
    if (!activeOutput) return [];
    const { timesSec } = activeOutput.resampled;
    const norm = activeOutput.normalization.normalized;
    const step = Math.max(1, Math.floor(norm.length / 240));
    const pts: { t: number; v: number }[] = [];
    for (let i = 0; i < norm.length; i += step) {
      pts.push({
        t: Number(timesSec[i].toFixed(2)),
        v: Number(norm[i].toFixed(3)),
      });
    }
    return pts;
  }, [activeOutput]);

  // Subsample periodicity heatmap rows to ~22 crisp BPM rows (descending high BPM top -> low BPM bottom)
  const heatmapGrid = useMemo(() => {
    if (!activeOutput) return null;
    const { ramanujan } = activeOutput;
    if (ramanujan.heatmapWindows.length === 0 || ramanujan.periods.length === 0) {
      return null;
    }

    const totalPeriods = ramanujan.periods.length;
    const targetRows = Math.min(24, totalPeriods);
    const rowIndices: number[] = [];
    for (let r = 0; r < targetRows; r++) {
      const idx = Math.round((r / Math.max(1, targetRows - 1)) * (totalPeriods - 1));
      if (rowIndices[rowIndices.length - 1] !== idx) {
        rowIndices.push(idx);
      }
    }

    return {
      windows: ramanujan.heatmapWindows,
      rows: rowIndices.map((pIdx) => ({
        period: ramanujan.periods[pIdx],
        bpm: ramanujan.bpmAxis[pIdx],
        values: ramanujan.heatmapWindows.map((w) => w.profile[pIdx] ?? 0),
      })),
    };
  }, [activeOutput]);

  if (!activeOutput) {
    return (
      <div className="bg-[#0B111E] border border-dashed border-slate-800 rounded-lg p-12 text-center space-y-4">
        <h1 className="text-xl font-semibold text-slate-100">No Recording Analyzed Yet</h1>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          Complete a live rear-camera PPG capture or run a synthetic test preset in the Benchmark tab to view full results, uncertainty diagnostics, and the periodicity heatmap.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('scan')}
            className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold rounded-md transition-colors flex items-center gap-2"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Start Live Camera Scan</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('benchmark')}
            className="px-4 py-2 border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-medium rounded-md transition-colors"
          >
            Open Synthetic Benchmark
          </button>
        </div>
      </div>
    );
  }

  const { quality, ramanujan, fft, dataset, resampled } = activeOutput;
  const gradeTone =
    quality.grade === 'Good'
      ? 'text-emerald-400'
      : quality.grade === 'Moderate'
      ? 'text-amber-400'
      : 'text-rose-400';

  return (
    <div className="space-y-6">
      {/* Header & Source Distinction */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono flex flex-wrap items-center gap-2">
            <span
              className={
                dataset.source === 'camera'
                  ? 'text-cyan-300 font-semibold'
                  : 'text-amber-300 font-semibold'
              }
            >
              {dataset.source === 'camera' ? 'LIVE CAMERA RECORDING' : 'SYNTHETIC TEST SIGNAL'}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-400">{dataset.label}</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-400">
              {resampled.diagnostics.durationSec.toFixed(1)} s @{' '}
              {resampled.diagnostics.measuredFps.toFixed(1)} FPS
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-50">
            Periodicity Analysis Results
          </h1>
        </div>

        <div className="flex items-center gap-3">
          {quality.reliable && activeOutput.consensusBpm !== null && (
            <button
              type="button"
              onClick={onSendToSmartwatchLog}
              className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold rounded-md transition-colors flex items-center gap-2"
            >
              <Watch className="w-3.5 h-3.5" />
              <span>Log in Smartwatch Comparison</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('scan')}
            className="px-4 py-2 border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-medium rounded-md transition-colors"
          >
            New Scan
          </button>
        </div>
      </div>

      {/* Explicit Unreliable Recording Rejection Banner */}
      {!quality.reliable && (
        <div
          role="alert"
          className="bg-rose-950/40 border border-rose-500/45 rounded-lg p-5 space-y-2.5"
        >
          <div className="flex items-center gap-2.5 text-rose-200 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>Recording Rejected — Signal Quality Insufficient for Reliable Pulse Rate</span>
          </div>
          <p className="text-xs text-rose-200/90 leading-relaxed">
            Rather than outputting a misleading pulse estimate, RhythmLens withholds the headline BPM when signal-to-noise ratio, frame rate, motion artefacts, or inter-method disagreement exceed reliability limits.
          </p>
          <ul className="list-disc list-inside text-xs text-rose-200/85 space-y-1 pt-1">
            {quality.reasons.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Primary Results Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Estimated Pulse Rate</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-mono font-semibold tabular-nums text-slate-50">
              {quality.reliable && activeOutput.consensusBpm !== null
                ? activeOutput.consensusBpm.toFixed(1)
                : 'Rejected'}
            </span>
            {quality.reliable && activeOutput.consensusBpm !== null && (
              <span className="text-xs font-mono text-slate-400">BPM</span>
            )}
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-slate-400">
            {quality.reliable
              ? `Uncertainty ±${quality.estimatedUncertaintyBpm.toFixed(1)} BPM`
              : 'Re-scan with steady light & finger'}
          </div>
        </div>

        <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Signal Quality Grade</div>
          <div className={`mt-2 text-3xl font-semibold ${gradeTone}`}>
            {quality.grade}
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-slate-400">
            Composite {quality.overallScore}/100 · SNR {quality.snrDb.toFixed(1)} dB
          </div>
        </div>

        <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">
            Periodicity Stability Score
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-mono font-semibold tabular-nums text-cyan-300">
              {quality.periodicityStabilityScore}
            </span>
            <span className="text-xs font-mono text-slate-400">/ 100</span>
          </div>
          <div className="mt-2 text-[11px] text-amber-300/90 leading-snug">
            Experimental signal metric only — not a medical or clinical score.
          </div>
        </div>

        <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Method Agreement</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-100">
              Δ {quality.methodAgreementBpmDiff.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-slate-400">BPM</span>
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-slate-400">
            RFB {ramanujan.dominantBpm.toFixed(1)} · FFT {fft.dominantBpm.toFixed(1)}
          </div>
        </div>
      </section>

      {/* Time-Based Signal Quality Timeline */}
      <section className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Time-Based Signal Quality Timeline
            </h2>
            <p className="text-xs text-slate-400">
              Windowed signal quality grade and local Ramanujan BPM across the recording duration.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            <span className="text-emerald-400">■ Good</span>
            <span className="text-amber-400">■ Moderate</span>
            <span className="text-rose-400">■ Poor / Motion</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
          {quality.timeline.map((seg, idx) => {
            const bg =
              seg.grade === 'Good'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                : seg.grade === 'Moderate'
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-200';
            return (
              <div
                key={idx}
                className={`p-2.5 rounded border text-xs font-mono tabular-nums ${bg}`}
              >
                <div className="text-[11px] opacity-80">
                  {seg.startSec.toFixed(0)}–{seg.endSec.toFixed(0)}s
                </div>
                <div className="mt-1 font-semibold">
                  {seg.localBpm !== null ? `${seg.localBpm.toFixed(0)} BPM` : 'Weak'}
                </div>
                <div className="mt-0.5 text-[10px] font-sans">
                  {seg.motionFlag ? 'Motion Flag' : seg.grade}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Waveform + Ramanujan Time-Periodicity Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Filtered &amp; Normalized PPG Waveform
            </h2>
            <span className="text-xs font-mono text-slate-400">
              Ch {activeOutput.channelSelection.selectedChannel.toUpperCase()}
            </span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={waveformData}
                margin={{ top: 8, right: 10, left: -16, bottom: 2 }}
              >
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="t"
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                  tickFormatter={(v) => `${v}s`}
                />
                <YAxis
                  stroke="#64748B"
                  domain={[-3.5, 3.5]}
                  tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#060911',
                    border: '1px solid #1E293B',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="v"
                  stroke="#22D3EE"
                  strokeWidth={1.65}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-6 bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Time × BPM Ramanujan Periodicity Heatmap
            </h2>
            <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400">
              <span>0.0</span>
              <span className="inline-block w-3 h-2 bg-[#090E1B] border border-slate-700" />
              <span className="inline-block w-3 h-2 bg-[#3B2F70]" />
              <span className="inline-block w-3 h-2 bg-[#136F8A]" />
              <span className="inline-block w-3 h-2 bg-[#7CF2FF]" />
              <span>1.0</span>
            </div>
          </div>

          {heatmapGrid ? (
            <div className="space-y-2">
              <div className="flex gap-2 items-stretch">
                {/* Y-Axis BPM labels */}
                <div className="w-11 flex flex-col justify-between text-[10px] font-mono text-slate-400 text-right py-0.5 tabular-nums">
                  <span>{Math.round(heatmapGrid.rows[0].bpm)}</span>
                  <span>
                    {Math.round(
                      heatmapGrid.rows[Math.floor(heatmapGrid.rows.length / 2)].bpm
                    )}
                  </span>
                  <span>
                    {Math.round(heatmapGrid.rows[heatmapGrid.rows.length - 1].bpm)}
                  </span>
                </div>

                {/* Discrete Matrix Cells */}
                <div className="flex-1 bg-[#060911] p-1 rounded border border-slate-800">
                  <div className="flex flex-col gap-[1px]">
                    {heatmapGrid.rows.map((row) => (
                      <div key={row.period} className="flex gap-[1px] h-[9px]">
                        {row.values.map((val, colIdx) => {
                          const win = heatmapGrid.windows[colIdx];
                          return (
                            <div
                              key={colIdx}
                              className="flex-1"
                              style={{ backgroundColor: heatmapColor(val) }}
                              title={`t=${win.windowStartSec.toFixed(1)}-${win.windowEndSec.toFixed(1)}s | q=${row.period} (${row.bpm.toFixed(1)} BPM) | Norm. Energy ${val.toFixed(2)}`}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* X-Axis Time Labels */}
              <div className="pl-13 flex justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                <span>0 s</span>
                <span>
                  {(resampled.diagnostics.durationSec / 2).toFixed(0)} s
                </span>
                <span>{resampled.diagnostics.durationSec.toFixed(0)} s</span>
              </div>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500">
              Not enough time windows for heatmap rendering.
            </div>
          )}
        </section>
      </div>

      {/* Uncertainty & Diagnostic Explanation */}
      <section className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-2.5">
        <h2 className="text-sm font-semibold text-slate-100">
          Uncertainty &amp; Quality Assessment Notes
        </h2>
        <ul className="list-disc list-inside text-xs text-slate-300 space-y-1.5 leading-relaxed">
          {quality.reasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
          <li>
            Estimated uncertainty (±{quality.estimatedUncertaintyBpm.toFixed(1)} BPM) reflects finite recording duration ({resampled.diagnostics.durationSec.toFixed(1)} s), sliding-window period variance, and Ramanujan/FFT divergence ({quality.methodAgreementBpmDiff.toFixed(2)} BPM).
          </li>
          <li>
            Periodicity Stability Score ({quality.periodicityStabilityScore}/100) quantifies purely mathematical stationarity of the camera waveform and does not represent heart rate variability (HRV) or clinical cardiac health.
          </li>
        </ul>
      </section>
    </div>
  );
};
