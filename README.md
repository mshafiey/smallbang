▶ **[Try it live](https://mshafiey.github.io/smallbang/play/)**

<p align="center">
  <img src="docs/assets/smallbang-logo.png" alt="smallBANG" width="220">
</p>

# smallBANG — the `.track` music engine

**Write music as plain text. Press play.**

> **Beta · v1.0.0** — the language and engine are feature-complete and stable; we're
> gathering feedback before the final 1.0 stamp.

`.track` is a tiny, human-readable language for making music — simple enough for a
10-year-old, expressive enough to rival live-coding systems. smallBANG is its engine:
a zero-dependency TypeScript library that parses `.track` text and renders it to audio,
both live in the browser (AudioWorklet) and offline (WAV), with byte-identical,
seed-deterministic output.

```
bpm 124
scale A minor

inst lead = preset supersaw reverb 0.3
inst bass = preset sub glide 0.06

kick  x...x...x...x...
hat   spread 11
bass  1 _ _ . 5 _ _ . 6 _ _ . 4 _ _ .
lead  1+3+5 . . . 4+6+8 . . . 5+7+9 . . . 1+3+5 . . . arp up
```

That's a real song. Paste it into the playground and press ▶.

## What's in this repo

| Path | What it is |
|---|---|
| [`packages/smallbang`](packages/smallbang) | The engine: parser → IR → timeline → pure-TS DSP → WAV/worklet |
| [`packages/studio`](packages/studio) | The visual editor core — sync engine + step-grid / piano-roll / inspector / mixer / arrangement panel logic (framework-free TS) |
| [`packages/language-server`](packages/language-server) | The `.track` LSP — diagnostics, completions, hover, outline |
| [`packages/vscode-extension`](packages/vscode-extension) | The VS Code extension: language support **and** the Studio panel (open `.track`/`.sb`, play, export WAV) |
| [`apps/playground`](apps/playground) | The browser playground — live editing, multi-file workspace, WAV export |
| [`apps/studio-harness`](apps/studio-harness) | Browser dev harness for the Studio panels (no install; mock host) |
| [`apps/website`](apps/website) | The project website (English / فارسی) |
| [`examples/`](examples) | Runnable `.track`/`.sb` example songs and multi-layer projects |
| [`docs/language-tutorial.md`](docs/language-tutorial.md) | Learn the language from zero — kid-friendly |
| [`docs/language-reference.md`](docs/language-reference.md) | The exhaustive spec, verified against the parser by tests |
| [`docs/engine.md`](docs/engine.md) | The smallBANG engine: install, the headless API, live playback, projects, MIDI |
| [`docs/learn/`](docs/learn) | A 15-lesson sound & music curriculum for beginners |
| [`ai-skills/`](ai-skills) | Skills that teach AI assistants (Claude, Cursor) to write `.track` |

## Quick start

```bash
npm install
npm run dev      # opens the playground — edit text, hear it live
npm test         # full test suite
npm run build    # build everything
```

Working on the **VS Code extension**? Build it and press <kbd>F5</kbd> to launch an Extension
Development Host, or package a `.vsix`:

```bash
npm run build -w smallbang-track     # bundle the extension, then F5 to debug
npm run package -w smallbang-track   # produce an installable .vsix
```

## The language in one screen

Rows say *when*; names pick the *sound*: `kick x...x...x...x...` is a four-on-the-floor.
Notes (`C4`), scale degrees (`1 3 5`), chords (`1+3+5`), velocities (`o x X`), holds that
really sustain (`_`), Euclidean rhythms (`spread 5`), rolls (`x*3`), seeded randomness
(`[1|5]`, `x?`), slides (`glide`, or per-note `E4->G4`), 27 instrument parameters from
`unison` to `crush`, mix buses (`fx delay sync 3`), sidechain (`duck 0.7`), and section
fades — all plain text, all deterministic under a `seed`. Beyond synths you can play
**sampled instruments** (`inst vln = sample "violin"` — multi-velocity, round-robin packs),
and stack whole songs and audio clips into **multi-layer projects** (`.sb`, `layer`/`mix`/`master`)
with a visual timeline editor (open a `.sb`/`.track` file and run **smallBANG: Open Studio**).
See the [tutorial](docs/language-tutorial.md), [examples/](examples), and the language
reference's [§17 Projects & the Timeline](docs/language-reference.md#17-projects--the-timeline).

## Contributing

Issues and pull requests are welcome. The test suite is the contract: `npm test` must stay
green, and every code example in the reference and tutorial is parsed by CI — docs cannot
drift from the parser.

## About

smallBANG is built and maintained by Mohsen Shafiey. It exists because music-making
software shouldn't require a DAW's learning curve to get a sound out of your head and
into the world — `.track` is meant to be readable by a 10-year-old on day one.

Questions, feedback, or want to get involved? **hello@smallbang.dev**

## License

[MIT](LICENSE)
