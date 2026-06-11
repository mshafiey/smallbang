# smallBANG

> *Let's create a Big Bang together.*

The `.track` sound engine: parse `.track` text, render to WAV/samples (headless, deterministic),
and play live in the browser via an AudioWorklet. Pure TypeScript, no audio-hardware dependency.

> **smallBANG** is the engine/library; **`.track`** is the language it plays.

## Entry points
- `smallbang` — headless API: `parseTrack`, `resolveSong`, `renderSongToWav`,
  `renderSongToSamples`, `renderTrackToWav`, IR types, catalog/presets/kits.
- `smallbang/web` — `WorkletEngine` for live browser playback.
- `smallbang/worklet` — the AudioWorklet processor source (bundle it for live playback).

## Scripts
- `npm test` — run the unit tests.
- `npm run build:lib` — build `dist/` (ESM + `.d.ts`) for publishing.
