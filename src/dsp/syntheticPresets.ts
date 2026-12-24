import { RawSample, RecordingDataset, SyntheticPresetInfo, SyntheticPresetKey } from './types';

export const SYNTHETIC_PRESETS: SyntheticPresetInfo[] = [
  {
    key: 'clean',
    name: 'Clean Synthetic Pulse',
    shortLabel: 'Clean (72 BPM)',
    description:
      'Stationary systolic + dicrotic PPG waveform with realistic slight camera frame-interval jitter and minimal sensor noise.',
    groundTruthBpm: 72.0,
    groundTruthNotes: 'Exact constant fundamental f0 = 1.200 Hz (72.0 BPM) + 2nd/3rd harmonics.',
    durationSec: 30,
  },
  {
    key: 'additive-noise',
    name: 'Additive Broadband Noise',
    shortLabel: 'Additive Noise (84 BPM)',
    description:
      'Pulsatile PPG embedded in strong zero-mean broadband Gaussian sensor noise (~0 dB) to stress-test peak detection.',
    groundTruthBpm: 84.0,
    groundTruthNotes: 'Exact constant fundamental f0 = 1.400 Hz (84.0 BPM) under high Gaussian noise.',
    durationSec: 30,
  },
  {
    key: 'motion-artefact',
    name: 'Motion-Like Artefact',
    shortLabel: 'Motion Artefact (68 BPM)',
    description:
      'Steady 68 BPM pulse corrupted by two abrupt finger-shift baseline impulses and high-amplitude burst disturbances.',
    groundTruthBpm: 68.0,
    groundTruthNotes: 'True underlying cardiac rhythm f0 = 1.133 Hz (68.0 BPM) with 2 motion bursts.',
    durationSec: 30,
  },
  {
    key: 'changing-period',
    name: 'Changing Period (Linear Drift)',
    shortLabel: 'Changing Period (64→88 BPM)',
    description:
      'Non-stationary chirp pulse ramping linearly from 64.0 BPM to 88.0 BPM over 30 s (mean ground truth 76.0 BPM).',
    groundTruthBpm: 76.0,
    groundTruthNotes: 'Linear rate drift 64.0 → 88.0 BPM over 30 s; time-averaged rate = 76.0 BPM.',
    durationSec: 30,
  },
  {
    key: 'irregular',
    name: 'Irregular / Variable Rhythm',
    shortLabel: 'Irregular Rhythm (~78 BPM)',
    description:
      'Quasi-periodic pulse with strong beat-to-beat interval modulation (respiratory modulation + ectopic-like timing jitter).',
    groundTruthBpm: 78.0,
    groundTruthNotes: 'Mean instantaneous rate = 78.0 BPM with +/-14% beat-to-beat period variability.',
    durationSec: 30,
  },
];

