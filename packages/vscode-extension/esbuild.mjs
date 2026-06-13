// packages/vscode-extension/esbuild.mjs
import { build } from "esbuild";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
// Entry = the E3 server's bin (it calls startServer()). Bundle EVERYTHING (smallbang TS engine +
// vscode-languageserver) into one CJS file Node can run standalone. esbuild compiles the .ts deps.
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
