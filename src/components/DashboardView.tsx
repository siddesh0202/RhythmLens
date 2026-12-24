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
import { Camera, ShieldCheck, SlidersHorizontal, FlaskConical } from 'lucide-react';
import { PipelineOutput, SyntheticPresetKey } from '../dsp';
import { CameraPermissionState } from '../hooks/useCameraPPG';
import { PageId, RhythmLensMark } from './NavigationShell';

interface DashboardViewProps {
  selectedDurationSec: 15 | 30;
  onSelectDuration: (dur: 15 | 30) => void;
  permissionState: CameraPermissionState;
  activeOutput: PipelineOutput | null;
  hasRealCameraScan: boolean;
  onStartLiveScan: () => void;
  onLoadSyntheticPreset: (key: SyntheticPresetKey) => void;
  onNavigate: (page: PageId) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  selectedDurationSec,
  onSelectDuration,
  permissionState,
  activeOutput,
  hasRealCameraScan,
  onStartLiveScan,
  onLoadSyntheticPreset,
  onNavigate,
}) => {
  const permissionText = useMemo(() => {
    switch (permissionState) {
      case 'granted':
        return { label: 'Granted', tone: 'text-emerald-400' };
      case 'denied':
        return { label: 'Denied (Check Browser Settings)', tone: 'text-rose-400' };
      case 'unavailable':
        return { label: 'Camera API Unavailable', tone: 'text-amber-400' };
      case 'checking':
        return { label: 'Checking...', tone: 'text-slate-400' };
      default:
        return { label: 'Prompt on Scan', tone: 'text-cyan-300' };
    }
  }, [permissionState]);

  const waveformData = useMemo(() => {
    if (!activeOutput) return [];
    const times = activeOutput.resampled.timesSec;
    const vals = activeOutput.normalization.normalized;
    // Downsample gracefully to ~240 display points for crisp SVG rendering
    const step = Math.max(1, Math.floor(vals.length / 240));
    const points: { t: number; v: number }[] = [];
    for (let i = 0; i < vals.length; i += step) {
      points.push({
        t: Number(times[i].toFixed(2)),
        v: Number(vals[i].toFixed(3)),
      });
    }
    return points;
  }, [activeOutput]);

  const qualityTone =
    activeOutput?.quality.grade === 'Good'
      ? 'text-emerald-400'
      : activeOutput?.quality.grade === 'Moderate'
      ? 'text-amber-400'
      : activeOutput?.quality.grade === 'Poor'
      ? 'text-rose-400'
      : 'text-slate-400';

  return (
    <div className="space-y-8">
      {/* Hero / Project Overview + Primary Scan Launcher */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-[#0B111E] border border-slate-800 rounded-lg p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <RhythmLensMark className="w-7 h-7 shrink-0" />
              <div className="text-xs font-mono text-slate-400">
                Browser PPG Signal Processing · Ramanujan Filter Bank vs FFT
              </div>
            </div>

            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-50 leading-tight">
              Privacy-first pulse periodicity analysis in the browser
            </h1>

            <p className="text-sm sm:text-[15px] text-slate-300 leading-relaxed max-w-2xl">
              RhythmLens extracts photoplethysmography (PPG) intensity signals from a smartphone rear camera and evaluates integer-period{' '}
              <span className="text-cyan-300 font-medium">Ramanujan Filter Banks</span>{' '}
              side-by-side with conventional{' '}
              <span className="text-violet-300 font-medium">Radix-2 FFT</span>{' '}
              spectral analysis. Inspired by Srinivasa Ramanujan&apos;s periodic sums{' '}
              <span className="font-mono text-slate-200">c_q(n)</span>.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2 text-slate-300">
              <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Local browser processing · Camera frames stay in memory and are never uploaded</span>
            </div>
            <div className="font-mono text-slate-400">
              Camera permission:{' '}
              <span className={permissionText.tone}>{permissionText.label}</span>
            </div>
          </div>
        </div>

        {/* Scan Duration & Start Live Scan Console */}
        <div className="lg:col-span-5 bg-[#0B111E] border border-slate-800 rounded-lg p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Live Camera Acquisition
              </h2>
              <span className="text-xs font-mono text-slate-400">
                Rear Lens · ROI 40%
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-xs text-slate-400">Scan duration</div>
              <div className="grid grid-cols-2 gap-2 p-1 bg-[#060911] border border-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => onSelectDuration(15)}
                  className={`py-2.5 px-3 rounded text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    selectedDurationSec === 15
                      ? 'bg-slate-800 text-slate-50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="text-sm font-mono font-semibold tabular-nums">15 s</div>
                  <div className="text-[11px] text-slate-400">Quick check</div>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectDuration(30)}
                  className={`py-2.5 px-3 rounded text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    selectedDurationSec === 30
                      ? 'bg-slate-800 text-cyan-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="text-sm font-mono font-semibold tabular-nums">
                    30 s{' '}
                    <span className="text-[11px] font-sans font-normal text-cyan-400">
                      Recommended
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">Initial validation</div>
                </button>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                30 seconds is recommended for initial validation to improve frequency resolution and multi-period Ramanujan stability.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onStartLiveScan}
              className="w-full py-3 px-4 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm rounded-md transition-colors flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>Start {selectedDurationSec}-Second Live Scan</span>
            </button>

            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  onLoadSyntheticPreset('clean');
                  onNavigate('benchmark');
                }}
                className="text-slate-300 hover:text-cyan-300 transition-colors flex items-center gap-1.5"
              >
                <FlaskConical className="w-3.5 h-3.5 text-violet-400" />
                <span>Run Synthetic Benchmark</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('processing')}
                className="text-slate-300 hover:text-cyan-300 transition-colors flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
                <span>Inspect DSP Stages</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Primary KPI Strip (Full Width Row Below Hero) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Estimated Pulse Rate</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-mono font-semibold tabular-nums text-slate-50">
              {activeOutput
                ? activeOutput.quality.reliable && activeOutput.consensusBpm !== null
                  ? activeOutput.consensusBpm.toFixed(1)
                  : 'Withheld'
                : '—'}
            </span>
            {activeOutput?.quality.reliable && activeOutput.consensusBpm !== null && (
              <span className="text-xs font-mono text-slate-400">BPM</span>
            )}
          </div>
          <div className="mt-2 text-xs text-slate-400 font-mono">
            {activeOutput
              ? activeOutput.dataset.source === 'camera'
                ? 'Source: Live Camera'
                : 'Source: Synthetic Test'
              : 'No measurement recorded'}
          </div>
        </div>

        <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Signal Quality</div>
          <div className={`mt-2 text-2xl font-semibold ${qualityTone}`}>
            {activeOutput ? activeOutput.quality.grade : 'No Scan Yet'}
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-slate-400">
            {activeOutput
              ? `SNR ${activeOutput.quality.snrDb.toFixed(1)} dB · ${activeOutput.resampled.diagnostics.measuredFps.toFixed(1)} FPS`
              : 'Requires live capture or preset'}
          </div>
        </div>

        <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Ramanujan Filter Bank</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-cyan-300">
              {activeOutput ? activeOutput.ramanujan.dominantBpm.toFixed(1) : '—'}
            </span>
            {activeOutput && <span className="text-xs font-mono text-slate-400">BPM</span>}
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-slate-400">
            {activeOutput
              ? `q* = ${activeOutput.ramanujan.dominantPeriodSamples.toFixed(2)} samples · ${activeOutput.ramanujan.durationMs.toFixed(1)} ms`
              : 'Integer-period c_q(n) bank'}
          </div>
        </div>

        <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Conventional FFT</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-violet-300">
              {activeOutput ? activeOutput.fft.dominantBpm.toFixed(1) : '—'}
            </span>
            {activeOutput && <span className="text-xs font-mono text-slate-400">BPM</span>}
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-slate-400">
            {activeOutput
              ? `f* = ${activeOutput.fft.dominantFreqHz.toFixed(3)} Hz · ${activeOutput.fft.durationMs.toFixed(1)} ms`
              : 'Hann-windowed Radix-2 FFT'}
          </div>
        </div>
      </section>

      {/* Pulse Waveform Panel (Zero Fake Data Policy) */}
      <section className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Normalized Pulse Waveform
            </h2>
            <div className="mt-0.5 text-xs text-slate-400 flex flex-wrap items-center gap-2">
              {activeOutput ? (
                <>
                  <span
                    className={
                      activeOutput.dataset.source === 'camera'
                        ? 'text-cyan-300 font-medium'
                        : 'text-amber-300 font-medium'
                    }
                  >
                    {activeOutput.dataset.source === 'camera'
                      ? 'Live Camera Recording'
                      : `Synthetic Test Preset (${activeOutput.dataset.label})`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">
                    Channel {activeOutput.channelSelection.selectedChannel.toUpperCase()}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">
                    Bandpass {activeOutput.options.bandpass.lowHz.toFixed(2)}–
                    {activeOutput.options.bandpass.highHz.toFixed(2)} Hz
                  </span>
                </>
              ) : (
                <span>
                  Awaiting camera capture or explicitly selected synthetic test signal
                </span>
              )}
            </div>
          </div>

          {activeOutput && (
            <div className="flex items-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => onNavigate('results')}
                className="text-cyan-300 hover:text-cyan-200 font-medium transition-colors"
              >
                Open Full Results
              </button>
              <button
                type="button"
                onClick={() => onNavigate('benchmark')}
                className="text-violet-300 hover:text-violet-200 font-medium transition-colors"
              >
                Compare Ramanujan vs FFT
              </button>
            </div>
          )}
        </div>

        {activeOutput && waveformData.length > 0 ? (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={waveformData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="t"
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  tickFormatter={(v) => `${v}s`}
                />
                <YAxis
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  domain={[-3.5, 3.5]}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#060911',
                    border: '1px solid #1E293B',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                  formatter={(val: unknown) => [
                    `${Number(val ?? 0).toFixed(3)} σ`,
                    'Normalized PPG',
                  ]}
                  labelFormatter={(label) => `t = ${label} s`}
                />
                <Line
                  type="monotone"
                  dataKey="v"
                  stroke="#22D3EE"
                  strokeWidth={1.75}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-56 rounded-md border border-dashed border-slate-800 bg-[#060911] flex flex-col items-center justify-center text-center px-6 gap-3">
            <p className="text-sm text-slate-300 max-w-md">
              No live camera PPG recording has been captured in this session yet. RhythmLens never renders placeholder data as a real pulse measurement.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={onStartLiveScan}
                className="px-4 py-2 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-md transition-colors"
              >
                Start Live Camera Scan
              </button>
              <button
                type="button"
                onClick={() => onLoadSyntheticPreset('clean')}
                className="px-4 py-2 text-xs font-medium text-slate-200 border border-slate-700 hover:border-slate-500 rounded-md transition-colors"
              >
                Load Labeled Synthetic Preset (72 BPM)
              </button>
            </div>
          </div>
        )}

        {!hasRealCameraScan && activeOutput?.dataset.source === 'synthetic' && (
          <p className="text-xs text-amber-300/90">
            Note: The waveform above is a deterministic synthetic test signal (known ground truth{' '}
            {activeOutput.dataset.groundTruthBpm?.toFixed(1)} BPM), not a real camera scan.
          </p>
        )}
      </section>

      {/* Explicit Scientific & Educational Disclaimer */}
      <section className="bg-[#0B111E] border border-slate-800 rounded-lg p-5">
        <div className="text-xs font-semibold text-slate-200">
          Research Prototype Disclaimer
        </div>
        <p className="mt-1.5 text-xs sm:text-sm text-slate-400 leading-relaxed">
          RhythmLens is an educational wellness and mathematical signal-processing prototype built to study smartphone camera photoplethysmography and Ramanujan periodicity transforms. It is not a medical device and must not be used for clinical diagnosis, medical screening, arrhythmia detection, or treatment decisions.
        </p>
      </section>
    </div>
  );
};
