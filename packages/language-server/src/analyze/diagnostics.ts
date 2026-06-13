import { parseTrack } from "smallbang";
import { lineAt } from "./positions";

export interface Range { startLine: number; startCol: number; endLine: number; endCol: number }
export interface LspDiagnostic { range: Range; message: string; severity: "error" }

export function diagnostics(text: string): LspDiagnostic[] {
  const { errors } = parseTrack(text);
  return errors.map((e) => {
    const ln = e.line - 1; // ParseError.line is 1-based
    const len = lineAt(text, ln).length;
    return { range: { startLine: ln, startCol: 0, endLine: ln, endCol: len }, message: e.message, severity: "error" as const };
  });
}
