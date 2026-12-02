// packages/language-server/src/analyze/outline.ts
import { parseTrack } from "smallbang-sound-engine";

export interface LspSymbol { name: string; kind: "section" | "instrument" | "track"; line: number } // 0-based

export function outline(text: string): LspSymbol[] {
  const { ir } = parseTrack(text, { source: true });
  if (!ir) return [];
  const syms: LspSymbol[] = [];
  for (const [name, spec] of Object.entries(ir.instruments)) {
    if (spec.loc) syms.push({ name, kind: "instrument", line: spec.loc.line - 1 });
  }
  for (const sec of ir.sections) {
    if (sec.loc) syms.push({ name: sec.name, kind: "section", line: sec.loc.line - 1 });
    for (const t of sec.tracks) {
      if (t.loc) syms.push({ name: t.name, kind: "track", line: t.loc.line - 1 });
    }
  }
  return syms.sort((a, b) => a.line - b.line);
}
