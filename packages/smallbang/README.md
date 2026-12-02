# smallBANG

> *Let's create a Big Bang together.*

The `.track` sound engine: parse `.track` text, render to WAV/samples (headless, deterministic),
and play live in the browser via an AudioWorklet. Pure TypeScript, no audio-hardware dependency.

> **smallBANG** is the engine/library; **`.track`** is the language it plays.

## Install
```sh
npm install smallbang-sound-engine
```

## Quick start (Node)
```js
import { writeFileSync } from "node:fs";
import { parseTrack, renderSongToWav } from "smallbang-sound-engine";

const { ir, errors } = parseTrack(trackSource);
if (errors.length) throw new Error(errors[0].message);
writeFileSync("song.wav", renderSongToWav(ir, { sampleRate: 44100 }));
```

## Live playback (browser)
The AudioWorklet processor ships as one self-contained file, `smallbang-sound-engine/worklet`.
Serve it as a URL and pass that URL to the engine. With Vite:
```js
import { WorkletEngine } from "smallbang-sound-engine/web";
import workletUrl from "smallbang-sound-engine/worklet?url";

const engine = await WorkletEngine.create(workletUrl);
engine.load(parseTrack(trackSource).ir); // parseTrack comes from "smallbang-sound-engine"
await engine.play();
```

## Entry points
- `smallbang-sound-engine` — headless API: `parseTrack`, `resolveSong`, `renderSongToWav`,
  `renderSongToSamples`, `renderTrackToWav`, IR types, catalog/presets/kits.
- `smallbang-sound-engine/web` — `WorkletEngine` for live browser playback.
- `smallbang-sound-engine/worklet` — the AudioWorklet processor source (bundle it for live playback).

## Scripts
- `npm test` — run the unit tests.
- `npm run build:lib` — build `dist/` (ESM + `.d.ts`) for publishing.
- `npm pack` — build and create the tarball that `npm publish` would upload.

Inside this monorepo, other packages import the TypeScript source directly through the
`smallbang-source` export condition, so they do not need a build of `dist/` first.
