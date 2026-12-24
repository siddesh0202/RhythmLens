import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Camera,
  Flashlight,
  FlashlightOff,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { CameraScanSnapshot } from '../hooks/useCameraPPG';
import { PageId } from './NavigationShell';

interface LiveScanViewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  snapshot: CameraScanSnapshot;
  selectedDurationSec: 15 | 30;
  onSelectDuration: (dur: 15 | 30) => void;
  onStartScan: (dur: 15 | 30) => void;
  onStopScan: () => void;
  onToggleTorch: () => void;
  hasCompletedCameraScan: boolean;
  onNavigate: (page: PageId) => void;
}

export const LiveScanView: React.FC<LiveScanViewProps> = ({
  videoRef,
  snapshot,
  selectedDurationSec,
  onSelectDuration,
  onStartScan,
  onStopScan,
  onToggleTorch,
  hasCompletedCameraScan,
  onNavigate,
}) => {
  const isScanning = snapshot.lifecycle === 'scanning';
  const isRequesting = snapshot.lifecycle === 'requesting';
  const remainingSec = Math.max(0, snapshot.targetDurationSec - snapshot.elapsedSec);
  const progressPct =
    snapshot.targetDurationSec > 0
      ? Math.min(100, (snapshot.elapsedSec / snapshot.targetDurationSec) * 100)
      : 0;

  const lightingText = (() => {
    const state = snapshot.latestRoi?.lightingState;
    if (!isScanning || !state) return { label: 'Standby', tone: 'text-slate-400' };
    switch (state) {
      case 'ok':
        return { label: 'Adequate Tissue Illumination', tone: 'text-emerald-400' };
      case 'too-dark':
        return { label: 'Too Dark — Enable Torch or Bright Light', tone: 'text-amber-400' };
      case 'overexposed':
        return { label: 'Overexposed — Adjust Finger Pressure', tone: 'text-amber-400' };
      case 'no-finger':
        return { label: 'Cover Lens Gently With Fingertip', tone: 'text-rose-400' };
    }
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Live Camera PPG Acquisition
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Rear camera central ROI RGB extraction with real monotonic{' '}
            <span className="font-mono text-slate-300">performance.now()</span> frame timestamps.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
          <span>Frames averaged in RAM and immediately discarded · zero image storage</span>
        </div>
      </div>

      {/* Error Banner */}
      {snapshot.errorMessage && (
        <div
          role="alert"
          className="bg-rose-950/40 border border-rose-500/40 rounded-lg p-4 flex items-start gap-3 text-sm text-rose-200"
        >
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-medium">Camera Capture Notice</div>
            <p className="text-xs text-rose-200/90 leading-relaxed">
              {snapshot.errorMessage}
            </p>
          </div>
        </div>
      )}

      {/* Low FPS Warning */}
      {isScanning && snapshot.lowFpsWarning && (
        <div
          role="status"
          className="bg-amber-950/35 border border-amber-500/40 rounded-lg p-3.5 flex items-start gap-3 text-xs text-amber-200"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Low measured frame rate ({snapshot.measuredFps.toFixed(1)} FPS). Close background tabs or improve lighting; recordings below 12 FPS will be rejected for reliability.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Camera Viewport + Controls */}
        <div className="lg:col-span-5 bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">Camera Preview &amp; ROI</span>
            <span className="font-mono text-slate-400">
              {isScanning
                ? `${snapshot.usingRearCamera ? 'Rear' : 'Active'} · ${snapshot.resolution}`
                : 'Idle'}
            </span>
          </div>

          {/* Video Container with 40% Central ROI Targeting Reticle */}
          <div className="relative aspect-[4/3] w-full rounded-md overflow-hidden bg-[#04070D] border border-slate-800">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${
                isScanning || isRequesting ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {/* Central 40% x 40% ROI overlay matching extractCentralRoiRgb(0.4) */}
            {isScanning && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div className="w-[40%] h-[40%] border border-cyan-400/90 shadow-[0_0_0_9999px_rgba(4,7,13,0.45)] flex items-end justify-center pb-1">
                  <span className="text-[10px] font-mono text-cyan-200 bg-[#060911]/80 px-1.5 py-0.5 rounded">
                    ROI 40%
                  </span>
                </div>
              </div>
            )}

            {!isScanning && !isRequesting && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 gap-2">
                <Camera className="w-7 h-7 text-slate-600" />
                <div className="text-sm font-medium text-slate-300">
                  Rear Camera Ready
                </div>
                <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                  Place your fingertip lightly over the rear lens (and flash if supported) without pressing hard enough to restrict capillary blood flow.
                </p>
              </div>
            )}

            {isRequesting && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#04070D]/85 text-xs font-mono text-cyan-300">
                Requesting rear camera stream...
              </div>
            )}
          </div>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-300">
                {isScanning
                  ? `Elapsed ${snapshot.elapsedSec.toFixed(1)}s / ${snapshot.targetDurationSec}s`
                  : snapshot.lifecycle === 'completed'
                  ? `Scan complete (${snapshot.sampleCount} frames)`
                  : `Target duration: ${selectedDurationSec}s`}
              </span>
              <span className="text-slate-400">
                {isScanning ? `${remainingSec.toFixed(1)}s left` : `${progressPct.toFixed(0)}%`}
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-900 rounded-full overflow-hidden">
              <div
                className="h-full bg-cyan-400 transition-transform duration-150 origin-left"
                style={{ transform: `scaleX(${progressPct / 100})` }}
              />
            </div>
          </div>

          {/* Scan Duration + Action Buttons */}
          <div className="space-y-3 pt-1">
            {!isScanning && (
              <div className="grid grid-cols-2 gap-2 p-1 bg-[#060911] border border-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => onSelectDuration(15)}
                  className={`py-2 px-3 rounded text-xs font-mono font-medium transition-colors ${
                    selectedDurationSec === 15
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  15s Scan
                </button>
                <button
                  type="button"
                  onClick={() => onSelectDuration(30)}
                  className={`py-2 px-3 rounded text-xs font-mono font-medium transition-colors ${
                    selectedDurationSec === 30
                      ? 'bg-slate-800 text-cyan-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  30s (Recommended)
                </button>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              {isScanning ? (
                <button
                  type="button"
                  onClick={onStopScan}
                  className="flex-1 py-2.5 px-4 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/50 rounded-md text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop Capture Safely</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isRequesting}
                  onClick={() => onStartScan(selectedDurationSec)}
                  className="flex-1 py-2.5 px-4 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 rounded-md text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                >
                  <Camera className="w-4 h-4" />
                  <span>Start {selectedDurationSec}s Capture</span>
                </button>
              )}

              <button
                type="button"
                disabled={!isScanning || !snapshot.torchSupported}
                onClick={onToggleTorch}
                title={snapshot.torchNote}
                className={`py-2.5 px-3.5 rounded-md text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  !isScanning || !snapshot.torchSupported
                    ? 'border-slate-800 bg-[#060911] text-slate-500 cursor-not-allowed'
                    : snapshot.torchEnabled
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
                }`}
              >
                {snapshot.torchEnabled ? (
                  <Flashlight className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <FlashlightOff className="w-3.5 h-3.5" />
                )}
                <span>
                  {!isScanning
                    ? 'Torch'
                    : !snapshot.torchSupported
                    ? 'No Torch'
                    : snapshot.torchEnabled
                    ? 'Torch On'
                    : 'Torch Off'}
                </span>
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              {snapshot.torchNote}
            </p>
          </div>
        </div>

        {/* Right: Real-Time Timing Diagnostics & Rolling PPG Waveform */}
        <div className="lg:col-span-7 space-y-5">
          {/* Measured Sampling Telemetry */}
          <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800/80">
              <h2 className="text-sm font-semibold text-slate-100">
                Real-Time Sampling &amp; ROI Telemetry
              </h2>
              <span className={`text-xs font-medium ${lightingText.tone}`}>
                {lightingText.label}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
              <div>
                <div className="text-xs text-slate-400">Measured FPS</div>
                <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-100">
                  {snapshot.measuredFps > 0 ? snapshot.measuredFps.toFixed(1) : '—'}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Actual frame rate
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-400">Median Interval</div>
                <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-100">
                  {snapshot.medianDtMs > 0 ? `${snapshot.medianDtMs.toFixed(1)}` : '—'}
                  {snapshot.medianDtMs > 0 && (
                    <span className="text-xs text-slate-400 ml-1">ms</span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Jitter ±{snapshot.jitterMs.toFixed(1)} ms
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-400">Captured Frames</div>
                <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-100">
                  {snapshot.sampleCount}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  performance.now()
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-400">Interim Estimate</div>
                <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-cyan-300">
                  {snapshot.liveInterimBpm !== null
                    ? snapshot.liveInterimBpm.toFixed(1)
                    : '—'}
                  {snapshot.liveInterimBpm !== null && (
                    <span className="text-xs text-slate-400 ml-1">BPM</span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  {isScanning ? 'Available after ~6 s' : 'Run scan to measure'}
                </div>
              </div>
            </div>

            {/* Live RGB Intensity Readout */}
            <div className="mt-4 pt-4 border-t border-slate-800/80 grid grid-cols-3 gap-4 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-rose-400">ROI Red</span>
                <span className="text-slate-200">
                  {snapshot.latestRoi ? snapshot.latestRoi.r.toFixed(1) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-emerald-400">ROI Green</span>
                <span className="text-slate-200">
                  {snapshot.latestRoi ? snapshot.latestRoi.g.toFixed(1) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sky-400">ROI Blue</span>
                <span className="text-slate-200">
                  {snapshot.latestRoi ? snapshot.latestRoi.b.toFixed(1) : '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Rolling Live PPG Trace */}
          <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-100">
                Live Mean-Centered ROI Intensity Trace
              </span>
              <span className="font-mono text-slate-400">
                Rolling 6-second window
              </span>
            </div>

            {snapshot.liveWaveform.length > 4 ? (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={snapshot.liveWaveform}
                    margin={{ top: 6, right: 10, left: -18, bottom: 2 }}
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
                      tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      domain={['auto', 'auto']}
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
              <div className="h-52 rounded-md bg-[#060911] border border-dashed border-slate-800 flex items-center justify-center text-xs text-slate-500 px-4 text-center">
                Start a live camera scan to observe real-time fingertip intensity fluctuations.
              </div>
            )}
          </div>

          {/* Post-Scan Next Actions */}
          {hasCompletedCameraScan && !isScanning && (
            <div className="bg-[#0B111E] border border-cyan-500/40 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-200">
                Live camera recording captured and processed locally through both Ramanujan and FFT pipelines.
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('results')}
                  className="px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold rounded-md transition-colors"
                >
                  View Results
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('processing')}
                  className="px-3.5 py-2 border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-medium rounded-md transition-colors"
                >
                  Inspect Pipeline
                </button>
              </div>
            </div>
          )}

          {/* Practical Capture Guide */}
          <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">
              Capture Protocol for Smartphone Chrome (HTTPS)
            </h3>
            <ol className="text-xs text-slate-400 space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>Rest your hand flat on a desk to minimize fingertip micro-motion.</li>
              <li>Cover the rear camera lens gently; pressing too hard blanches capillaries and weakens the AC pulse.</li>
              <li>If your device does not expose WebRTC torch control, position your fingertip near a steady lamp or bright daylight window (avoid flickering fluorescent lights).</li>
              <li>Remain still for the full 30-second capture for narrowest spectral and Ramanujan period resolution.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
