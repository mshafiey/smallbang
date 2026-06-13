// packages/vscode-extension/esbuild.mjs
import { build } from "esbuild";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
// Entry = the E3 server's bin (it calls startServer()). Bundle EVERYTHING (smallbang TS engine +
// vscode-languageserver) into one CJS file Node can run standalone. esbuild compiles the .ts deps.
// Entry targets the language-server's src/bin/server.ts directly. This works because
// @track/language-server has no `exports` map and the workspace source is present at build time;
// the resulting bundle is self-contained, so the packaged .vsix needs no workspace symlink at
// runtime. If @track/language-server ever adds an `exports` map, switch this to a built
// dist/bin/server.js plus a `./bin` export.
const entry = require.resolve("@track/language-server/src/bin/server.ts");
await build({
  entryPoints: [entry],
  outfile: "dist/server.js",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node18",
  // vscode-languageserver pulls no node built-ins we must externalize; bundle all.
});
console.log("bundled dist/server.js");
