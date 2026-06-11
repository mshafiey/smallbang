import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Bundles the engine's AudioWorklet processor into apps/playground/public/track-synth.js,
// loaded at runtime via audioWorklet.addModule("/track-synth.js").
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
