---
name: track-authoring
description: Teaches Claude how to write, edit, and validate .track files and use the smallbang TypeScript API. Activate when working with .track files or the smallbang engine.
---

# .track Authoring Skill

## What this skill covers

`.track` is a plain-text music sequencer language. `smallbang-sound-engine` is the TypeScript engine that
parses and renders it. This skill covers the complete language grammar, the library API, and
the validation workflow.

---

## Language grammar (cheat sheet)

```
# comment (line must start with #)

bpm N          tempo in BPM (default 120)
beats N        beats per bar (default 4); stepDuration = 60/bpm × beats / steps
steps N        grid steps per bar, e.g. 16 = sixteenth notes (default 16)
swing 0–1      shuffle feel (0.08–0.15 is subtle; 0.5 = max triplet)
master 0–1     output gain before soft-limiter (default 1)
seed N         seed for all randomness (?, [choice]); humanize 0–1 = timing/velocity jitter

[name]         section, plays once
[name xN]      section repeating N bars
[name xN fade in|out]  fade the section instance up from / down to silence

arrange a b a  play order; omit = file order; live loops, offline renders once

name x...x...  drum row  — chars: o ghost  x hit  X accent  .=rest  _=hold; length = multiple of steps
name A1 . C4 . note row  — tokens: note | . | _ | x; one token per step
               note format: letter A–G, optional #/b, 1-digit octave (A4 = 440 Hz)
               e.g. C4 F#3 Eb2 G#5 — range C-9…B9; C10 is NOT valid
               chords join with + (no spaces): C4+E4+G4 or degrees 1+3+5
               inline glide: A->B is one note that slides from A to B over its step (e.g. E4->G4)

inst NAME = WAVE [k v …]         waveform synth (saw/sawtooth square sine triangle/tri)
inst NAME = preset P [k v …]     built-in preset, optional overrides
inst NAME = sample S [k v …]     a single recorded clip (e.g. 808kick)
inst NAME = sample "pack" [k v]  a sampled instrument: a multi-note pack in quotes
                                 (multi-velocity layers + round-robin; e.g. sample "violin")

use kit NAME   apply a bundle of instruments
use "file"     import instruments + sections from another file (local wins)
```

### Instrument parameters

Envelope / filter / routing (all instruments):

| Key | Meaning |
|---|---|
| `cutoff` | low-pass cutoff Hz (brightness) |
| `resonance` | filter Q (bite at cutoff) |
| `attack` | envelope fade-in seconds |
| `decay` | fall time after peak |
| `sustain` | held level 0–1 |
| `release` | fade-out seconds |
| `octave` | transpose octaves (e.g. `-1`, `2`) |
| `delay` | delay-bus send 0–1 |
| `reverb` | reverb-bus send 0–1 |
| `pan` | stereo pan -1 (left) to +1 (right), default 0 |
| `glide` | portamento seconds — notes slide into each other |
| `vibrato` | 0–1 = 5.5 Hz pitch wobble (0.3 s fade-in) |
| `duck` | 0–1 sidechain pump — ducks when the `kick` row fires |

Synth-shaping (waveform / preset voices):

| Key | Meaning |
|---|---|
| `unison` | stacked voices 1–7 (with `detune`) for a fat sound |
| `detune` | unison spread in cents |
| `sub` | sub-oscillator level |
| `fm` | FM amount |
| `hp` / `bp` | switch the main filter to high-pass / band-pass (precedence bp>hp>lowpass) |
| `hpf` | high-pass cutoff Hz |
| `wobble` | filter LFO rate (Hz) |
| `drive` | overdrive/saturation |
| `crush` | bit-crush, bits 1–16 |
| `chorus` | chorus depth |

Sample-only (recorded clips and packs):

| Key | Meaning |
|---|---|
| `reverse` | play the sample backwards |
| `start` | sample start offset |
| `speed` | playback speed (also shifts pitch) |

### Built-in kits

| Kit | Sets up |
|---|---|
| `synthwave` | lead=brightlead, bass=reese, pad=softpad |
| `house` | lead=stab, bass=sub, pad=organ |
| `chip` | lead=organ, bass=stab, pad=bell |
| `808` | kick/snare/hat/clap → 808 samples |

### Built-in presets

`pluck` `reese` `sub` `stab` `softpad` `brightlead` `bell` `organ`
`supersaw` `wobblebass` `epiano` `choir`
`kick808` `snare808` `hat808` `clap808`

