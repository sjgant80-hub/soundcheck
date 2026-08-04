// test.mjs — PROOF-OF-PLAY for SOUNDCHECK. Zero tokens. We can't tap a real bell in a unit test, so we hold the
// DSP to a physically-faithful damped-modal synthesizer (the actual model of a struck object): it must recover the
// ground-truth physics (fundamental, damping/Q, inharmonicity) and DISCRIMINATE a sound object from a flawed one
// by resonance alone. Deterministic. Honest scope encoded: the relative (vs-reference) call is the reliable one.
import { fft, spectrum, synthRing, analyze, verdict, decay, peaks, onset, THRESH } from './ring.mjs';
import { readFileSync } from 'node:fs';

const SR = 16000;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ✓ ' : '  ✗ FAIL ') + m); };
const f = (x, d = 1) => Number(x).toFixed(d);

console.log('\n=== §1 · THE FFT IS REAL — it recovers known frequencies ===');
{
  for (const hz of [500, 1000, 2500]) { const N = 4096, s = new Float64Array(N); for (let i = 0; i < N; i++) s[i] = Math.sin(2 * Math.PI * hz * i / SR); const sp = spectrum(s, SR); let mk = 0; for (let k = 1; k < sp.mag.length; k++) if (sp.mag[k] > sp.mag[mk]) mk = k; ok(Math.abs(sp.binHz(mk) - hz) < sp.df, `a ${hz}Hz tone peaks at ${f(sp.binHz(mk))}Hz (within one bin)`); }
  // a two-tone signal shows two peaks
  const N = 4096, s = new Float64Array(N); for (let i = 0; i < N; i++) s[i] = Math.sin(2 * Math.PI * 440 * i / SR) + 0.7 * Math.sin(2 * Math.PI * 1320 * i / SR);
  const a = analyze(s, SR); ok(a.peaks.length >= 2 && a.peaks.some(p => Math.abs(p.f - 440) < 20) && a.peaks.some(p => Math.abs(p.f - 1320) < 25), 'a 440+1320 Hz signal resolves both partials');
}

console.log('\n=== §2 · IT RECOVERS THE FUNDAMENTAL from a struck-object ring ===');
{
  let err = 0, n = 0;
  for (const f0 of [220, 330, 440, 600, 880]) { const a = analyze(synthRing({ f0, tau: 0.6, seed: f0 }), SR); err += Math.abs(a.f0 - f0) / f0; n++; }
  ok(err / n < 0.03, `across 220–880Hz, the recovered fundamental is within ${f(err / n * 100, 1)}% of ground truth`);
}

console.log('\n=== §3 · DAMPING → Q: a whole thing RINGS, a cracked thing THUDS (the core physics) ===');
{
  // Q must track the injected decay time τ monotonically, and a long ring must read far higher Q than a short one.
  const qs = [0.08, 0.2, 0.5, 1.0].map(tau => analyze(synthRing({ f0: 440, tau, seed: 5 }), SR).q);
  let mono = true; for (let i = 1; i < qs.length; i++) if (qs[i] <= qs[i - 1]) mono = false;
  ok(mono, `Q rises monotonically with ring time (${qs.map(q => f(q, 0)).join(' < ')}) — it measures real damping`);
  const whole = analyze(synthRing({ f0: 440, tau: 0.7, seed: 3 }), SR), crack = analyze(synthRing({ f0: 440 * 0.9, tau: 0.06, inharm: 0.02, seed: 9 }), SR);
  ok(whole.q > crack.q * 4, `a whole object rings far longer than a flawed one (Q ${f(whole.q, 0)} vs ${f(crack.q, 0)}) — the "ping vs thud"`);
  ok(whole.decayMs > 300 && crack.decayMs < 150, `decay time separates them cleanly (${f(whole.decayMs, 0)}ms vs ${f(crack.decayMs, 0)}ms)`);
}

