import { build } from "esbuild";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
// "smallbang-source": resolve the engine package to its TypeScript source, not its built dist/.
const conditions = ["smallbang-source"];
const common = { bundle: true, platform: "node", format: "cjs", target: "node18", conditions };

// 1) The LSP server. Entry = the E3 server's bin (it calls startServer()). Bundle EVERYTHING
//    (smallbang TS engine + vscode-languageserver) into one standalone CJS file Node can run.
//    The entry targets the language-server's src/bin/server.ts directly: that package has no
//    `exports` map and the workspace source is present at build time, and the resulting bundle is
//    self-contained (so a packaged .vsix needs no workspace symlink at runtime). If that package
//    ever adds an `exports` map, switch this to a built dist/bin/server.js plus a `./bin` export.
const serverEntry = require.resolve("@track/language-server/src/bin/server.ts");
await build({ ...common, entryPoints: [serverEntry], outfile: "dist/server.js" });

// 2) The extension entry. Bundle extension.ts + vscode-languageclient into a self-contained CJS
//    module so the packaged .vsix carries no node_modules. `vscode` is an ambient module provided
//    by the editor host at runtime → must stay external.
await build({ ...common, entryPoints: ["src/extension.ts"], outfile: "dist/extension.js", external: ["vscode"] });

// 3) Webview bundles (browser context, not node). The studio UI — fed as a relative FILE PATH
//    (not "@track/studio/webview") so esbuild bypasses the package `exports` map — bundles
//    mountStudio + smallbang/web; its `import "./theme.css"` emits a sibling dist/webview/studio.css.
//    Plus the AudioWorklet processor IIFE.
const web = { bundle: true, platform: "browser", format: "iife", target: "es2020", conditions };
// Node's require.resolve ignores custom conditions, so locate the worklet source from the package root.
const workletEntry = path.join(path.dirname(require.resolve("smallbang-sound-engine/package.json")), "src/worklet/synthProcessor.ts");
await build({ ...web, entryPoints: ["../studio/src/webview/studioEntry.ts"], outfile: "dist/webview/studio.js", loader: { ".css": "css" } });
await build({ ...web, entryPoints: [workletEntry], outfile: "dist/webview/track-synth.js" });

console.log("bundled dist/server.js + dist/extension.js + dist/webview/{studio,track-synth}.js");