/** Deterministic Mulberry32 PRNG so synthetic validation runs are 100% reproducible */
function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianRandom(rng: () => number): number {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Realistic PPG pulsatile morphology given instantaneous phase in radians */
function ppgWave(phase: number): number {
  return (
    1.0 * Math.sin(phase) +
    0.34 * Math.sin(2 * phase + 0.85) +
    0.11 * Math.sin(3 * phase + 1.65)
  );
}

/**
 * Generates a realistic nonuniformly timestamped synthetic PPG recording
 * matching the exact RawSample schema produced by the live camera extractor.
 */
export function generateSyntheticDataset(presetKey: SyntheticPresetKey): RecordingDataset {
  const info =
    SYNTHETIC_PRESETS.find((p) => p.key === presetKey) ?? SYNTHETIC_PRESETS[0];

  const seedMap: Record<SyntheticPresetKey, number> = {
    clean: 172901, // 1729: Hardy-Ramanujan taxicab number
    'additive-noise': 172902,
    'motion-artefact': 172903,
    'changing-period': 172904,
    irregular: 172905,
  };
  const rng = createSeededRng(seedMap[presetKey]);

  const durationSec = info.durationSec;
  const rawSamples: RawSample[] = [];

  // Simulate realistic smartphone camera nonuniform intervals (~28.8 FPS mean, ~2.8 ms jitter, occasional drop)
  let tMs = 0;
  let phase = 0;
  let lastT = 0;

  while (tMs <= durationSec * 1000) {
    const tSec = tMs / 1000;
    const dtSec = (tMs - lastT) / 1000;

    // Determine instantaneous cardiac frequency f(t)
    let instFreqHz = info.groundTruthBpm / 60;
    if (presetKey === 'changing-period') {
      const bpmNow = 64.0 + (24.0 * tSec) / durationSec;
      instFreqHz = bpmNow / 60;
    } else if (presetKey === 'irregular') {
      // Strong beat-to-beat modulation + episodic premature-like timing shifts
      const respMod = 0.11 * Math.sin(2 * Math.PI * 0.23 * tSec);
      const slowMod = 0.08 * Math.sin(2 * Math.PI * 0.09 * tSec + 1.1);
      const jitterMod = 0.07 * Math.sin(2 * Math.PI * 0.61 * tSec + 0.4);
      instFreqHz = (info.groundTruthBpm / 60) * (1 + respMod + slowMod + jitterMod);
    }

    phase += 2 * Math.PI * instFreqHz * dtSec;
    const pulse = ppgWave(phase);

    // Slow physiological baseline wander (respiration ~0.22 Hz + gentle thermal drift)
    const baselineWander =
      1.6 * Math.sin(2 * Math.PI * 0.22 * tSec) + 0.06 * tSec;

    let noiseRed = 0.18 * gaussianRandom(rng);
    let noiseGreen = 0.22 * gaussianRandom(rng);
    let noiseBlue = 0.35 * gaussianRandom(rng);
    let motionOffset = 0;

    if (presetKey === 'additive-noise') {
      noiseRed = 2.6 * gaussianRandom(rng);
      noiseGreen = 2.2 * gaussianRandom(rng);
      noiseBlue = 2.8 * gaussianRandom(rng);
    } else if (presetKey === 'motion-artefact') {
      // Two abrupt fingertip slip bursts around 9-11s and 20-22.5s
      if (tSec >= 9.0 && tSec <= 11.0) {
        const local = tSec - 9.0;
        motionOffset =
          12.0 * Math.sin(Math.PI * (local / 2.0)) +
          5.5 * Math.sin(2 * Math.PI * 2.7 * local);
      } else if (tSec >= 20.0 && tSec <= 22.5) {
        const local = tSec - 20.0;
        motionOffset =
          -14.5 * Math.sin(Math.PI * (local / 2.5)) +
          6.0 * Math.cos(2 * Math.PI * 1.9 * local);
      }
      noiseRed = 0.45 * gaussianRandom(rng);
      noiseGreen = 0.4 * gaussianRandom(rng);
    } else if (presetKey === 'irregular') {
      noiseRed = 0.4 * gaussianRandom(rng);
      noiseGreen = 0.35 * gaussianRandom(rng);
    }

    // Typical fingertip transillumination levels: Red high (~185), Green moderate (~48), Blue low (~24)
    const rVal = Math.min(
      250,
      Math.max(10, 184 + baselineWander + 2.4 * pulse + motionOffset + noiseRed)
    );
    const gVal = Math.min(
      250,
      Math.max(8, 52 + 0.4 * baselineWander + 1.85 * pulse + 0.75 * motionOffset + noiseGreen)
    );
    const bVal = Math.min(
      250,
      Math.max(6, 26 + 0.2 * baselineWander + 0.45 * pulse + 0.5 * motionOffset + noiseBlue)
    );
    const luma = 0.299 * rVal + 0.587 * gVal + 0.114 * bVal;

    rawSamples.push({
      timestampMs: tMs,
      r: rVal,
      g: gVal,
      b: bVal,
      luma,
      saturationRatio: 0,
    });

    lastT = tMs;
    // Nonuniform smartphone frame interval: base ~34.5 ms +/- jitter, 1.5% occasional dropped frame
    const dropMultiplier = rng() < 0.015 ? 2.0 : 1.0;
    const stepMs = Math.max(22, (34.5 + gaussianRandom(rng) * 2.8) * dropMultiplier);
    tMs += stepMs;
  }

  return {
    id: `synthetic-${presetKey}`,
    label: info.name,
    source: 'synthetic',
    recordedAtIso: new Date().toISOString(),
    targetDurationSec: durationSec,
    groundTruthBpm: info.groundTruthBpm,
    groundTruthNotes: info.groundTruthNotes,
    presetKey,
    rawSamples,
  };
}