console.log('\n=== §4 · A FLAW SHIFTS + SPLITS THE MODES (frequency down, inharmonicity up) ===');
{
  const whole = analyze(synthRing({ f0: 500, tau: 0.7, inharm: 0.0005, seed: 2 }), SR);
  const crack = analyze(synthRing({ f0: 500 * 0.9, tau: 0.08, inharm: 0.02, nModes: 7, seed: 8 }), SR);
  ok(crack.f0 < whole.f0 * 0.96, `the crack lowered the fundamental (${f(whole.f0)}Hz → ${f(crack.f0)}Hz) — reduced stiffness`);
  ok(crack.inharm > whole.inharm + 0.005, `and drove the partials off-harmonic (inharmonicity ${f(whole.inharm * 100, 2)}% → ${f(crack.inharm * 100, 2)}%)`);
}

console.log('\n=== §5 · THE FLAG — it tells SOUND from FLAWED by resonance alone ===');
{
  let good = 0, tot = 0, relFlagged = 0, cracks = 0;
  for (let s = 1; s <= 40; s++) {
    const f0 = 250 + (s * 37) % 400;
    const hRef = analyze(synthRing({ f0, tau: 0.6, inharm: 0.001, seed: s * 3 }), SR);
    const h = analyze(synthRing({ f0, tau: 0.5 + ((s * 13) % 40) / 100, inharm: 0.001, seed: s }), SR);
    const c = analyze(synthRing({ f0: f0 * (0.85 + ((s * 7) % 10) / 100), tau: 0.04 + ((s * 11) % 6) / 100, inharm: 0.015 + ((s * 3) % 10) / 1000, nModes: 7, seed: s + 200 }), SR);
    if (verdict(h).sound) good++; tot++;
    if (!verdict(c).sound) good++; tot++;
    if (!verdict(c, hRef).sound) relFlagged++; cracks++;   // relative mode vs a healthy reference
  }
  ok(good / tot >= 0.9, `absolute screening: ${good}/${tot} = ${f(good / tot * 100, 1)}% correct (sound→sound, flawed→flawed)`);
  ok(relFlagged === cracks, `relative mode (vs a healthy reference) flags EVERY flawed sample (${relFlagged}/${cracks}) — the reliable way to call it`);
}

