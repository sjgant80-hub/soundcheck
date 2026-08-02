// test.mjs — PROOF-OF-PLAY for SOUNDCHECK. Zero tokens. We can't tap a real bell in a unit test, so we hold the
// DSP to a physically-faithful damped-modal synthesizer (the actual model of a struck object): it must recover the
// ground-truth physics (fundamental, damping/Q, inharmonicity) and DISCRIMINATE a sound object from a flawed one
// by resonance alone. Deterministic. Honest scope encoded: the relative (vs-reference) call is the reliable one.
import { fft, spectrum, synthRing, analyze, verdict, decay, THRESH } from './ring.mjs';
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

const done = fail === 0;
console.log('\n' + (done
  ? `=== ✅ SOUNDCHECK — tap it and hear if it's sound: the DSP recovers the physics (fundamental, Q, inharmonicity) and tells a ringing whole from a thudding flaw by resonance alone · ${pass}/${pass} · zero tokens ===`
  : `=== ❌ ${fail} FAILED / ${pass + fail} ===`));
process.exit(done ? 0 : 1);
