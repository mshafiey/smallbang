---
name: track-authoring
description: Teaches Claude how to write, edit, and validate .track files and use the smallbang TypeScript API. Activate when working with .track files or the smallbang engine.
---

# .track Authoring Skill

## What this skill covers

`.track` is a plain-text music sequencer language. `smallbang` is the TypeScript engine that
parses and renders it. This skill covers the complete language grammar, the library API, and
the validation workflow.

---

## Language grammar (cheat sheet)

```
# comment (line must start with #)

bpm N          tempo in BPM (default 120)
steps N        grid steps per bar, e.g. 16 = sixteenth notes (default 16)
swing 0–1      shuffle feel (0.08–0.15 is subtle; 0.5 = max triplet)
master 0–1     output gain before soft-limiter (default 1)

[name]         section, plays once
[name xN]      section repeating N bars

arrange a b a  play order; omit = file order; live loops, offline renders once

name x...x...  drum row  — chars: x/X=hit  .=rest  _=hold; length = multiple of steps
name A1 . C4 . note row  — tokens: note | . | _ | x; one token per step
               note format: letter A–G, optional #/b, 1-digit octave (A4 = 440 Hz)
               e.g. C4 F#3 Eb2 G#5 — range C-9…B9; C10 is NOT valid

inst NAME = WAVE [k v …]         waveform synth (saw/sawtooth square sine triangle/tri)
inst NAME = preset P [k v …]     built-in preset, optional overrides
inst NAME = sample S [k v …]     recorded sample

use kit NAME   apply a bundle of instruments
use "file"     import instruments + sections from another file (local wins)
```

### Instrument parameters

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

### Built-in kits

| Kit | Sets up |
|---|---|
| `synthwave` | lead=brightlead, bass=reese, pad=softpad |
| `house` | lead=stab, bass=sub, pad=organ |
| `chip` | lead=organ, bass=stab, pad=bell |
| `808` | kick/snare/hat/clap → 808 samples |

### Built-in presets

`pluck` `reese` `sub` `stab` `softpad` `brightlead` `bell` `organ`
`kick808` `snare808` `hat808` `clap808`

### Built-in samples

`808kick` `808snare` `808hat` `808clap`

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
} from "smallbang";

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
LANGUAGE_CATALOG.instrumentParams // ["cutoff","resonance","attack","decay","sustain","release","octave","delay","reverb","pan"]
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
| `packages/smallbang/src/index.ts` | public API entry point |
| `apps/playground/` | Vite browser editor + player |
| `docs/language-reference.md` | exhaustive language spec |
| `docs/language-tutorial.md` | guided introduction to the language |
