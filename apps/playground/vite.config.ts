/// <reference types="vitest" />
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Examples live in the engine package, outside this app's root; allow Vite to read them.
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  // "/" for local dev; CI overrides via PLAYGROUND_BASE=/smallbang/play/ to nest the built
  // playground under the unified GitHub Pages site (see deploy-website.yml).
  base: process.env.PLAYGROUND_BASE ?? "/",
  build: { target: "es2022" },
  // In this monorepo, resolve the engine ("smallbang-sound-engine") to its TypeScript source, not its built dist/.
  resolve: { conditions: ["smallbang-source"] },
  server: { fs: { allow: [repoRoot] } },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
