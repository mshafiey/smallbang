import { LANGUAGE_CATALOG } from "smallbang-sound-engine";
import { lineAt, classifyContext } from "./positions";

export interface LspCompletion { label: string; kind: "keyword" | "param" | "preset" | "kit" | "sample" | "scale" | "value"; detail?: string }

export function completions(text: string, line: number, col: number): LspCompletion[] {
  const ctx = classifyContext(lineAt(text, line), col);
  const c = LANGUAGE_CATALOG;
  switch (ctx.kind) {
    case "lineStart": {
      const kw = [
        ...c.header, "inst", "use", "arrange", "scale",
        ...c.lanes.map((l) => l.keyword), ...c.projectKeywords.map((p) => p.keyword), ...c.samplePack.map((p) => p.keyword),
      ];
      return [...new Set(kw)].map((label) => ({ label, kind: "keyword" as const }));
    }
    case "preset": return c.presets.map((label) => ({ label, kind: "preset" as const }));
    case "sample": return c.samples.map((label) => ({ label, kind: "sample" as const }));
    case "kit": return Object.keys(c.kits).map((label) => ({ label, kind: "kit" as const }));
    case "scaleFlavour": return c.scaleFlavours.map((label) => ({ label, kind: "scale" as const }));
    case "param": return c.instrumentParams.map((p) => ({ label: p.name, kind: "param" as const, detail: p.unit }));
    case "autoTarget": return [
      ...c.autoAliases.map((a) => ({ label: a.name, kind: "value" as const, detail: a.param ? `cc${a.cc} (${a.param})` : `cc${a.cc}` })),
      { label: "ccN", kind: "value" as const, detail: "raw controller (replace N with 0-127)" },
    ];
    default: return [];
  }
}
