import { defineConfig } from "vite";
import dts from "vite-plugin-dts";

// Library build: bundles the public API (src/index.ts) to ESM + emits .d.ts into dist/.
// Separate from vite.config.ts (which is the app build + the Vitest config).
export default defineConfig({
  plugins: [
    dts({
      include: ["src"],
      exclude: ["src/**/*.test.ts", "src/web/**"],
    }),
  ],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    lib: {
      entry: "src/index.ts",
      formats: ["es"],
      fileName: () => "index.js",
    },
  },
});
