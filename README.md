# RhythmLens

**RhythmLens** is a privacy-first, browser-based smartphone photoplethysmography (PPG) pulse periodicity analyzer and signal-processing research prototype inspired by Srinivasa Ramanujan. It executes entirely client-side in TypeScript and compares an integer-period **Ramanujan Filter Bank (RFB)** against conventional **Radix-2 FFT** frequency analysis on the exact same preprocessed cardiac signal.

> **Disclaimer:** RhythmLens is an educational wellness and mathematical signal-processing prototype. It is **not** a medical device and must not be used for medical diagnosis, screening, arrhythmia detection, or clinical decision-making.

---

## Architecture

The signal-processing engine lives under `src/dsp/` as pure, framework-independent TypeScript modules with zero React or DOM coupling:

```text
src/
├── dsp/
│   ├── types.ts              # Pure DSP data contracts
│   ├── rgbExtraction.ts      # Central 40% ROI average RGB & exposure heuristics
│   ├── resampling.ts         # performance.now() interval diagnostics & monotone cubic Hermite resampling
│   ├── channelSelection.ts   # Objective R/G/B ranking by cardiac-band SNR, AC/DC %, and saturation
│   ├── detrending.ts         # OLS linear drift + zero-phase symmetric moving-average baseline removal
│   ├── bandpassFilter.ts     # Configurable zero-phase cascaded 2nd-order Butterworth bandpass (filtfilt)
│   ├── normalization.ts      # Z-score standardization with soft outlier clipping telemetry
│   ├── fftAnalysis.ts        # Hann-windowed zero-padded Radix-2 Cooley-Tukey FFT + parabolic peak fit
│   ├── ramanujanAnalysis.ts  # Exact Ramanujan sums c_q(n), Ramanujan Filter Bank, and Time×BPM heatmap
│   ├── signalQuality.ts      # SNR, motion artefact ratio, quality timeline, stability score & gating
│   ├── syntheticPresets.ts   # 5 deterministic ground-truth PPG presets with nonuniform camera jitter
│   └── pipeline.ts           # Unified end-to-end orchestrator & synthetic benchmark suite runner
├── hooks/
│   └── useCameraPPG.ts       # Web MediaDevices rear camera capture, torch control, zero frame storage
└── components/
    ├── NavigationShell.tsx   # Desktop 3-zone header + mobile bottom tab bar
    ├── DashboardView.tsx     # Page 1: Dashboard & scan launcher
    ├── LiveScanView.tsx      # Page 2: Rear camera preview, 40% ROI reticle, live FPS & waveform
    ├── SignalProcessingView.tsx # Page 3: Stage-by-stage DSP inspection & c_q(n) basis explorer
    ├── BenchmarkView.tsx     # Page 4: Side-by-side Ramanujan vs FFT comparison & error table
    ├── ResultsView.tsx       # Page 5: Quality grading, rejection gating, timeline & heatmap
    └── SmartwatchComparisonView.tsx # Page 6: Manual watch comparison log & CSV export
```

---

## Mathematical Formulations

### 1. Nonuniform Sampling & Monotone Cubic Hermite Resampling

Smartphone browsers do not deliver frames at a guaranteed constant 30 FPS. RhythmLens records every frame's monotonic timestamp $t_i$ via `performance.now()`, computes the true intervals $\Delta t_i = t_i - t_{i-1}$, measured FPS, median $\Delta t$, jitter $\sigma_{\Delta t}$, and dropped-frame ratio, and resamples the R, G, and B channels onto a uniform analysis grid ($f_s = 60\text{ Hz}$) using **Fritsch–Carlson monotone piecewise cubic Hermite interpolation**. This avoids artificial cubic overshoot while providing fine integer-period resolution for the Ramanujan Filter Bank.

### 2. Baseline Detrending & Zero-Phase Bandpass Filtering

1. **Detrending:** Ordinary least-squares linear trend removal followed by a zero-phase reflected moving-average subtraction ($W \approx 1.25\text{ s}$) removes slow respiratory wander and fingertip pressure drift.
2. **Bandpass Filter:** Cascaded 2nd-order bilinear-transform Butterworth high-pass ($f_{\text{low}}$, default $0.70\text{ Hz}$ / 42 BPM) and low-pass ($f_{\text{high}}$, default $3.20\text{ Hz}$ / 192 BPM) biquads applied forward and backward (`filtfilt` with reflected edge padding) for zero phase distortion.
3. **Normalization:** Z-score standardization $z[n] = (x[n] - \mu) / \sigma$.

### 3. Conventional FFT Periodicity Analysis

The normalized signal $z[0 \dots N-1]$ is multiplied by a Hann window, zero-padded to $N_{\text{FFT}} \ge 4096$, and transformed via an in-place Radix-2 Cooley–Tukey FFT. Parabolic interpolation in log-power space around the dominant bin inside $[f_{\text{low}}, f_{\text{high}}]$ provides sub-bin frequency estimation $f^*$ and pulse rate $\text{BPM}_{\text{FFT}} = 60 f^*$.

### 4. Ramanujan Sums $c_q(n)$ & Ramanujan Filter Bank (RFB)

