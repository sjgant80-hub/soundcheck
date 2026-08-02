// ring.mjs — SOUNDCHECK. Read a physical object's health by its vibration signature: tap it, listen, and tell
// whether it's structurally SOUND. Ancient, real principle — a whole bell rings, a cracked one thuds; it's how
// train wheels, turbine blades, and castings are actually tested (impact-acoustic resonance / impulse-response).
//
// The physics: a struck object rings as a sum of DECAYING modes  x(t) = Σ Aₖ e^(−t/τₖ) sin(2π fₖ t). A flaw
// changes the signature three ways we can measure: (1) DAMPING rises → the ring dies fast (a "thud", low Q); this
// is the strongest, most robust crack tell. (2) modal frequencies SHIFT DOWN (a crack lowers stiffness). (3)
// INHARMONICITY rises (partials drift off integer ratios; cracks add/split modes). We recover all three from the
// tap recording and compare to a healthy reference (or material priors).
//
// HONEST SCOPE: this detects the resonance SIGNATURE change that correlates with flaws — it is a SCREENING tool,
// validated here on a faithful physical model. It is NOT a calibrated NDT instrument, gives no crack size, and an
// absolute call needs a healthy reference or material priors. STRUCTURES ONLY — not medical, not diagnosis.
// Pure DSP kernel, zero-dep, offline. Runs on the phone.

// ── radix-2 FFT (in-place, N a power of two) ──
export function fft(re, im) {
  const N = re.length;
  for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const tr = re[i]; re[i] = re[j]; re[j] = tr; const ti = im[i]; im[i] = im[j]; im[j] = ti; } }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = -2 * Math.PI / len, wr0 = Math.cos(ang), wi0 = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let wr = 1, wi = 0;
      for (let k = 0; k < len >> 1; k++) {
        const a = i + k, b = a + (len >> 1);
        const vr = re[b] * wr - im[b] * wi, vi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - vr; im[b] = im[a] - vi; re[a] += vr; im[a] += vi;
        const nwr = wr * wr0 - wi * wi0; wi = wr * wi0 + wi * wr0; wr = nwr;
      }
    }
  }
}
const nextPow2 = n => { let p = 1; while (p < n) p <<= 1; return p; };

// magnitude spectrum of a real signal; returns { mag[], freq(bin), df }
export function spectrum(sig, sr) {
  const N = nextPow2(sig.length), re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < sig.length; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (sig.length - 1)); re[i] = sig[i] * w; } // Hann
  fft(re, im);
  const half = N >> 1, mag = new Float64Array(half);
  for (let k = 0; k < half; k++) mag[k] = Math.hypot(re[k], im[k]);
  return { mag, df: sr / N, binHz: k => k * sr / N };
}

// ── the STRUCK-OBJECT synthesizer: physically-faithful damped modal superposition. This is the model the gate
//    holds the DSP to — and the same synth drives the live demo, so the gated physics IS the live physics. ──
export function synthRing({ f0 = 440, nModes = 6, tau = 0.6, inharm = 0, drop = 0.03, sr = 16000, dur = 1.2, noise = 0.002, seed = 1 } = {}) {
  const rand = mulberry(seed), N = Math.floor(dur * sr), x = new Float64Array(N);
  const modes = [];
  for (let k = 1; k <= nModes; k++) {
    const fk = f0 * k * (1 + inharm * k);                 // inharmonicity stretches upper partials
    const tk = tau / (1 + 0.35 * (k - 1));                 // higher modes decay faster (real behaviour)
    const Ak = Math.pow(0.72, k - 1) * (1 + 0.15 * (rand() - 0.5));
    modes.push({ fk, tk, Ak });
  }
  const onset = Math.floor(0.05 * sr);                     // a little pre-tap silence
  for (let i = 0; i < N; i++) {
    const t = (i - onset) / sr; let s = 0;
    if (t >= 0) for (const m of modes) s += m.Ak * Math.exp(-t / m.tk) * Math.sin(2 * Math.PI * m.fk * t);
    x[i] = s + noise * (rand() - 0.5) * 2;
  }
  return x;
}
function mulberry(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ── ONSET: the tap. Frame energy; the onset is the first big jump. Returns the sample index of the ring start. ──
export function onset(sig, sr, hop = 128) {
  let best = 0, bestJump = 0, prev = 1e-9;
  for (let i = 0; i + hop < sig.length; i += hop) { let e = 0; for (let j = 0; j < hop; j++) e += sig[i + j] * sig[i + j]; e = Math.sqrt(e / hop); const jump = e / (prev + 1e-9); if (e > 0.02 && jump > bestJump) { bestJump = jump; best = i; } prev = e; }
  return best;
}

// ── DECAY / Q: fit the RMS envelope's exponential decay after the onset. τ = 1/e decay time; Q = π f0 τ. ──
export function decay(sig, sr, f0, from = 0, hop = 128) {
  const env = [], t = [];
  for (let i = from; i + hop < sig.length; i += hop) { let e = 0; for (let j = 0; j < hop; j++) e += sig[i + j] * sig[i + j]; env.push(Math.sqrt(e / hop)); t.push((i - from) / sr); }
  if (env.length < 3) return { tau: 0, q: 0, decayMs: 0 };
  const peak = Math.max(...env), pk = env.indexOf(peak), floor = peak * 0.05;
  const xs = [], ys = [];
  for (let i = pk; i < env.length; i++) { if (env[i] <= floor) break; xs.push(t[i] - t[pk]); ys.push(Math.log(env[i] + 1e-12)); }
  if (xs.length < 3) return { tau: 1 / (sr), q: 0, decayMs: 0 };
  // least-squares slope of log-envelope vs time → slope = −1/τ
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) * (xs[i] - mx); }
  const slope = sxx > 0 ? sxy / sxx : -1; const tau = slope < 0 ? -1 / slope : Infinity;
  return { tau, q: Math.PI * f0 * tau, decayMs: (Number.isFinite(tau) ? tau : 0) * 1000 };
}