### Built-in samples

`808kick` `808snare` `808hat` `808clap` (single clips). Sampled-instrument **packs** are loaded
by quoted name — `inst vln = sample "violin"` — and resolved by the host (multi-velocity layers,
round-robin, optional keyswitches); availability depends on which packs the host provides.

### FX mix buses

```
fx delay  time S | sync N (tempo-synced steps, wins over time) | feedback 0–1 | wet 0–1
fx reverb room 0–1 | damp 0–1 | wet 0–1
fx master compress 0–1        # master glue (0 = off)
```

`fx` lines are top-level and position-independent; the last value per key wins.

---

## API usage

```ts
import {
  parseTrack,       // single-file parse
  resolveSong,      // multi-file parse (follows `use "..."` imports)
  buildTimeline,    // expand arrangement into Frame[]
  renderSongToSamples, // offline render → [Float32Array, Float32Array] (L/R)
  renderSongToWav,  // offline render → Uint8Array (16-bit stereo WAV)
  LANGUAGE_CATALOG, // enumerate all valid vocabulary
} from "smallbang-sound-engine";

// Single file
const { ir, errors } = parseTrack(source);
// errors: { line: number, message: string }[]

// Multi-file (follows `use "name"` imports)
const { ir, errors } = await resolveSong(source, async (name) => {
  return await fs.readFile(`${name}.track`, "utf8"); // return null if not found
});

// Sequence the IR into timestamped triggers
const frames = buildTimeline(ir!); // Frame[]

// Render to audio
const [L, R] = renderSongToSamples(ir!);              // stereo Float32Arrays
const wav = renderSongToWav(ir!);                      // Uint8Array, stereo 16-bit PCM
const wavAtRate = renderSongToWav(ir!, { sampleRate: 22050 });

// Enumerate valid vocabulary
LANGUAGE_CATALOG.waves        // ["sawtooth","square","sine","triangle"]
LANGUAGE_CATALOG.presets      // string[]
LANGUAGE_CATALOG.kits         // string[]
LANGUAGE_CATALOG.samples      // string[]
LANGUAGE_CATALOG.header       // ["bpm","steps","swing","master","scale","seed","humanize","beats"]
LANGUAGE_CATALOG.instrumentParams // cutoff resonance attack decay sustain release octave delay
                                  // reverb pan glide vibrato duck unison detune sub fm hp bp hpf
                                  // wobble drive crush chorus reverse start speed
```

> Treat `LANGUAGE_CATALOG` as the authoritative vocabulary at runtime — enumerate from it rather
> than hard-coding lists, since presets/samples/params can grow.

---

## Multi-layer projects (a project file, not a song)

A **project** stacks several `.track` songs and audio clips into one mix. A project file is its
own grammar — parse it with `parseProject`, not `parseTrack`:

```text
bpm 120

layer drums  = "drums.track"           # note layer: render this song
layer vocal  = clip "vocal.wav" at 0   # clip layer: place audio at beat 0
layer riser  = clip "riser.mp3" at 28 gain -6dB

mix
  drums gain 0     pan 0
  vocal gain -3dB  pan 0.2

master limit -1dB
```

- `layer NAME = "file.track"` — a note layer (host resolves + renders the song).
- `layer NAME = clip "file.wav|mp3" at TIME [gain DB] [pan P] [fade in S] [fade out S] [trim A B] [loop]`
  — an audio clip; `TIME` is beats (`at 28`) or seconds (`at 1.5s`); clips are never time-stretched.
- `mix` — indented per-layer `NAME gain DB pan P` overrides. `gain` is in decibels (bare number = dB).
- `master limit DB` — master-bus ceiling so a hot stack won't clip.

```ts
import { parseProject, renderProject } from "smallbang-sound-engine";
const { project, errors } = parseProject(source);
// resolve maps a layer ref to song text or decoded audio
const [L, R] = await renderProject(project!, resolve, opts);
```

## MIDI import / export (library functions, not language syntax)

```ts
import { midiToTrack, trackToMidi } from "smallbang-sound-engine";
const text  = midiToTrack(bytes); // Uint8Array/ArrayBuffer SMF -> .track source
const bytes = trackToMidi(text);  // .track source -> SMF bytes
```

`midiToTrack` emits the low-level primitives (`@N` velocities, `timeline` blocks for off-grid /
polyphonic parts, `bend`, `auto ccN`, `tempo`). The pair is round-trip faithful (pitch, timing,
velocity, bend, CC, tempo preserved within tolerance). Both are pure — no I/O.

