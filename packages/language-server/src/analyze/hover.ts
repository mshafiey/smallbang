import { LANGUAGE_CATALOG } from "smallbang";
import { lineAt, tokenAt, type TokenSpan } from "./positions";

export interface Range { startLine: number; startCol: number; endLine: number; endCol: number }
export interface LspHover { contents: string; range?: Range }

export function hover(text: string, line: number, col: number): LspHover | null {
  const t: TokenSpan | null = tokenAt(lineAt(text, line), col);
  if (!t) return null;
  const c = LANGUAGE_CATALOG;
  const tok = t.token;
  const range = { startLine: line, startCol: t.startCol, endLine: line, endCol: t.endCol };
  const param = c.instrumentParams.find((p) => p.name === tok.toLowerCase());
  if (param) return { contents: `${param.name} (${param.unit})`, range };
  if (c.presets.includes(tok.toLowerCase())) return { contents: `preset: ${tok}`, range };
  if (Object.prototype.hasOwnProperty.call(c.kits, tok.toLowerCase())) return { contents: `kit: ${tok}`, range };
  if (c.samples.includes(tok.toLowerCase())) return { contents: `sample: ${tok}`, range };
  const lane = c.lanes.find((l) => l.keyword === tok);
  if (lane) return { contents: lane.syntax, range };
  const pack = c.samplePack.find((p) => p.keyword === tok);
  if (pack) return { contents: pack.syntax, range };
  const proj = c.projectKeywords.find((p) => p.keyword === tok);
  if (proj) return { contents: proj.syntax, range };
  const alias = c.autoAliases.find((a) => a.name === tok);
  if (alias) return { contents: `auto ${tok} -> cc${alias.cc}${alias.param ? ` (${alias.param})` : ""}`, range };
  if (c.header.includes(tok)) return { contents: `header: ${tok}`, range };
  return null;
}
