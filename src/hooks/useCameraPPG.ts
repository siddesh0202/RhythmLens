import { useCallback, useEffect, useRef, useState } from 'react';
import {
  extractCentralRoiRgb,
  RawSample,
  RecordingDataset,
  RoiExtractionResult,
  runSignalPipeline,
} from '../dsp';

export type CameraPermissionState =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'unavailable'
  | 'checking';

export type ScanLifecycleState =
  | 'idle'
  | 'requesting'
  | 'scanning'
  | 'completed'
  | 'error';

export interface LiveWaveformPoint {
  t: number;
  v: number;
}

export interface CameraScanSnapshot {
  lifecycle: ScanLifecycleState;
  permissionState: CameraPermissionState;
  errorMessage: string | null;
  cameraLabel: string;
  resolution: string;
  usingRearCamera: boolean;
  torchSupported: boolean;
  torchEnabled: boolean;
  torchNote: string;
  elapsedSec: number;
  targetDurationSec: number;
  sampleCount: number;
  measuredFps: number;
  medianDtMs: number;
  jitterMs: number;
  latestRoi: RoiExtractionResult | null;
  liveWaveform: LiveWaveformPoint[];
  liveInterimBpm: number | null;
  lowFpsWarning: boolean;
}

interface ExtendedVideoTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

interface ExtendedMediaTrackConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
}

