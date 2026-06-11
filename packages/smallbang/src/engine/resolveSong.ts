import { parseTrack } from "../parser/parser";
import type { ParseError } from "../parser/errors";
import type { SongIR, InstrumentSpec, Section } from "../ir/types";

export type Resolver = (name: string) => Promise<string | null>;

export interface ResolveResult {
  ir: SongIR | null;
  errors: ParseError[];
  notices: string[];
}

const MAX_DEPTH = 16;

// Resolve a song's `use "…"` imports, merging each module's instruments AND sections
// UNDER the local ones (local wins). `resolve` turns a module name into its text (or null).
export async function resolveSong(
  text: string,
  resolve: Resolver,
  seen: string[] = [],
): Promise<ResolveResult> {
  const { ir, errors, imports, arrangeLine } = parseTrack(text);
  if (!ir) return { ir: null, errors, notices: [] };

  const notices: string[] = [];
  const importedInstruments: Record<string, InstrumentSpec> = {};
  const instrumentFrom: Record<string, string> = {};
  const importedSections: Record<string, Section> = {};
  const importedSectionOrder: string[] = [];
  const sectionFrom: Record<string, string> = {};

  for (const { name, line } of imports) {
    if (seen.includes(name)) {
      return { ir: null, errors: [{ line, message: `Circular import of "${name}"` }], notices: [] };
    }
    if (seen.length >= MAX_DEPTH) {
      return { ir: null, errors: [{ line, message: `Import nesting too deep` }], notices: [] };
    }
    const moduleText = await resolve(name);
    if (moduleText == null) {
      return { ir: null, errors: [{ line, message: `Unknown module "${name}"` }], notices: [] };
    }
    const sub = await resolveSong(moduleText, resolve, [...seen, name]);
    if (!sub.ir) {
      return {
        ir: null,
        errors: sub.errors.map((e) => ({ line, message: `in module "${name}": ${e.message}` })),
        notices: [],
      };
    }
    for (const [instName, spec] of Object.entries(sub.ir.instruments)) {
      importedInstruments[instName] = spec;
      instrumentFrom[instName] = name;
    }
    for (const s of sub.ir.sections) {
      if (!(s.name in importedSections)) importedSectionOrder.push(s.name);
      importedSections[s.name] = s;
      sectionFrom[s.name] = name;
    }
    notices.push(...sub.notices);
  }

  // Override notices: local definitions that shadow imported ones.
  for (const localName of Object.keys(ir.instruments)) {
    if (localName in importedInstruments) {
      notices.push(`"${localName}" uses your local definition (overrides the one from "${instrumentFrom[localName]}")`);
    }
  }
  const localSectionNames = new Set(ir.sections.map((s) => s.name));
  for (const s of ir.sections) {
    if (s.name in importedSections) {
      notices.push(`section "${s.name}" uses your local definition (overrides the one from "${sectionFrom[s.name]}")`);
    }
  }

  const mergedInstruments = { ...importedInstruments, ...ir.instruments };
  const mergedSections: Section[] = [
    ...ir.sections,
    ...importedSectionOrder.filter((n) => !localSectionNames.has(n)).map((n) => importedSections[n]),
  ];

  // Cross-file validation, now that all sections are known.
  const postErrors: ParseError[] = [];
  const sectionNames = new Set(mergedSections.map((s) => s.name));
  for (const name of ir.arrange) {
    if (!sectionNames.has(name)) {
      postErrors.push({ line: arrangeLine, message: `arrange refers to unknown section "${name}"` });
    }
  }
  // Only the top-level song must be playable; imported modules may be instrument-only.
  if (seen.length === 0 && !mergedSections.some((s) => s.tracks.length > 0)) {
    postErrors.push({ line: 0, message: "Song has no tracks to play" });
  }
  if (postErrors.length > 0) return { ir: null, errors: postErrors, notices: [] };

  return {
    ir: { ...ir, instruments: mergedInstruments, sections: mergedSections },
    errors: [],
    notices,
  };
}
