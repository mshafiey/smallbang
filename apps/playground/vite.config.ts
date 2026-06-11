/// <reference types="vitest" />
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Examples live in the engine package, outside this app's root; allow Vite to read them.
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  // "/" for local dev; the Pages build sets PLAYGROUND_BASE=/smallbang/play/.
  base: process.env.PLAYGROUND_BASE ?? "/",
  build: { target: "es2022" },
  server: { fs: { allow: [repoRoot] } },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