export function useCameraPPG(onScanComplete: (dataset: RecordingDataset) => void) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);

  const isScanningRef = useRef(false);
  const samplesRef = useRef<RawSample[]>([]);
  const scanStartPerfRef = useRef<number>(0);
  const targetDurationRef = useRef<number>(30);
  const lastUiSyncRef = useRef<number>(0);
  const lastBpmEvalRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);
  const vfcIdRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  const [snapshot, setSnapshot] = useState<CameraScanSnapshot>({
    lifecycle: 'idle',
    permissionState: 'checking',
    errorMessage: null,
    cameraLabel: 'Not active',
    resolution: '—',
    usingRearCamera: false,
    torchSupported: false,
    torchEnabled: false,
    torchNote: 'Torch capability is inspected when camera starts.',
    elapsedSec: 0,
    targetDurationSec: 30,
    sampleCount: 0,
    measuredFps: 0,
    medianDtMs: 0,
    jitterMs: 0,
    latestRoi: null,
    liveWaveform: [],
    liveInterimBpm: null,
    lowFpsWarning: false,
  });

  // Check camera permission state without opening the camera yet
  const refreshPermissionStatus = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setSnapshot((prev) => ({ ...prev, permissionState: 'unavailable' }));
      return;
    }
    try {
      if (navigator.permissions?.query) {
        const res = await navigator.permissions.query({
          name: 'camera' as PermissionName,
        });
        const mapped: CameraPermissionState =
          res.state === 'granted' || res.state === 'denied' || res.state === 'prompt'
            ? res.state
            : 'prompt';
        setSnapshot((prev) => ({ ...prev, permissionState: mapped }));
        res.onchange = () => {
          const next: CameraPermissionState =
            res.state === 'granted' || res.state === 'denied' || res.state === 'prompt'
              ? res.state
              : 'prompt';
          setSnapshot((prev) => ({ ...prev, permissionState: next }));
        };
      } else {
        setSnapshot((prev) => ({ ...prev, permissionState: 'prompt' }));
      }
    } catch {
      setSnapshot((prev) => ({ ...prev, permissionState: 'prompt' }));
    }
  }, []);

  useEffect(() => {
    void refreshPermissionStatus();
  }, [refreshPermissionStatus]);

  const releaseMediaResources = useCallback(() => {
    isScanningRef.current = false;

    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    const videoEl = videoRef.current;
    if (
      videoEl &&
      vfcIdRef.current !== null &&
      typeof videoEl.cancelVideoFrameCallback === 'function'
    ) {
      try {
        videoEl.cancelVideoFrameCallback(vfcIdRef.current);
      } catch {
        // Ignore browser cancel errors on detached element
      }
      vfcIdRef.current = null;
    }

    // Attempt to switch torch off cleanly before stopping track
    const track = videoTrackRef.current;
    if (track && track.readyState === 'live') {
      try {
        const caps = track.getCapabilities?.() as
          | ExtendedVideoTrackCapabilities
          | undefined;
        if (caps?.torch) {
          void track.applyConstraints({
            advanced: [{ torch: false } as ExtendedMediaTrackConstraintSet],
          });
        }
      } catch {
        // Ignore torch teardown errors
      }
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    videoTrackRef.current = null;

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const finalizeScan = useCallback(
    (endedEarly: boolean) => {
      if (completedRef.current) return;
      completedRef.current = true;

      const captured = [...samplesRef.current];
      const track = videoTrackRef.current;
      const settings = track?.getSettings?.();
      const deviceLabel = track?.label || 'Smartphone / Browser Camera';
      const resolution =
        settings?.width && settings?.height
          ? `${settings.width}x${settings.height}`
          : 'Unknown';

      const durationTarget = targetDurationRef.current;
      let torchWasUsed = false;
      setSnapshot((prev) => {
        torchWasUsed = prev.torchEnabled;
        return {
          ...prev,
          lifecycle: captured.length >= 24 ? 'completed' : 'idle',
          torchEnabled: false,
          errorMessage:
            endedEarly && captured.length < 24
              ? 'Scan stopped before enough frames were captured (minimum ~2 seconds needed).'
              : null,
        };
      });

      releaseMediaResources();

      if (captured.length >= 24) {
        const dataset: RecordingDataset = {
          id: `camera-${Date.now()}`,
          label: `Live Camera PPG (${durationTarget}s)`,
          source: 'camera',
          recordedAtIso: new Date().toISOString(),
          targetDurationSec: durationTarget,
          rawSamples: captured,
          cameraMeta: {
            deviceLabel,
            torchUsed: torchWasUsed,
            resolution,
          },
        };
        onScanComplete(dataset);
      }
    },
    [onScanComplete, releaseMediaResources]
  );

  const stopScan = useCallback(() => {
    if (!isScanningRef.current) {
      releaseMediaResources();
      setSnapshot((prev) => ({
        ...prev,
        lifecycle: 'idle',
        torchEnabled: false,
      }));
      return;
    }
    finalizeScan(true);
  }, [finalizeScan, releaseMediaResources]);

  const toggleTorch = useCallback(async () => {
    const track = videoTrackRef.current;
    if (!track || track.readyState !== 'live') return;

    const caps = track.getCapabilities?.() as ExtendedVideoTrackCapabilities | undefined;
    if (!caps?.torch) {
      setSnapshot((prev) => ({
        ...prev,
        torchSupported: false,
        torchEnabled: false,
        torchNote:
          'Torch is not supported by this browser/camera track. Use steady ambient light or an external light source.',
      }));
      return;
    }

    const nextState = !snapshot.torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as ExtendedMediaTrackConstraintSet],
      });
      setSnapshot((prev) => ({
        ...prev,
        torchEnabled: nextState,
        torchNote: nextState
          ? 'Camera flash/torch enabled for transmissive fingertip illumination.'
          : 'Torch off. Enable torch or use a steady external light source.',
      }));
    } catch {
      setSnapshot((prev) => ({
        ...prev,
        torchSupported: false,
        torchEnabled: false,
        torchNote:
          'Device rejected torch constraint. Fallback: hold fingertip gently over lens in bright steady ambient light.',
      }));
    }
  }, [snapshot.torchEnabled]);

  const startScan = useCallback(
    async (durationSec: 15 | 30) => {
      releaseMediaResources();
      completedRef.current = false;
      samplesRef.current = [];
      targetDurationRef.current = durationSec;

      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setSnapshot((prev) => ({
          ...prev,
          lifecycle: 'error',
          errorMessage:
            'Camera access requires a secure HTTPS context (or localhost). Open RhythmLens over HTTPS on Android Chrome.',
        }));
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setSnapshot((prev) => ({
          ...prev,
          lifecycle: 'error',
          permissionState: 'unavailable',
          errorMessage:
            'MediaDevices getUserMedia API is unavailable in this browser.',
        }));
        return;
      }

      setSnapshot((prev) => ({
        ...prev,
        lifecycle: 'requesting',
        errorMessage: null,
        targetDurationSec: durationSec,
        elapsedSec: 0,
        sampleCount: 0,
        measuredFps: 0,
        medianDtMs: 0,
        jitterMs: 0,
        latestRoi: null,
        liveWaveform: [],
        liveInterimBpm: null,
        lowFpsWarning: false,
      }));

      let stream: MediaStream;
      try {
        // Prefer rear smartphone camera (facingMode: environment)
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 320 },
            height: { ideal: 240 },
            frameRate: { ideal: 30 },
          },
        });
      } catch (err) {
        const domErr = err as DOMException;
        let message = 'Unable to access camera stream.';
        let nextPerm: CameraPermissionState = 'prompt';

        if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
          message =
            'Camera permission was denied. Allow camera access in your browser site settings and retry.';
          nextPerm = 'denied';
        } else if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
          message =
            'No camera hardware was found on this device. You can still test the full DSP pipeline using Synthetic Presets.';
        } else if (domErr?.name === 'NotReadableError') {
          message =
            'Camera is currently in use by another application. Close other camera apps and retry.';
        } else if (domErr?.name === 'OverconstrainedError') {
          message =
            'Requested camera constraints could not be satisfied on this device.';
        }

        setSnapshot((prev) => ({
          ...prev,
          lifecycle: 'error',
          permissionState: nextPerm,
          errorMessage: message,
        }));
        return;
      }

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      videoTrackRef.current = track;

      const settings = track.getSettings?.() ?? {};
      const usingRearCamera =
        settings.facingMode === 'environment' ||
        /back|rear|environment/i.test(track.label || '');
      const resolution =
        settings.width && settings.height
          ? `${settings.width}x${settings.height}`
          : 'Auto';

      // Inspect genuine torch support (only request where supported)
      let torchSupported = false;
      let torchEnabled = false;
      let torchNote =
        'Flash/torch not supported on this browser or camera. Manual fallback: illuminate fingertip with steady ambient light or an external lamp.';

      try {
        const caps = track.getCapabilities?.() as
          | ExtendedVideoTrackCapabilities
          | undefined;
        if (caps?.torch) {
          torchSupported = true;
          try {
            await track.applyConstraints({
              advanced: [{ torch: true } as ExtendedMediaTrackConstraintSet],
            });
            torchEnabled = true;
            torchNote = 'Rear camera torch enabled automatically for fingertip PPG.';
          } catch {
            torchEnabled = false;
            torchNote =
              'Torch reported by device but could not auto-enable. Toggle manually or use steady external lighting.';
          }
        }
      } catch {
        torchSupported = false;
      }

      const videoEl = videoRef.current;
      if (!videoEl) {
        releaseMediaResources();
        return;
      }

      videoEl.srcObject = stream;
      videoEl.muted = true;
      videoEl.playsInline = true;

      try {
        await videoEl.play();
      } catch {
        releaseMediaResources();
        setSnapshot((prev) => ({
          ...prev,
          lifecycle: 'error',
          errorMessage: 'Camera stream started, but video playback was blocked by the browser.',
        }));
        return;
      }

      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas');
      }
      const canvas = canvasRef.current;
      canvas.width = 160;
      canvas.height = 120;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      if (!ctx) {
        releaseMediaResources();
        setSnapshot((prev) => ({
          ...prev,
          lifecycle: 'error',
          errorMessage: 'Failed to initialize offscreen 2D canvas for local ROI sampling.',
        }));
        return;
      }

      scanStartPerfRef.current = performance.now();
      lastUiSyncRef.current = scanStartPerfRef.current;
      lastBpmEvalRef.current = scanStartPerfRef.current;
      isScanningRef.current = true;

      setSnapshot((prev) => ({
        ...prev,
        lifecycle: 'scanning',
        permissionState: 'granted',
        cameraLabel: track.label || (usingRearCamera ? 'Rear Camera' : 'Device Camera'),
        resolution,
        usingRearCamera,
        torchSupported,
        torchEnabled,
        torchNote,
        targetDurationSec: durationSec,
        errorMessage: null,
      }));

      const processFrame = () => {
        if (!isScanningRef.current || !videoRef.current) return;
        const now = performance.now();
        const elapsedSec = (now - scanStartPerfRef.current) / 1000;

        if (videoRef.current.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          // Sample current frame into transient offscreen buffer and discard immediately
          ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
          const frameData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const roi = extractCentralRoiRgb(frameData, 0.4);

          const prevSample = samplesRef.current[samplesRef.current.length - 1];
          if (!prevSample || now - prevSample.timestampMs > 2) {
            samplesRef.current.push({
              timestampMs: now,
              r: roi.r,
              g: roi.g,
              b: roi.b,
              luma: roi.luma,
              saturationRatio: roi.saturationRatio,
            });
          }

          // Throttle React UI state updates to ~10 Hz to keep frame sampling jitter low
          if (now - lastUiSyncRef.current >= 100) {
            lastUiSyncRef.current = now;
            const list = samplesRef.current;
            const count = list.length;

            // Compute actual measured FPS and interval jitter from real performance.now() deltas
            let measuredFps = 0;
            let medianDtMs = 0;
            let jitterMs = 0;
            if (count >= 5) {
              const recent = list.slice(-90);
              const dts: number[] = [];
              for (let i = 1; i < recent.length; i++) {
                dts.push(recent[i].timestampMs - recent[i - 1].timestampMs);
              }
              const meanDt = dts.reduce((a, b) => a + b, 0) / dts.length;
              measuredFps = meanDt > 0 ? 1000 / meanDt : 0;
              const sorted = [...dts].sort((a, b) => a - b);
              medianDtMs = sorted[Math.floor(sorted.length / 2)];
              const variance =
                dts.reduce((acc, d) => acc + (d - meanDt) * (d - meanDt), 0) / dts.length;
              jitterMs = Math.sqrt(variance);
            }

            // Build rolling centered waveform over last 6 seconds (mean-subtracted red/green)
            const tail = list.slice(-180);
            const useRed = roi.r >= roi.g * 1.15;
            const rawVals = tail.map((s) => (useRed ? s.r : s.g));
            const meanVal =
              rawVals.length > 0
                ? rawVals.reduce((a, b) => a + b, 0) / rawVals.length
                : 0;
            const tBase = list[0]?.timestampMs ?? now;
            const liveWaveform: LiveWaveformPoint[] = tail.map((s, idx) => ({
              t: Number(((s.timestampMs - tBase) / 1000).toFixed(2)),
              v: Number((-(rawVals[idx] - meanVal)).toFixed(3)),
            }));

            // Periodically compute interim BPM once >= 6 seconds of data have accumulated
            let interimBpm: number | null | undefined = undefined;
            if (elapsedSec >= 6.0 && now - lastBpmEvalRef.current >= 1400 && count >= 90) {
              lastBpmEvalRef.current = now;
              try {
                const tempOutput = runSignalPipeline({
                  id: 'live-interim',
                  label: 'Interim',
                  source: 'camera',
                  recordedAtIso: '',
                  targetDurationSec: durationSec,
                  rawSamples: list.slice(-450),
                });
                interimBpm =
                  tempOutput.quality.snrDb > 0.5 &&
                  tempOutput.ramanujan.dominantBpm >= 40 &&
                  tempOutput.ramanujan.dominantBpm <= 190
                    ? Number(tempOutput.ramanujan.dominantBpm.toFixed(1))
                    : null;
              } catch {
                interimBpm = null;
              }
            }

            setSnapshot((prev) => ({
              ...prev,
              elapsedSec: Math.min(durationSec, elapsedSec),
              sampleCount: count,
              measuredFps,
              medianDtMs,
              jitterMs,
              latestRoi: roi,
              liveWaveform,
              liveInterimBpm: interimBpm === undefined ? prev.liveInterimBpm : interimBpm,
              lowFpsWarning: elapsedSec > 2.5 && measuredFps > 0 && measuredFps < 15,
            }));
          }
        }

        if (elapsedSec >= durationSec) {
          finalizeScan(false);
          return;
        }

        const vid = videoRef.current;
        if (vid && typeof vid.requestVideoFrameCallback === 'function') {
          vfcIdRef.current = vid.requestVideoFrameCallback(() => {
            processFrame();
          });
        } else {
          rafIdRef.current = requestAnimationFrame(processFrame);
        }
      };

      // Kick off frame sampling loop
      if (typeof videoEl.requestVideoFrameCallback === 'function') {
        vfcIdRef.current = videoEl.requestVideoFrameCallback(() => {
          processFrame();
        });
      } else {
        rafIdRef.current = requestAnimationFrame(processFrame);
      }
    },
    [finalizeScan, releaseMediaResources]
  );

  // Clean up safely if user hides tab or unmounts component
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && isScanningRef.current) {
        finalizeScan(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      releaseMediaResources();
    };
  }, [finalizeScan, releaseMediaResources]);

  return {
    videoRef,
    snapshot,
    startScan,
    stopScan,
    toggleTorch,
    refreshPermissionStatus,
  };
}
