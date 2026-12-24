import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BandpassConfig,
  BenchmarkTrialRow,
  ChannelName,
  DEFAULT_PIPELINE_OPTIONS,
  generateSyntheticDataset,
  PipelineOutput,
  RecordingDataset,
  runSignalPipeline,
  runSyntheticBenchmarkSuite,
  SmartwatchComparisonEntry,
  SyntheticPresetKey,
} from './dsp';
import { useCameraPPG } from './hooks/useCameraPPG';
import { NavigationShell, PageId } from './components/NavigationShell';
import { DashboardView } from './components/DashboardView';
import { LiveScanView } from './components/LiveScanView';
import { SignalProcessingView } from './components/SignalProcessingView';
import { BenchmarkView } from './components/BenchmarkView';
import { ResultsView } from './components/ResultsView';
import { SmartwatchComparisonView } from './components/SmartwatchComparisonView';

const WATCH_STORAGE_KEY = 'rhythmlens_smartwatch_trials_v1';

function loadSavedTrials(): SmartwatchComparisonEntry[] {
  try {
    const raw = localStorage.getItem(WATCH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [selectedDurationSec, setSelectedDurationSec] = useState<15 | 30>(30);

  // Configurable DSP parameters shared across Signal Processing & Benchmark views
  const [bandpass, setBandpass] = useState<BandpassConfig>(
    DEFAULT_PIPELINE_OPTIONS.bandpass
  );
  const [channelOverride, setChannelOverride] = useState<ChannelName | 'auto'>('auto');

  // Keep real camera recording separate from explicitly selected synthetic datasets
  const [cameraDataset, setCameraDataset] = useState<RecordingDataset | null>(null);
  const [activeDataset, setActiveDataset] = useState<RecordingDataset | null>(null);

  // Live-computed synthetic benchmark table
  const [benchmarkRows, setBenchmarkRows] = useState<BenchmarkTrialRow[]>(() =>
    runSyntheticBenchmarkSuite({ bandpass: DEFAULT_PIPELINE_OPTIONS.bandpass })
  );

  // Smartwatch manual comparison log persisted strictly in localStorage
  const [watchTrials, setWatchTrials] = useState<SmartwatchComparisonEntry[]>(() =>
    loadSavedTrials()
  );

  useEffect(() => {
    try {
      localStorage.setItem(WATCH_STORAGE_KEY, JSON.stringify(watchTrials));
    } catch {
      // Ignore quota errors in restricted browsing modes
    }
  }, [watchTrials]);

  const handleScanComplete = useCallback((dataset: RecordingDataset) => {
    setCameraDataset(dataset);
    setActiveDataset(dataset);
  }, []);

  const { videoRef, snapshot, startScan, stopScan, toggleTorch } =
    useCameraPPG(handleScanComplete);

  // Re-run pure TypeScript DSP pipeline whenever activeDataset or DSP config changes
  const activeOutput: PipelineOutput | null = useMemo(() => {
    if (!activeDataset) return null;
    return runSignalPipeline(activeDataset, {
      bandpass,
      channelOverride,
    });
  }, [activeDataset, bandpass, channelOverride]);

  const latestCameraOutput: PipelineOutput | null = useMemo(() => {
    if (!cameraDataset) return null;
    if (activeDataset?.id === cameraDataset.id && activeOutput) return activeOutput;
    return runSignalPipeline(cameraDataset, { bandpass, channelOverride });
  }, [cameraDataset, activeDataset, activeOutput, bandpass, channelOverride]);

  const handleSelectSyntheticSource = useCallback((key: SyntheticPresetKey) => {
    const ds = generateSyntheticDataset(key);
    setActiveDataset(ds);
  }, []);

  const handleSelectCameraSource = useCallback(() => {
    if (cameraDataset) {
      setActiveDataset(cameraDataset);
    }
  }, [cameraDataset]);

  const handleRunAllSyntheticBenchmarks = useCallback(() => {
    const rows = runSyntheticBenchmarkSuite({ bandpass, channelOverride });
    setBenchmarkRows(rows);
    if (!activeDataset) {
      setActiveDataset(generateSyntheticDataset('clean'));
    }
  }, [bandpass, channelOverride, activeDataset]);

  const handleNavigate = useCallback(
    (page: PageId) => {
      // If user navigates to Benchmark or Signal DSP without any dataset yet,
      // explicitly load the labeled Clean synthetic validation dataset for inspection
      // (while Dashboard and Results remain strictly empty until user acts).
      if (page === 'benchmark' && !activeDataset) {
        setActiveDataset(generateSyntheticDataset('clean'));
      }
      setActivePage(page);
    },
    [activeDataset]
  );

  const handleStartLiveScanFromDashboard = useCallback(() => {
    setActivePage('scan');
  }, []);

  const handleAddWatchTrial = useCallback((entry: SmartwatchComparisonEntry) => {
    setWatchTrials((prev) => [entry, ...prev]);
  }, []);

  const handleDeleteWatchTrial = useCallback((id: string) => {
    setWatchTrials((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleClearWatchTrials = useCallback(() => {
    setWatchTrials([]);
  }, []);

  return (
    <NavigationShell
      activePage={activePage}
      onNavigate={handleNavigate}
      isScanning={snapshot.lifecycle === 'scanning'}
    >
      {activePage === 'dashboard' && (
        <DashboardView
          selectedDurationSec={selectedDurationSec}
          onSelectDuration={setSelectedDurationSec}
          permissionState={snapshot.permissionState}
          activeOutput={activeOutput}
          hasRealCameraScan={cameraDataset !== null}
          onStartLiveScan={handleStartLiveScanFromDashboard}
          onLoadSyntheticPreset={handleSelectSyntheticSource}
          onNavigate={handleNavigate}
        />
      )}

      {activePage === 'scan' && (
        <LiveScanView
          videoRef={videoRef}
          snapshot={snapshot}
          selectedDurationSec={selectedDurationSec}
          onSelectDuration={setSelectedDurationSec}
          onStartScan={startScan}
          onStopScan={stopScan}
          onToggleTorch={toggleTorch}
          hasCompletedCameraScan={cameraDataset !== null}
          onNavigate={handleNavigate}
        />
      )}

      {activePage === 'processing' && (
        <SignalProcessingView
          activeOutput={activeOutput}
          hasRealCameraScan={cameraDataset !== null}
          bandpass={bandpass}
          channelOverride={channelOverride}
          onBandpassChange={setBandpass}
          onChannelOverrideChange={setChannelOverride}
          onSelectCameraSource={handleSelectCameraSource}
          onSelectSyntheticSource={handleSelectSyntheticSource}
        />
      )}

      {activePage === 'benchmark' && (
        <BenchmarkView
          activeOutput={activeOutput}
          hasRealCameraScan={cameraDataset !== null}
          benchmarkRows={benchmarkRows}
          onSelectCameraSource={handleSelectCameraSource}
          onSelectSyntheticSource={handleSelectSyntheticSource}
          onRunAllSyntheticBenchmarks={handleRunAllSyntheticBenchmarks}
        />
      )}

      {activePage === 'results' && (
        <ResultsView
          activeOutput={activeOutput}
          onNavigate={handleNavigate}
          onSendToSmartwatchLog={() => setActivePage('smartwatch')}
        />
      )}

      {activePage === 'smartwatch' && (
        <SmartwatchComparisonView
          entries={watchTrials}
          latestCameraOutput={latestCameraOutput}
          onAddEntry={handleAddWatchTrial}
          onDeleteEntry={handleDeleteWatchTrial}
          onClearAll={handleClearWatchTrials}
        />
      )}
    </NavigationShell>
  );
}
