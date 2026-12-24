import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BandpassConfig,
  ChannelName,
  eulerTotient,
  PipelineOutput,
  ramanujanSequence,
  ramanujanSumTrig,
  SYNTHETIC_PRESETS,
  SyntheticPresetKey,
} from '../dsp';

interface SignalProcessingViewProps {
  activeOutput: PipelineOutput | null;
  hasRealCameraScan: boolean;
  bandpass: BandpassConfig;
  channelOverride: ChannelName | 'auto';
  onBandpassChange: (next: BandpassConfig) => void;
  onChannelOverrideChange: (ch: ChannelName | 'auto') => void;
  onSelectCameraSource: () => void;
  onSelectSyntheticSource: (key: SyntheticPresetKey) => void;
}

export const SignalProcessingView: React.FC<SignalProcessingViewProps> = ({
  activeOutput,
  hasRealCameraScan,
  bandpass,
  channelOverride,
  onBandpassChange,
  onChannelOverrideChange,
  onSelectCameraSource,
  onSelectSyntheticSource,
}) => {
  const [inspectQ, setInspectQ] = useState<number>(12);

  // Build exact Ramanujan sum c_q(n) inspection dataset & trigonometric cross-check
  const ramanujanInspector = useMemo(() => {
    const seq = ramanujanSequence(inspectQ);
    let maxTrigDiff = 0;
    const bars = seq.map((val, n) => {
      const trig = ramanujanSumTrig(inspectQ, n);
      maxTrigDiff = Math.max(maxTrigDiff, Math.abs(val - trig));
      return { n, cq: val };
    });
    return {
      bars,
      phi: eulerTotient(inspectQ),
      maxTrigDiff,
    };
  }, [inspectQ]);

  const stageSeries = useMemo(() => {
    if (!activeOutput) return { detrendChart: [], filteredChart: [], intervalHist: [] };

    const { timesSec } = activeOutput.resampled;
    const raw = activeOutput.rawSelectedChannel;
    const base = activeOutput.detrend.baseline;
    const norm = activeOutput.normalization.normalized;

    // Show a clean 12-second detail window so individual cardiac pulses are crisp
    const step = Math.max(1, Math.floor(timesSec.length / 260));
    const detrendChart = [];
    const filteredChart = [];

    for (let i = 0; i < timesSec.length; i += step) {
      const t = Number(timesSec[i].toFixed(2));
      detrendChart.push({
        t,
        raw: Number(raw[i].toFixed(3)),
        baseline: Number(base[i].toFixed(3)),
      });
      filteredChart.push({
        t,
        normalized: Number(norm[i].toFixed(3)),
      });
    }

    // Build actual frame-interval histogram from performance.now() deltas
    const intervals = activeOutput.resampled.diagnostics.intervalsMs;
    const buckets = new Map<number, number>();
    for (let i = 0; i < intervals.length; i++) {
      const bin = Math.round(intervals[i] / 2) * 2; // 2ms bins
      if (bin >= 10 && bin <= 100) {
        buckets.set(bin, (buckets.get(bin) ?? 0) + 1);
      }
    }
    const intervalHist = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([dtMs, count]) => ({ dtMs, count }));

    return { detrendChart, filteredChart, intervalHist };
  }, [activeOutput]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Signal Processing Pipeline
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Inspect every independent TypeScript DSP stage from nonuniform RGB sampling to Ramanujan Filter Bank and FFT periodicity extraction.
          </p>
        </div>

        {activeOutput && (
          <div className="text-xs font-mono text-slate-400 tabular-nums">
            Total pipeline compute: {activeOutput.totalPipelineMs.toFixed(1)} ms
          </div>
        )}
      </div>

      {/* Controls Toolbar: Source + Configurable Bandpass + Channel Override */}
      <section className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Dataset Selector */}
          <div className="lg:col-span-5 space-y-2">
            <div className="text-xs font-medium text-slate-300">Active Input Signal</div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={!hasRealCameraScan}
                onClick={onSelectCameraSource}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                  !hasRealCameraScan
                    ? 'border-slate-800 text-slate-600 cursor-not-allowed'
                    : activeOutput?.dataset.source === 'camera'
                    ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-200'
                    : 'border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                {hasRealCameraScan ? 'Live Camera Scan' : 'No Camera Scan Yet'}
              </button>
              {SYNTHETIC_PRESETS.map((p) => {
                const isSelected =
                  activeOutput?.dataset.source === 'synthetic' &&
                  activeOutput.dataset.presetKey === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => onSelectSyntheticSource(p.key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                      isSelected
                        ? 'border-violet-400/70 bg-violet-500/15 text-violet-200'
                        : 'border-slate-800 bg-[#060911] text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {p.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Configurable Bandpass Sliders */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Butterworth Bandpass</span>
              <span className="font-mono text-cyan-300 tabular-nums">
                {bandpass.lowHz.toFixed(2)}–{bandpass.highHz.toFixed(2)} Hz (
                {Math.round(bandpass.lowHz * 60)}–{Math.round(bandpass.highHz * 60)} BPM)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-[11px] font-mono text-slate-400">
                  Low Cutoff ({bandpass.lowHz.toFixed(2)} Hz)
                </span>
                <input
                  type="range"
                  min={0.5}
                  max={1.2}
                  step={0.05}
                  value={bandpass.lowHz}
                  onChange={(e) => {
                    const lowHz = Number(e.target.value);
                    onBandpassChange({
                      lowHz,
                      highHz: Math.max(lowHz + 0.8, bandpass.highHz),
                    });
                  }}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] font-mono text-slate-400">
                  High Cutoff ({bandpass.highHz.toFixed(2)} Hz)
                </span>
                <input
                  type="range"
                  min={2.0}
                  max={4.0}
                  step={0.1}
                  value={bandpass.highHz}
                  onChange={(e) => {
                    const highHz = Number(e.target.value);
                    onBandpassChange({
                      lowHz: Math.min(bandpass.lowHz, highHz - 0.8),
                      highHz,
                    });
                  }}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Channel Selection Override */}
          <div className="lg:col-span-3 space-y-2">
            <div className="text-xs font-medium text-slate-300">Channel Selection</div>
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#060911] border border-slate-800 rounded-md">
              {(['auto', 'r', 'g', 'b'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChannelOverrideChange(opt)}
                  className={`py-1.5 text-xs font-mono rounded transition-colors ${
                    channelOverride === opt
                      ? 'bg-slate-800 text-cyan-200 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt === 'auto' ? 'Auto' : opt.toUpperCase()}
                </button>
              ))}
            </div>
            <div className="text-[11px] text-slate-400">
              {activeOutput
                ? `Active: ${activeOutput.channelSelection.selectedChannel.toUpperCase()} channel`
                : 'Auto selects highest cardiac SNR'}
            </div>
          </div>
        </div>
      </section>

      {!activeOutput ? (
        <div className="bg-[#0B111E] border border-dashed border-slate-800 rounded-lg p-10 text-center space-y-3">
          <p className="text-sm text-slate-300">
            Select a synthetic preset above or complete a live camera scan to inspect each signal-processing stage.
          </p>
        </div>
      ) : (
        <>
          {/* Stage 1 & 2: Nonuniform Sampling Diagnostics + Channel Selection Table */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  01. Nonuniform Timestamp Diagnostics &amp; Hermite Resampling
                </h2>
                <span className="text-xs font-mono text-cyan-300">
                  Grid: {activeOutput.resampled.sampleRateHz} Hz
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3 rounded bg-[#060911] border border-slate-800/80">
                  <div className="text-slate-400 font-sans">Measured FPS</div>
                  <div className="mt-1 text-base font-semibold text-slate-100">
                    {activeOutput.resampled.diagnostics.measuredFps.toFixed(2)}
                  </div>
                </div>
                <div className="p-3 rounded bg-[#060911] border border-slate-800/80">
                  <div className="text-slate-400 font-sans">Median Δt / Jitter</div>
                  <div className="mt-1 text-base font-semibold text-slate-100">
                    {activeOutput.resampled.diagnostics.medianDtMs.toFixed(1)} ±{' '}
                    {activeOutput.resampled.diagnostics.jitterMs.toFixed(1)} ms
                  </div>
                </div>
                <div className="p-3 rounded bg-[#060911] border border-slate-800/80">
                  <div className="text-slate-400 font-sans">Dropped Frames</div>
                  <div className="mt-1 text-base font-semibold text-slate-100">
                    {activeOutput.resampled.diagnostics.droppedFrameCount} (
                    {(activeOutput.resampled.diagnostics.droppedFrameRatio * 100).toFixed(1)}%)
                  </div>
                </div>
              </div>

              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stageSeries.intervalHist}
                    margin={{ top: 6, right: 8, left: -18, bottom: 2 }}
                  >
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="dtMs"
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      tickFormatter={(v) => `${v}ms`}
                    />
                    <YAxis
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#060911',
                        border: '1px solid #1E293B',
                        fontSize: '12px',
                        fontFamily: 'IBM Plex Mono',
                      }}
                      labelFormatter={(v) => `Frame interval ~${v} ms`}
                    />
                    <Bar dataKey="count" fill="#22D3EE" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Raw timestamps from <span className="font-mono text-slate-300">performance.now()</span> are never assumed constant. Monotone cubic Hermite interpolation resamples R, G, B onto a uniform {activeOutput.resampled.sampleRateHz} Hz grid prior to digital filtering and integer-period Ramanujan filtering.
              </p>
            </div>

            <div className="lg:col-span-6 bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  02. RGB Channel Quality Evaluation
                </h2>
                <span className="text-xs font-mono text-slate-400">
                  Selected: {activeOutput.channelSelection.selectedChannel.toUpperCase()}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-mono">
                      <th className="py-2 pr-3 font-medium">Channel</th>
                      <th className="py-2 px-2 font-medium text-right">DC Mean</th>
                      <th className="py-2 px-2 font-medium text-right">AC/DC %</th>
                      <th className="py-2 px-2 font-medium text-right">Cardiac SNR</th>
                      <th className="py-2 pl-2 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums divide-y divide-slate-800/70">
                    {activeOutput.channelSelection.metrics.map((m) => {
                      const active = m.channel === activeOutput.channelSelection.selectedChannel;
                      return (
                        <tr
                          key={m.channel}
                          className={active ? 'bg-cyan-500/8 text-slate-100' : 'text-slate-400'}
                        >
                          <td className="py-2.5 pr-3 font-sans font-medium">
                            {m.channel === 'r' ? 'Red (R)' : m.channel === 'g' ? 'Green (G)' : 'Blue (B)'}
                            {active && (
                              <span className="ml-2 text-[11px] font-mono text-cyan-300">
                                Active
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right">{m.dcMean.toFixed(1)}</td>
                          <td className="py-2.5 px-2 text-right">{m.acDcRatioPercent.toFixed(2)}%</td>
                          <td className="py-2.5 px-2 text-right">{m.cardiacSnrDb.toFixed(1)} dB</td>
                          <td className="py-2.5 pl-2 text-right font-semibold">
                            {m.compositeScore.toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                {activeOutput.channelSelection.reason}
              </p>
            </div>
          </div>

          {/* Stage 3 & 4/5: Detrending + Filtered/Normalized Waveforms */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  03. Baseline Estimation &amp; Detrending
                </h2>
                <span className="text-xs font-mono text-slate-400">
                  Linear + Zero-Phase MA ({activeOutput.detrend.windowSamples} samples)
                </span>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={stageSeries.detrendChart}
                    margin={{ top: 6, right: 10, left: -14, bottom: 2 }}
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
                      domain={['auto', 'auto']}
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
                      dataKey="raw"
                      name="Raw Channel"
                      stroke="#94A3B8"
                      strokeWidth={1.3}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="baseline"
                      name="Estimated Baseline"
                      stroke="#F59E0B"
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  04 &amp; 05. Zero-Phase Bandpass &amp; Z-Score Normalization
                </h2>
                <span className="text-xs font-mono text-slate-400">
                  σ = {activeOutput.normalization.stdDev.toFixed(3)} · clipped{' '}
                  {activeOutput.normalization.clippedCount}
                </span>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={stageSeries.filteredChart}
                    margin={{ top: 6, right: 10, left: -14, bottom: 2 }}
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
                    <ReferenceLine y={0} stroke="#334155" />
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
                      dataKey="normalized"
                      name="Normalized PPG (σ)"
                      stroke="#22D3EE"
                      strokeWidth={1.7}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Interactive Ramanujan Sum c_q(n) Mathematical Inspector */}
          <section className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  06 &amp; 07. Mathematical Inspector: Ramanujan&apos;s Sum c_q(n)
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Inspect the exact integer basis sequence{' '}
                  <span className="font-mono text-slate-200">
                    c_q(n) = Σ_{'{gcd(k,q)=1}'} cos(2πkn/q) = μ(q/d) · φ(q) / φ(q/d)
                  </span>{' '}
                  used as the FIR kernel for branch period <span className="font-mono">q</span> in the Ramanujan Filter Bank.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <label className="text-xs font-mono text-slate-300 flex items-center gap-2">
                  <span>Period q = {inspectQ}</span>
                  <input
                    type="range"
                    min={2}
                    max={30}
                    step={1}
                    value={inspectQ}
                    onChange={(e) => setInspectQ(Number(e.target.value))}
                    className="w-32 accent-cyan-400 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-7 h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={ramanujanInspector.bars}
                    margin={{ top: 8, right: 8, left: -18, bottom: 2 }}
                  >
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="n"
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    />
                    <YAxis
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    />
                    <ReferenceLine y={0} stroke="#475569" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#060911',
                        border: '1px solid #1E293B',
                        fontSize: '12px',
                        fontFamily: 'IBM Plex Mono',
                      }}
                      formatter={(v: unknown) => [
                        String(v ?? 0),
                        `c_${inspectQ}(n)`,
                      ]}
                      labelFormatter={(n) => `n = ${n}`}
                    />
                    <Bar dataKey="cq" fill="#22D3EE" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="lg:col-span-5 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                  <div className="p-3 rounded bg-[#060911] border border-slate-800">
                    <div className="text-slate-400 font-sans">Subspace Dim φ({inspectQ})</div>
                    <div className="mt-1 text-base font-semibold text-cyan-300">
                      {ramanujanInspector.phi}
                    </div>
                  </div>
                  <div className="p-3 rounded bg-[#060911] border border-slate-800">
                    <div className="text-slate-400 font-sans">Max Trig Δ Error</div>
                    <div className="mt-1 text-base font-semibold text-emerald-400">
                      {ramanujanInspector.maxTrigDiff.toExponential(1)}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded bg-[#060911] border border-slate-800 font-mono text-[11px] text-slate-300 leading-relaxed break-words">
                  c_{inspectQ}(0..{inspectQ - 1}) = [
                  {ramanujanInspector.bars.map((b) => b.cq).join(', ')}]
                </div>

                <p className="text-slate-400 leading-relaxed">
                  Because the DFT of <span className="font-mono text-slate-300">c_q(n)</span> is non-zero strictly at frequencies coprime to <span className="font-mono text-slate-300">q</span>, branch <span className="font-mono text-slate-300">2q</span> rejects period-<span className="font-mono text-slate-300">q</span> subharmonics automatically. Local coherent fundamental projection separates true period <span className="font-mono text-slate-300">q</span> from higher coprime harmonics (<span className="font-mono text-slate-300">k ≥ 2</span>).
                </p>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
