// packages/language-server/src/index.ts
export { diagnostics } from "./analyze/diagnostics";
export { completions } from "./analyze/completions";
export { hover } from "./analyze/hover";
export { outline } from "./analyze/outline";
export type { LspDiagnostic, Range } from "./analyze/diagnostics";
export type { LspCompletion } from "./analyze/completions";
export type { LspHover } from "./analyze/hover";
export type { LspSymbol } from "./analyze/outline";
export { startServer } from "./server";
