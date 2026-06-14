import { build } from "esbuild";
const common = { bundle: true, platform: "node", target: "node18", format: "cjs", external: ["electron"] };
// Output .cjs so Node/Electron load these as CommonJS regardless of the package's "type": "module".
await build({ ...common, entryPoints: ["electron/main.ts"], outfile: "dist-electron/main.cjs" });
await build({ ...common, entryPoints: ["electron/preload.ts"], outfile: "dist-electron/preload.cjs" });
console.log("bundled dist-electron/{main,preload}.cjs");