## Low-level primitives (optional, machine-targeted)

Mostly emitted by `midiToTrack`; you rarely hand-write them. See reference §16.

```
C4@100              per-note velocity 0–127
440Hz               exact-frequency pitch (fractional MIDI)
timeline NAME       indented block: `TIME NOTE DUR` events by absolute position (beats or `s`)
bend NAME           indented block: `BEAT SEMITONES` pitch curve
auto NAME CC        indented block: `BEAT VALUE` controller automation (cutoff/pan/gain/…)
tempo               indented block: `BEAT BPM [: ramp]` tempo map (no block = constant)
```

---

## Validation workflow

Always validate after generating. Fix the errors and retry:

```ts
function writeAndValidate(source: string): string {
  const { ir, errors } = parseTrack(source);
  if (errors.length > 0) {
    // Each error names the line number and what's wrong.
    // Fix each error.line and call parseTrack again.
    throw new Error(errors.map((e) => `line ${e.line}: ${e.message}`).join("\n"));
  }
  return source;
}
```

---

## Common mistakes to avoid

- **Wrong row length**: every row length must be a non-zero multiple of `steps`. If `steps 16`,
  rows must be 16, 32, 48, … characters/tokens long. A 15-char grid or 17-token note row → error.
- **Note format**: octave is one digit max — `C4` ✓, `C10` ✗ (treated as unknown token).
  The `#`/`b` must immediately follow the letter: `F#3` ✓, `F# 3` ✗.
- **Unknown parameters**: only the exact keys listed above are valid. `volume`, `gain`,
  `frequency` → error. Use `cutoff` for frequency, `master` header for overall gain.
- **Duplicate section names**: `[verse]` may not appear twice in the same file.
- **Duplicate `inst` names**: defining `inst lead` twice in one file → error.
- **Comments at end of line**: `kick x...  # beat` is NOT a comment and will fail.
  Comments must be on a line by themselves starting with `#`.
- **`arrange` names must exist**: every name in `arrange` must be defined locally or imported.
- **`hold (_)` and rest (.)` trigger nothing**: the engine has no explicit note-off. A held note
  rings out its envelope naturally.

---

## Minimal valid file

```
bpm 120
steps 16
kick x...x...x...x...
hat  ..x...x...x...x.
```

---

## Working example

```
bpm    128
steps  16
swing  0.08
use kit 808

inst lead = preset brightlead cutoff 3000 reverb 0.2 pan -0.2
inst bass = preset reese

[verse x2]
kick  x...x...x...x...
hat   ..x...x...x...x.
clap  ....x.......x...
bass  A1 . A1 A1 . A1 . G1 . A1 . . . . .
lead  . . A4 . . . E4 . . . C4 . . . G3 .

[chorus x2]
kick  x...x...x...x...
hat   x.x.x.x.x.x.x.x.
clap  ....x.......x...
bass  A1 . A1 A1 . A1 . A1 C2 . C2 . G1 . A1 .
lead  A4 . E4 . C4 . A3 . G3 . B3 . D4 . E4 .

arrange verse chorus verse chorus
```

---

## Where code lives

| Path | What |
|---|---|
| `packages/smallbang/src/parser/` | `.track` parser |
| `packages/smallbang/src/ir/types.ts` | `SongIR`, `InstrumentSpec` types |
| `packages/smallbang/src/dsp/render.ts` | `renderSongToSamples`, `renderSongToWav` |
| `packages/smallbang/src/dsp/voices.ts` | per-voice DSP (pan, send buses) |
| `packages/smallbang/src/dsp/reverb.ts` | Schroeder stereo reverb |
| `packages/smallbang/src/engine/wav.ts` | WAV encoder/decoder |
| `packages/smallbang/src/sounds/presets.ts` | built-in presets + kits |
| `packages/smallbang/src/index.ts` | public API entry point (incl. `parseProject`, `renderProject`, `midiToTrack`, `trackToMidi`) |
| `packages/studio/` | visual-editor core — text↔IR sync engine + panel logic |
| `packages/language-server/` | the `.track` LSP (diagnostics, completions, hover, outline) |
| `packages/vscode-extension/` | VS Code extension `smallbang-track` (highlighting + LSP) |
| `apps/playground/` | Vite browser editor + player |
| `docs/language-reference.md` | exhaustive language spec |
| `docs/language-tutorial.md` | guided introduction to the language |
