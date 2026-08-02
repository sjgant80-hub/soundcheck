# soundcheck — tap it, hear if it's structurally sound

**▶ Live: https://sjgant80-hub.github.io/soundcheck/**  (no mic needed — try the two demos; the tool runs the exact same analysis on a synthesized ring)

Everything has a fundamental. A **whole** thing rings — long, clear, harmonic. A **cracked** thing thuds — the
ring dies fast, the pitch drops, the partials split. This is real, established physics: it's how train wheels,
turbine blades, castings and bells are actually tested (impact-acoustic resonance / impulse-response). `soundcheck`
is the cheap sovereign version: **tap-and-listen diagnostics on a phone** for bone, wood, concrete, metal — read a
structure's health from its resonance. It's the frequency-signature idea pointed at the **provable** target —
**structures, not diseases.**

## What it measures (from one tap)

- **Ring time / Q** — how long it rings. A flaw **damps** the ring (a "thud", low Q). *The single strongest tell.*
- **Fundamental** — a crack **lowers** it (reduced stiffness).
- **Inharmonicity** — a flaw drives the partials **off** integer ratios (mode splitting).

## Proven — `node test.mjs`, zero tokens, 17/17

You can't tap a real bell in a unit test, so the DSP is held to a **physically-faithful damped-modal synthesizer**
(the actual model of a struck object) and must recover the ground-truth physics and discriminate sound from flawed:

- `§1` a real radix-2 **FFT** recovers known frequencies to within a bin.
- `§2` it recovers the **fundamental** to <0.1% across 220–880 Hz.
- `§3` **Q tracks damping** monotonically; a whole object reads Q≈850 (rings) vs a flawed one Q≈70 (thuds); decay
  614 ms vs 55 ms — the "ping vs thud", quantified.
- `§4` a flaw **lowers the fundamental** and **raises inharmonicity** (0.07% → 1.96%).
- `§5` **the flag** — it tells sound from flawed by resonance alone: **96% absolute** screening, **100% relative**
  (every flawed sample flagged when compared to a healthy reference).
- `§6` honest scope encoded, deterministic, fuzz-safe, no network primitive (runs on the phone).

## Honest scope

A **screening** tool, validated on a faithful model — **not** a calibrated NDT instrument, and it gives no crack
size. An absolute call depends on the material, so the reliable mode is **relative**: tap a known-good item, set it
as the reference, then tap the suspect one and compare. And to be explicit: this is the resonance idea aimed at the
**provable** target — **structures, not medical diagnosis.**

## Files

`ring.mjs` (FFT, the struck-object synthesizer, onset / decay-Q / peak-picking / inharmonicity, and the verdict) ·
`test.mjs` (the 17/17 gate) · `index.html` (the phone tool — tap via mic, or run the synth demos; waveform +
decay envelope + resonance spectrum + verdict + reference mode + material presets). Zero-dep, Node + browser,
offline.

```bash
node test.mjs                 # the proof
python -m http.server 8080    # then open http://localhost:8080 and tap something
```
