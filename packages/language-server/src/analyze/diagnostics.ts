import { parseTrack } from "smallbang-sound-engine";
import { lineAt, type Range } from "./positions";

export interface LspDiagnostic { range: Range; message: string; severity: "error" }

export function diagnostics(text: string): LspDiagnostic[] {
  const { errors } = parseTrack(text);
  return errors.map((e) => {
    const ln = e.line - 1; // ParseError.line is 1-based
    const len = lineAt(text, ln).length;
    return { range: { startLine: ln, startCol: 0, endLine: ln, endCol: len }, message: e.message, severity: "error" as const };
  });
}
