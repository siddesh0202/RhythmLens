import React, { useMemo, useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import {
  PipelineOutput,
  QualityGrade,
  SmartwatchComparisonEntry,
} from '../dsp';

interface SmartwatchComparisonViewProps {
  entries: SmartwatchComparisonEntry[];
  latestCameraOutput: PipelineOutput | null;
  onAddEntry: (entry: SmartwatchComparisonEntry) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
}

export const SmartwatchComparisonView: React.FC<SmartwatchComparisonViewProps> = ({
  entries,
  latestCameraOutput,
  onAddEntry,
  onDeleteEntry,
  onClearAll,
}) => {
  const defaultRlBpm =
    latestCameraOutput?.quality.reliable && latestCameraOutput.consensusBpm !== null
      ? latestCameraOutput.consensusBpm.toFixed(1)
      : '';
  const defaultDuration =
    latestCameraOutput?.dataset.targetDurationSec === 15 ? 15 : 30;
  const defaultQuality: QualityGrade = latestCameraOutput?.quality.grade ?? 'Good';

  const [smartwatchInput, setSmartwatchInput] = useState<string>('');
  const [rhythmlensInput, setRhythmlensInput] = useState<string>(defaultRlBpm);
  const [scanDurationSec, setScanDurationSec] = useState<number>(defaultDuration);
  const [signalQuality, setSignalQuality] = useState<QualityGrade>(defaultQuality);
  const [deviceNote, setDeviceNote] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleUseLatestScan = () => {
    if (!latestCameraOutput) return;
    if (latestCameraOutput.consensusBpm !== null) {
      setRhythmlensInput(latestCameraOutput.consensusBpm.toFixed(1));
    } else {
      setRhythmlensInput(latestCameraOutput.ramanujan.dominantBpm.toFixed(1));
    }
    setScanDurationSec(latestCameraOutput.dataset.targetDurationSec);
    setSignalQuality(latestCameraOutput.quality.grade);
    setFormError(null);
  };

  const handleRecordTrial = (e: React.FormEvent) => {
    e.preventDefault();
    const sw = Number(smartwatchInput);
    const rl = Number(rhythmlensInput);

    if (!Number.isFinite(sw) || sw < 30 || sw > 220) {
      setFormError('Enter a valid smartwatch pulse reading between 30 and 220 BPM.');
      return;
    }
    if (!Number.isFinite(rl) || rl < 30 || rl > 220) {
      setFormError('Enter a valid RhythmLens reading between 30 and 220 BPM.');
      return;
    }

    const signedDiffBpm = Number((rl - sw).toFixed(2));
    const absoluteDiffBpm = Number(Math.abs(rl - sw).toFixed(2));

    const newEntry: SmartwatchComparisonEntry = {
      id: `trial-${Date.now()}`,
      timestampIso: new Date().toISOString(),
      smartwatchBpm: Number(sw.toFixed(1)),
      rhythmlensBpm: Number(rl.toFixed(1)),
      absoluteDiffBpm,
      signedDiffBpm,
      scanDurationSec,
      signalQuality,
      deviceNote: deviceNote.trim() || 'Manual watch reading',
    };

    onAddEntry(newEntry);
    setSmartwatchInput('');
    setFormError(null);
  };

  const handleExportCsv = () => {
    if (entries.length === 0) return;
    const headers = [
      'timestamp_iso',
      'smartwatch_bpm',
      'rhythmlens_bpm',
      'absolute_diff_bpm',
      'signed_diff_bpm',
      'scan_duration_sec',
      'signal_quality',
      'device_note',
    ];
    const escapeCell = (val: string | number) => {
      const s = String(val);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = entries.map((e) =>
      [
        e.timestampIso,
        e.smartwatchBpm.toFixed(1),
        e.rhythmlensBpm.toFixed(1),
        e.absoluteDiffBpm.toFixed(2),
        e.signedDiffBpm.toFixed(2),
        e.scanDurationSec,
        e.signalQuality,
        e.deviceNote,
      ]
        .map(escapeCell)
        .join(',')
    );

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rhythmlens-smartwatch-comparison-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const stats = useMemo(() => {
    if (entries.length === 0) return null;
    const mae =
      entries.reduce((acc, e) => acc + e.absoluteDiffBpm, 0) / entries.length;
    const bias =
      entries.reduce((acc, e) => acc + e.signedDiffBpm, 0) / entries.length;
    const maxErr = Math.max(...entries.map((e) => e.absoluteDiffBpm));
    return { mae, bias, maxErr, latest: entries[0] };
  }, [entries]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Smartwatch Reference Comparison Log
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Record manual side-by-side trials comparing RhythmLens camera PPG against a wearable smartwatch and export CSV results.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={handleExportCsv}
            className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-semibold rounded-md transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Explicit No-Fake-Bluetooth Notice */}
      <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-4 text-xs text-slate-300 leading-relaxed">
        <span className="font-semibold text-slate-100">Manual Reference Input:</span>{' '}
        Direct Bluetooth smartwatch integration is not implemented in this browser prototype. Read your smartwatch BPM concurrently during each 15 s or 30 s scan and log both values below. All trial rows are stored strictly in local browser storage (<span className="font-mono text-slate-200">localStorage</span>).
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Manual Entry Form */}
        <form
          onSubmit={handleRecordTrial}
          className="lg:col-span-5 bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Record Comparison Trial
            </h2>
            {latestCameraOutput && (
              <button
                type="button"
                onClick={handleUseLatestScan}
                className="text-xs text-cyan-300 hover:text-cyan-200 font-medium transition-colors"
              >
                Fill from Latest Camera Scan
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Smartwatch BPM</span>
              <input
                type="number"
                step="0.1"
                min="30"
                max="220"
                placeholder="e.g. 72"
                value={smartwatchInput}
                onChange={(e) => setSmartwatchInput(e.target.value)}
                required
                className="w-full px-3 py-2 bg-[#060911] border border-slate-700 rounded-md text-sm font-mono tabular-nums text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">RhythmLens BPM</span>
              <input
                type="number"
                step="0.1"
                min="30"
                max="220"
                placeholder="e.g. 73.4"
                value={rhythmlensInput}
                onChange={(e) => setRhythmlensInput(e.target.value)}
                required
                className="w-full px-3 py-2 bg-[#060911] border border-slate-700 rounded-md text-sm font-mono tabular-nums text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Scan Duration</span>
              <select
                value={scanDurationSec}
                onChange={(e) => setScanDurationSec(Number(e.target.value))}
                className="w-full px-3 py-2 bg-[#060911] border border-slate-700 rounded-md text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                <option value={30}>30 seconds</option>
                <option value={15}>15 seconds</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Signal Quality</span>
              <select
                value={signalQuality}
                onChange={(e) => setSignalQuality(e.target.value as QualityGrade)}
                className="w-full px-3 py-2 bg-[#060911] border border-slate-700 rounded-md text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                <option value="Good">Good</option>
                <option value="Moderate">Moderate</option>
                <option value="Poor">Poor</option>
              </select>
            </label>
          </div>

          <label className="space-y-1.5 block">
            <span className="text-xs text-slate-300">Watch Model / Condition Note</span>
            <input
              type="text"
              maxLength={80}
              placeholder="e.g. Garmin Forerunner · Seated rest"
              value={deviceNote}
              onChange={(e) => setDeviceNote(e.target.value)}
              className="w-full px-3 py-2 bg-[#060911] border border-slate-700 rounded-md text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
          </label>

          {formError && <p className="text-xs text-rose-400">{formError}</p>}

          <button
            type="submit"
            className="w-full py-2.5 px-4 bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Add Comparison Trial</span>
          </button>
        </form>

        {/* Side-by-Side Latest Comparison + Aggregate Stats */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-100">
              Latest Side-by-Side Comparison
            </h2>

            {stats ? (
              <>
                <div className="grid grid-cols-3 gap-4 pt-1">
                  <div className="p-4 rounded bg-[#060911] border border-slate-800">
                    <div className="text-xs text-slate-400">Smartwatch</div>
                    <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-violet-300">
                      {stats.latest.smartwatchBpm.toFixed(1)}
                      <span className="text-xs text-slate-400 ml-1">BPM</span>
                    </div>
                  </div>

                  <div className="p-4 rounded bg-[#060911] border border-slate-800">
                    <div className="text-xs text-slate-400">RhythmLens</div>
                    <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-cyan-300">
                      {stats.latest.rhythmlensBpm.toFixed(1)}
                      <span className="text-xs text-slate-400 ml-1">BPM</span>
                    </div>
                  </div>

                  <div className="p-4 rounded bg-[#060911] border border-slate-800">
                    <div className="text-xs text-slate-400">Absolute Diff |Δ|</div>
                    <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-50">
                      {stats.latest.absoluteDiffBpm.toFixed(1)}
                      <span className="text-xs text-slate-400 ml-1">BPM</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/80 grid grid-cols-3 gap-4 text-xs font-mono tabular-nums text-slate-300">
                  <div>
                    Trials: <strong>{entries.length}</strong>
                  </div>
                  <div>
                    Mean |Δ| (MAE):{' '}
                    <strong className="text-cyan-300">{stats.mae.toFixed(2)} BPM</strong>
                  </div>
                  <div>
                    Mean Bias:{' '}
                    <strong>
                      {stats.bias >= 0 ? '+' : ''}
                      {stats.bias.toFixed(2)} BPM
                    </strong>{' '}
                    (Max {stats.maxErr.toFixed(1)})
                  </div>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded bg-[#060911]">
                No comparison trials logged yet. Enter a smartwatch reading and RhythmLens reading on the left to begin validation.
              </div>
            )}
          </div>

          {/* Trials Table */}
          <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Recorded Comparison Trials ({entries.length})
              </h2>
              {entries.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAll}
                  className="text-xs text-rose-400 hover:text-rose-300 transition-colors"
                >
                  Clear All
                </button>
              )}
            </div>

            {entries.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-mono">
                      <th className="py-2 pr-2 font-medium">Timestamp</th>
                      <th className="py-2 px-2 font-medium text-right">Watch</th>
                      <th className="py-2 px-2 font-medium text-right">RhythmLens</th>
                      <th className="py-2 px-2 font-medium text-right">|Δ| BPM</th>
                      <th className="py-2 px-2 font-medium text-right">Dur</th>
                      <th className="py-2 px-2 font-medium">Note</th>
                      <th className="py-2 pl-2 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums divide-y divide-slate-800/70">
                    {entries.map((row) => (
                      <tr key={row.id} className="text-slate-200">
                        <td className="py-2.5 pr-2 text-slate-400 whitespace-nowrap">
                          {new Date(row.timestampIso).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5 px-2 text-right text-violet-300">
                          {row.smartwatchBpm.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-cyan-300">
                          {row.rhythmlensBpm.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-semibold">
                          {row.absoluteDiffBpm.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-400">
                          {row.scanDurationSec}s
                        </td>
                        <td className="py-2.5 px-2 font-sans text-slate-400 max-w-[160px] truncate">
                          {row.deviceNote}
                        </td>
                        <td className="py-2.5 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(row.id)}
                            aria-label="Delete comparison row"
                            className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Repeated comparison trials will appear here and can be exported as RFC-4180 CSV.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