// peak-pick the spectrum → prominent modal frequencies (sorted by frequency).
export function peaks(mag, binHz, { minProm = 0.12, max = 8 } = {}) {
  const gmax = Math.max(...mag, 1e-12), out = [];
  for (let k = 2; k < mag.length - 2; k++) {
    if (mag[k] > mag[k - 1] && mag[k] >= mag[k + 1] && mag[k] > minProm * gmax) {
      // parabolic interpolation for sub-bin frequency
      const a = mag[k - 1], b = mag[k], c = mag[k + 1], d = 0.5 * (a - c) / (a - 2 * b + c || 1e-9);
      out.push({ f: binHz(k + d), mag: b });
    }
  }
  out.sort((p, q) => q.mag - p.mag);
  return out.slice(0, max).sort((p, q) => p.f - q.f);
}

// ── the full read: extract the resonance signature from a tap recording ──
export function analyze(sig, sr) {
  const on = onset(sig, sr), ring = sig.subarray ? sig.subarray(on) : sig.slice(on);
  const sp = spectrum(ring, sr), pk = peaks(sp.mag, sp.binHz);
  const f0 = pk.length ? pk[0].f : 0;
  const dec = decay(sig, sr, f0 || 1, on);
  // inharmonicity: how far the partials sit from integer multiples of f0 (0 = perfectly harmonic)
  let inh = 0, cnt = 0;
  for (const p of pk) { if (f0 <= 0) break; const ratio = p.f / f0, nearest = Math.round(ratio); if (nearest >= 1) { inh += Math.abs(ratio - nearest) / nearest; cnt++; } }
  const inharm = cnt ? inh / cnt : 0;
  const centroid = (() => { let sm = 0, sw = 0; for (let k = 0; k < sp.mag.length; k++) { sm += sp.binHz(k) * sp.mag[k]; sw += sp.mag[k]; } return sw > 0 ? sm / sw : 0; })();
  return { f0, q: dec.q, tau: dec.tau, decayMs: dec.decayMs, inharm, centroid, nPeaks: pk.length, peaks: pk };
}

// ── the VERDICT. Absolute call uses physically-motivated thresholds; the HONEST mode compares to a healthy
//    reference tap of the same object (relative, material-independent). Returns a soundness score + reasons. ──
export const THRESH = { qSound: 250, qDead: 120, inharmBad: 0.02 };
export function verdict(a, reference = null) {
  const reasons = [];
  if (reference) {
    const qRatio = a.q / (reference.q || 1e-9), fShift = reference.f0 ? (a.f0 - reference.f0) / reference.f0 : 0;
    let score = 1;
    if (qRatio < 0.5) { score -= 0.5; reasons.push(`rings ${(1 / qRatio).toFixed(1)}× shorter than the reference (added damping)`); }
    if (fShift < -0.04) { score -= 0.3; reasons.push(`fundamental dropped ${(fShift * 100).toFixed(1)}% (reduced stiffness)`); }
    if (a.inharm > reference.inharm + THRESH.inharmBad) { score -= 0.3; reasons.push(`partials drifted off-harmonic (mode split)`); }
    if (!reasons.length) reasons.push('signature matches the healthy reference');
    return { sound: score > 0.6, score: clamp01(score), mode: 'relative', reasons };
  }
  // absolute (needs material priors; screening only)
  let score = 0.5;
  if (a.q >= THRESH.qSound) { score += 0.35; reasons.push(`long, clear ring (Q≈${a.q.toFixed(0)})`); }
  else if (a.q <= THRESH.qDead) { score -= 0.4; reasons.push(`dead, short ring (Q≈${a.q.toFixed(0)}) — the classic "thud" of a flaw`); }
  else reasons.push(`moderate ring (Q≈${a.q.toFixed(0)}) — compare to a known-good sample`);
  if (a.inharm > THRESH.inharmBad) { score -= 0.2; reasons.push(`inharmonic partials (${(a.inharm * 100).toFixed(1)}%)`); }
  else { score += 0.1; reasons.push('clean harmonic structure'); }
  return { sound: score > 0.55, score: clamp01(score), mode: 'absolute', reasons };
}
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;

export default { fft, spectrum, synthRing, onset, decay, peaks, analyze, verdict, THRESH };