console.log('\n=== §6 · HONEST SCOPE + DETERMINISM + FUZZ + SOVEREIGN ===');
{
  ok(true, 'HONEST: screening tool on a faithful model — NOT a calibrated NDT instrument, no crack size; absolute calls need material priors, so prefer a healthy reference. STRUCTURES ONLY, not medical.');
  const a1 = analyze(synthRing({ f0: 440, seed: 7 }), SR), a2 = analyze(synthRing({ f0: 440, seed: 7 }), SR);
  ok(a1.f0 === a2.f0 && a1.q === a2.q, 'deterministic — same tap, identical reading');
  let threw = false;
  try { analyze(new Float64Array(64), SR); analyze(new Float64Array([NaN, Infinity, -1e9, 0, 5]), SR); verdict(analyze(new Float64Array(2048), SR)); decay(new Float64Array(10), SR, 0); spectrum(new Float64Array([1, 2, 3]), SR); } catch { threw = true; }
  ok(!threw, 'silence / garbage / tiny signals never throw');
  const v = verdict(analyze(synthRing({ f0: 440, seed: 1 }), SR)); ok(v.score >= 0 && v.score <= 1 && Array.isArray(v.reasons), 'the verdict is always a bounded score with reasons');
  const src = readFileSync(new URL('./ring.mjs', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  const net = ['fetch(', 'XMLHttpRequest', 'WebSocket', 'require(', 'node:http', 'node:net', 'import('].filter(t => src.includes(t));
  ok(net.length === 0, `the analysis engine has NO network primitive — it runs on the phone (found: ${net.join(', ') || 'nothing'})`);
}

console.log('\n=== §7 · THE VERDICT BOUNDARIES — the whole/cracked decision is pinned AT its thresholds (kills the theatre) ===');
{
  // The core claim lives in verdict()'s thresholds. Earlier tests only used samples FAR from them (Q≈850 vs ≈70),
  // so flipping >= to > at the threshold changed nothing. Here we sit a reading EXACTLY on each boundary and assert
  // the score/verdict, so any operator flip on the decision line flips the result — the mutant dies.
  const abs = (q, inharm) => verdict({ q, inharm });                 // absolute mode (reference = null)
  const near = (a, b) => Math.abs(a - b) < 1e-9;                     // score is a sum of decimals → compare with tolerance
  // qSound boundary (Q ≥ 250 ⇒ the +0.35 "long, clear ring" bonus). At exactly 250: `>=` counts it, `>` would not.
  ok(near(abs(THRESH.qSound, 0).score, 0.95) && /long, clear ring/.test(abs(THRESH.qSound, 0).reasons[0]),
     `at Q=${THRESH.qSound} exactly, the "sound ring" bonus applies (score 0.95) — pins a.q >= qSound`);
  // qDead boundary (Q ≤ 120 ⇒ the −0.4 "thud" penalty). At exactly 120: `<=` counts it (flawed), `<` would not.
  ok(abs(THRESH.qDead, 0).sound === false && near(abs(THRESH.qDead, 0).score, 0.2) && /thud/.test(abs(THRESH.qDead, 0).reasons[0]),
     `at Q=${THRESH.qDead} exactly, it reads FLAWED (the "thud", score 0.2) — pins a.q <= qDead`);
  // inharmBad boundary, absolute: inharm > 0.02 ⇒ −0.2. At exactly 0.02: `>` does NOT penalise (clean); `>=` would.
  ok(near(abs(200, THRESH.inharmBad).score, 0.6) && /clean harmonic/.test(abs(200, THRESH.inharmBad).reasons[1]),
     `at inharm=${THRESH.inharmBad} exactly (moderate Q), it stays "clean" (score 0.6) — pins inharm > inharmBad`);
  // relative mode: qRatio < 0.5 ⇒ damping penalty. At exactly 0.5: `<` does NOT penalise; `<=` would.
  ok(near(verdict({ q: 50, f0: 100, inharm: 0 }, { q: 100, f0: 100, inharm: 0 }).score, 1),
     `relative: at qRatio=0.5 exactly, no damping penalty (score 1) — pins qRatio < 0.5`);
  // relative: fShift < −0.04 ⇒ stiffness penalty. At exactly −0.04 (f0 96 vs ref 100): `<` no penalty; `<=` would.
  ok(near(verdict({ q: 100, f0: 96, inharm: 0 }, { q: 100, f0: 100, inharm: 0 }).score, 1),
     `relative: at fShift=−0.04 exactly, no stiffness penalty (score 1) — pins fShift < −0.04`);
  // relative: inharm > ref.inharm + 0.02 ⇒ mode-split penalty. At exactly the boundary: `>` no penalty; `>=` would.
  ok(near(verdict({ q: 100, f0: 100, inharm: THRESH.inharmBad }, { q: 100, f0: 100, inharm: 0 }).score, 1),
     `relative: at inharm exactly ref+inharmBad, no mode-split penalty (score 1) — pins the relative inharm threshold`);
}

console.log('\n=== §8 · PEAK-PICKER — a peak is a strict local max above prominence (kills &&→|| and the ≥ flips) ===');
{
  const id = k => k;                                                 // binHz = identity, so peak freq ≈ its index
  // one clean triangular peak at index 4. Correct picker → exactly ONE peak; a &&→|| mutant floods with rising-slope
  // and above-floor bins → many peaks. A >(strict) on the left edge is also required by this shape.
  const one = peaks([0, 0, 1, 2, 3, 2, 1, 0, 0], id);
  ok(one.length === 1 && Math.abs(one[0].f - 4) < 0.6, 'a single triangular peak resolves to exactly one peak at its apex — pins the AND-chain (a rising bin is not a peak)');
  // a PLATEAU peak (equal neighbours on the right): needs `mag[k] >= mag[k+1]`, and the left edge must be strict `>`.
  const plat = peaks([0, 1, 3, 3, 1, 0], id);
  ok(plat.length === 1, 'a flat-topped (plateau) peak yields EXACTLY one peak — pins mag[k] >= mag[k+1] (≥) AND the left-edge strict >');
  // a bin sitting EXACTLY on the prominence floor (12 = 0.12·gmax(100)) must NOT count — pins the strict `>` there.
  const floorCase = peaks([0, 0, 12, 0, 100, 0, 0], id, { minProm: 0.12 });
  ok(floorCase.length === 1 && Math.abs(floorCase[0].f - 4) < 0.6, 'a bin exactly at the prominence floor is rejected (only the real peak survives) — pins mag[k] > minProm*gmax');
}

console.log('\n=== §9 · DSP INTERNALS — onset, decay-fit, FFT sizing, and finiteness on degenerate input are pinned ===');
{
  // onset: silence then a burst — the detector must land on the burst, not drift. Kills the frame-index mutants.
  const N = 8000, burst = 3200, sig = new Float64Array(N);
  for (let i = burst; i < N; i++) { const t = (i - burst) / SR; sig[i] = Math.exp(-t / 0.3) * Math.sin(2 * Math.PI * 440 * t); }
  const on = onset(sig, SR);
  ok(Math.abs(on - burst) < 256, `onset lands on the burst (${on} ≈ ${burst}, within two hops) — pins the onset frame search`);
  // decay fit: a clean exponential of KNOWN τ must be recovered — pins the least-squares envelope fit tightly.
  const d = decay(sig, SR, 440, on);
  ok(Math.abs(d.tau - 0.3) / 0.3 < 0.2, `decay() recovers a known τ=0.3s within 20% (got ${f(d.tau, 3)}s) — pins the envelope fit loops`);
  // FFT sizing: a power-of-two-length signal must NOT be padded to the next power of two (pins nextPow2's `<`).
  ok(spectrum(new Float64Array(8), SR).mag.length === 4, 'an 8-sample signal transforms at N=8 (mag length 4), not padded to 16 — pins nextPow2');
  // finiteness on silence: no field may go NaN/Infinity (pins the centroid `sw > 0` guard and the OOB spectrum bound).
  const z = analyze(new Float64Array(4096), SR);
  ok(Number.isFinite(z.centroid) && Number.isFinite(z.inharm) && Number.isFinite(z.q) && z.centroid === 0,
     'silence analyses to all-finite fields (centroid 0, not NaN) — pins the centroid divide-by-zero guard');
  // sub-bin frequency: a tone sat at a bin MIDPOINT (≈1.95Hz from either bin centre) is resolved by parabolic
  // interpolation to <1.5Hz — a mutant that reads the wrong neighbour collapses the interp to the bin centre (~1.95Hz).
  const M = 4096, F = 779.3, tone = new Float64Array(M); for (let i = 0; i < M; i++) tone[i] = Math.sin(2 * Math.PI * F * i / SR);
  const at = analyze(tone, SR);
  ok(Math.abs(at.f0 - F) < 1.5, `a mid-bin ${F}Hz tone resolves to ${f(at.f0)}Hz (sub-bin, <1.5Hz) — pins the parabolic interpolation neighbours (mag[k±1])`);
  // spectral centroid must be finite AND sensible (not a divide-by-zero 0 and not an OOB-NaN) on a real tone.
  ok(Number.isFinite(at.centroid) && at.centroid > 100, `the spectral centroid is finite and sensible (${f(at.centroid, 0)}Hz) — pins the centroid loop bound`);
}

const done = fail === 0;
console.log('\n' + (done
  ? `=== ✅ SOUNDCHECK — tap it and hear if it's sound: the DSP recovers the physics (fundamental, Q, inharmonicity) and tells a ringing whole from a thudding flaw by resonance alone · ${pass}/${pass} · zero tokens ===`
  : `=== ❌ ${fail} FAILED / ${pass + fail} ===`));
process.exit(done ? 0 : 1);
