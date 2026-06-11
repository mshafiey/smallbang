// Render examples/demo-complex.track to examples/demo-node.wav using the built library.
// Usage: npm run build:lib && node scripts/render-demo.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { renderTrackToWav } from "../dist/index.js";

const text = readFileSync(new URL("../examples/demo-complex.track", import.meta.url), "utf8");
const bytes = await renderTrackToWav(text);
writeFileSync(new URL("../examples/demo-node.wav", import.meta.url), Buffer.from(bytes));
console.log(`Wrote examples/demo-node.wav (${bytes.length} bytes)`);
