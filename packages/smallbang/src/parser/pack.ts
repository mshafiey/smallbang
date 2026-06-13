import type { PackSpec, ArticulationSpec, ZoneSpec } from "../ir/types";
import type { ParseError } from "./errors";
import type { SourceSpan } from "./source";
import { noteToMidi } from "../engine/notes";
import { leadingWs, tokenColumns } from "./source";

// The pack-grammar keywords, in source order. Exported so the catalog derives its
// `samplePack` entries from the same list the parser recognises (drift-guarded in catalog.test.ts).
export const PACK_KEYWORDS = ["sample", "art", "zone", "release", "amp"] as const;

const NOTE = "[A-Ga-g](?:#|b)?-?\\d";
const ZONE_RE = new RegExp(`^zone\\s+(${NOTE})-(${NOTE})\\s+v(\\d+)-(\\d+)\\s+"([^"]+)"\\s+root\\s+(${NOTE})(?:\\s+loop\\s+(\\d+)\\s+(\\d+))?(?:\\s+rr\\s+(\\d+))?\\s*$`);

// Whole-content span of a raw line (leading whitespace dropped, to end of line).
function lineSpan(raw: string, line: number): SourceSpan {
  return { line, startCol: leadingWs(raw), endCol: raw.length };
}

export function parsePack(text: string, opts?: { source?: boolean }): { spec?: PackSpec; errors: ParseError[] } {
  const lines = text.split(/\r?\n/);
  const source = opts?.source === true;
  const errors: ParseError[] = [];
  let name = "";
  let nameLoc: SourceSpan | undefined;
  const arts: ArticulationSpec[] = [];
  let releaseFile: string | undefined;
  let amp: PackSpec["amp"];
  const ensureArt = (): ArticulationSpec => {
    if (arts.length === 0) arts.push({ name: "default", zones: [] });
    return arts[arts.length - 1];
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const t = raw.trim();
    const line = i + 1;
    if (t === "" || t.startsWith("#")) continue;
    if (/^sample\s+/.test(t)) {
      name = t.split(/\s+/)[1] ?? "";
      if (source) nameLoc = lineSpan(raw, line);
      continue;
    }
    const am = /^art\s+(\w+)(?:\s+key\s+(\S+))?\s*$/.exec(t);
    if (am) {
      const art: ArticulationSpec = { name: am[1], zones: [] };
      if (am[2]) {
        try { art.keyswitch = noteToMidi(am[2]); } catch { errors.push({ line, message: `bad keyswitch note "${am[2]}"` }); }
      }
      if (source) {
        art.loc = lineSpan(raw, line);
        if (am[2]) {
          const cols = tokenColumns(raw);
          const keyIdx = cols.findIndex((c) => c.token === "key");
          const ksTok = keyIdx >= 0 ? cols[keyIdx + 1] : undefined;
          if (ksTok) art.keyswitchLoc = { line, startCol: ksTok.startCol, endCol: ksTok.endCol };
        }
      }
      arts.push(art); continue;
    }
    if (t.startsWith("zone")) {
      const m = ZONE_RE.exec(t);
      if (!m) { errors.push({ line, message: `malformed zone: "${t}"` }); continue; }
      let z: ZoneSpec;
      try {
        z = { noteLow: noteToMidi(m[1]), noteHigh: noteToMidi(m[2]), velLow: Number(m[3]), velHigh: Number(m[4]), file: m[5], rootNote: noteToMidi(m[6]) };
      } catch { errors.push({ line, message: `bad note in zone: "${t}"` }); continue; }
      if (m[7]) { z.loopStart = Number(m[7]); z.loopEnd = Number(m[8]); }
      if (m[9]) z.roundRobin = Number(m[9]);
      if (source) z.loc = lineSpan(raw, line);
      ensureArt().zones.push(z); continue;
    }
    const rm = /^release\s+"([^"]+)"\s*$/.exec(t);
    if (rm) { releaseFile = rm[1]; continue; }
    const ampM = /^amp\s+adsr\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s*$/.exec(t);
    if (ampM) {
      const [a, d, s, r] = ampM.slice(1, 5).map(Number);
      if ([a, d, s, r].some(Number.isNaN)) errors.push({ line, message: `amp adsr needs 4 numbers` });
      else amp = { attack: a, decay: d, sustain: s, release: r };
      continue;
    }
    errors.push({ line, message: `Could not understand pack line: "${t}"` });
  }
  if (!name) errors.push({ line: 1, message: `pack needs a "sample NAME" line` });
  if (errors.length > 0) return { spec: undefined, errors };
  const spec: PackSpec = { name, articulations: arts, releaseFile, amp };
  if (source && nameLoc) spec.loc = nameLoc;
  return { spec, errors: [] };
}
