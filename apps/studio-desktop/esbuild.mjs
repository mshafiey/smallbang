import { build } from "esbuild";
const common = { bundle: true, platform: "node", target: "node18", format: "cjs", external: ["electron"] };
await build({ ...common, entryPoints: ["electron/main.ts"], outfile: "dist-electron/main.js" });
await build({ ...common, entryPoints: ["electron/preload.ts"], outfile: "dist-electron/preload.js" });
console.log("bundled dist-electron/{main,preload}.js");
