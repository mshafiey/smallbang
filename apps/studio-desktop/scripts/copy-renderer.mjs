// Copy the built apps/studio renderer into this package so electron-builder can bundle it.
import { rm, cp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "..", "studio-harness", "dist");
const dest = join(here, "..", "renderer");
await rm(dest, { recursive: true, force: true });
await cp(src, dest, { recursive: true });
console.log(`copied renderer → ${dest}`);
