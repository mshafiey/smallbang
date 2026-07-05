// Render the owned vox.track to vox.wav (16-bit mono) — no third-party audio.
// From the smallbang repo root:
//   npm run build:lib -w smallbang     # once, produces packages/smallbang/dist
//   node examples/timeline/build-clip.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { renderTrackToWav } from "../../packages/smallbang/dist/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const track = readFileSync(join(here, "vox.track"), "utf8");
const wav = await renderTrackToWav(track); // Uint8Array, 16-bit mono WAV bytes
writeFileSync(join(here, "vox.wav"), wav);
console.log(`wrote vox.wav (${wav.length} bytes)`);
