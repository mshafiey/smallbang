import { build } from "esbuild";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const common = { bundle: true, platform: "node", format: "cjs", target: "node18" };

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

// 3) Webview bundles (browser context, not node). The audio script (bundles smallbang/web) and
//    the AudioWorklet processor as a standalone IIFE that calls registerProcessor on load.
const web = { bundle: true, platform: "browser", format: "iife", target: "es2020" };
await build({ ...web, entryPoints: ["src/webview/audio.ts"], outfile: "dist/webview/audio.js" });
await build({ ...web, entryPoints: [require.resolve("smallbang/worklet")], outfile: "dist/webview/track-synth.js" });

console.log("bundled dist/server.js + dist/extension.js + dist/webview/{audio,track-synth}.js");
