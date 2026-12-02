import { defineConfig } from "vite";
import dts from "vite-plugin-dts";
import { existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

// .d.ts files keep the source's extensionless relative imports ("./parser"). TypeScript projects
// using "moduleResolution": "node16"/"nodenext" reject those, so add the ".js" (or "/index.js")
// suffix that matches the source file.
function addJsExtensions(filePath: string, content: string): string {
  const srcDir = join(root, "src", dirname(relative(join(root, "dist"), filePath)));
  return content.replace(/(from\s+|import\()(["'])(\.{1,2}\/[^"']*)\2/g, (all, pre, q, spec) => {
    if (/\.(js|mjs|cjs|json)$/.test(spec)) return all;
    const base = resolve(srcDir, spec);
    const fixed = existsSync(base + ".ts") ? spec + ".js" : existsSync(join(base, "index.ts")) ? spec + "/index.js" : spec;
    return pre + q + fixed + q;
  });
}

// Library build for npm. "build:lib" runs it twice:
//   1) default mode    -> dist/index.js + dist/web.js (+ shared chunks) and all .d.ts files
//   2) --mode worklet  -> dist/worklet.js, ONE self-contained file. An AudioWorklet module is
//                         loaded by URL (audioWorklet.addModule), so it cannot import chunks.
// Not minified, so stack traces in user apps stay readable (their bundler minifies anyway).
// Separate from vite.config.ts (which is the Vitest config).
export default defineConfig(({ mode }) => {
  const worklet = mode === "worklet";
  return {
    plugins: worklet ? [] : [
          dts({
            include: ["src"],
            exclude: ["src/**/*.test.ts"],
            beforeWriteFile: (filePath, content) => ({ filePath, content: addJsExtensions(filePath, content) }),
          }),
        ],
    build: {
      outDir: "dist",
      emptyOutDir: !worklet,
      target: "es2020",
      minify: false,
      lib: worklet
        ? { entry: "src/worklet/synthProcessor.ts", formats: ["es"], fileName: () => "worklet.js" }
        : { entry: { index: "src/index.ts", web: "src/web.ts" }, formats: ["es"] },
      rollupOptions: worklet ? { output: { inlineDynamicImports: true } } : {},
    },
  };
});