For integer period $q \ge 1$ and sample index $n$, **Ramanujan's sum** is defined as:

$$c_q(n) = \sum_{\substack{1 \le k \le q \\ \gcd(k, q) = 1}} \cos\!\left(\frac{2\pi k n}{q}\right)$$

RhythmLens evaluates $c_q(n)$ with exact integer arithmetic using **Hölder's identity**:

$$c_q(n) = \mu\!\left(\frac{q}{d}\right) \frac{\varphi(q)}{\varphi(q / d)}, \qquad d = \gcd(q, n)$$

where $\varphi(\cdot)$ is Euler's totient function and $\mu(\cdot)$ is the Möbius function. (An independent trigonometric evaluator `ramanujanSumTrig` is included and verified in the Signal DSP inspector.)

Following Vaidyanathan (2014) and Tenneti & Vaidyanathan (2015), each candidate integer period $q \in [q_{\min}, q_{\max}]$ defines a multi-period Ramanujan FIR filter $h_q[m] = \frac{1}{R_q q} c_q(m \bmod q)$ of length $L_q = R_q q$. Exploiting the exact $q$-periodicity of $c_q$, branch filtering is computed in $O(qN)$ via a single-period pass $u_q[n] = \frac{1}{q}\sum_{j=0}^{q-1} c_q(j)\, z[n-j]$ followed by an $O(1)$-per-sample strided $R_q$-period accumulator:

$$y_q[n] = \frac{1}{R_q} \sum_{r=0}^{R_q - 1} u_q[n - r q]$$

Because the DFT of $c_q(n)$ equals $q$ strictly at coprime frequencies $\gcd(k, q) = 1$, branch $2q$ naturally rejects period-$q$ subharmonics. To prevent higher coprime harmonics ($k \ge 2$) of a fast pulse from exciting larger prime periods $q' \approx k q$, each branch evaluates its local coherent fundamental ($k=1$) energy across $2q$-sample blocks, yielding the fundamental-resolved periodicity profile $E_{\text{fund}}(q)$ and sub-period parabolic estimate $q^*$, with $\text{BPM}_{\text{RFB}} = 60 f_s / q^*$.

---

## Privacy & Local Processing

- **100% client-side DSP:** Every video frame is drawn onto a transient `160×120` offscreen canvas solely to compute scalar mean R, G, and B values over the central 40% ROI; pixel buffers are discarded immediately and never saved to disk or transmitted over the network.
- **No backend, no accounts, no analytics:** Smartwatch comparison logs remain strictly in local browser `localStorage` and export locally as CSV.
- **Network transparency:** Static application files and web fonts load on initial page visit; zero network requests carry camera frames, RGB traces, or BPM measurements.

---

## Running & Testing Instructions

### Local Development
```bash
npm install
npm run dev
```
Open on `http://localhost:3000`.

### Android Chrome Camera Testing (HTTPS Required)
Mobile browsers require a secure HTTPS origin for `navigator.mediaDevices.getUserMedia`:
1. Open the deployed HTTPS preview URL in Android Chrome.
2. Select **30s (Recommended)** and tap **Start 30-Second Live Scan**.
3. Grant camera permission when prompted. If your rear camera supports WebRTC torch control, flash activates automatically (with a manual toggle); otherwise follow the on-screen ambient-light fallback guide.
4. Rest your hand on a stable surface and lightly cover the rear lens with your fingertip for the full 30 seconds.

### Synthetic Ground-Truth Validation
Open the **Benchmark** page and click **Run All 5 Synthetic Presets** to test both algorithms against deterministic ground-truth waveforms:
1. **Clean Synthetic Pulse** (`72.0 BPM`)
2. **Additive Broadband Noise** (`84.0 BPM`)
3. **Motion-Like Artefact** (`68.0 BPM` with two impulse bursts)
4. **Changing Period / Linear Drift** (`64.0 → 88.0 BPM`, mean `76.0 BPM`)
5. **Irregular / Variable Rhythm** (`~78.0 BPM` with ±14% beat-to-beat modulation)

---

## Known Limitations

- **Torch / Flash API support:** WebRTC `torch` constraints are supported primarily on Android Chrome; iOS Safari and desktop webcams typically do not expose torch control and require steady external illumination.
- **Motion & Finger Pressure Sensitivity:** Excessive pressure collapses dermal capillaries and flattens the AC pulse; finger movement introduces large broadband artefacts. Recordings failing SNR, FPS (< 12 FPS), duration (< 8 s), or method-agreement gates are intentionally rejected rather than displaying misleading BPM figures.
- **Algorithm Trade-offs:** Radix-2 FFT executes in $O(N \log N)$ with uniform frequency bins, whereas the Ramanujan Filter Bank evaluates integer periods $q$ (uniform spacing in period space, wider BPM spacing at very high heart rates unless resampled onto a higher uniform grid). Neither algorithm is claimed universally superior without empirical measurement.
- **Periodicity Stability Score:** Defined purely as an experimental mathematical stationarity score (0–100) from sliding-window period variance, peak contrast, and RFB/FFT agreement—it is **not** a clinical HRV or cardiovascular health metric.
