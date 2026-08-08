import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Bundles the engine's AudioWorklet processor into apps/playground/public/track-synth.js,
// loaded at runtime via addWorkletModule() with a base-aware URL (see workletEngine.ts) —
// not a hardcoded "/track-synth.js", since the deployed base varies (local dev vs. the
// nested /smallbang/play/ GitHub Pages path).
export default defineConfig({
  build: {
    outDir: "public",
    emptyOutDir: false,
    lib: {
      entry: fileURLToPath(new URL("../../packages/smallbang/src/worklet/synthProcessor.ts", import.meta.url)),
      formats: ["es"],
      fileName: () => "track-synth.js",
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
