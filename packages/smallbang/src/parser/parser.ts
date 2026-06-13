import type { SongIR, Section, InstrumentSpec, FxConfig } from "../ir/types";
import type { SourceCtx } from "./source";
import { DEFAULTS } from "../ir/defaults";
import { parseRow } from "./row";
import { parseInstrument } from "./instrument";
import { KITS, PRESETS } from "../sounds/presets";
import type { ParseError, ParseResult } from "./errors";
import { type Scale, DEFAULT_SCALE, SCALE_FLAVOURS, makeScale } from "../engine/notes";
import { readBlocks } from "./blocks";
import { parseLanes } from "./lanes";
import { leadingWs, tokenColumns } from "./source";
import type { SourceSpan } from "./source";

export type { ParseError, ParseResult } from "./errors";

// Canonical header vocabulary — the regex is built from it, so the exported list and the
// parser's actual behavior cannot drift apart (the catalog derives from this).
export const HEADER_KEYWORDS = ["bpm", "beats", "steps", "swing", "master", "seed", "humanize"] as const;
const HEADER_RE = new RegExp(`^(${HEADER_KEYWORDS.join("|")})\\s+(\\S+)\\s*$`);
// Section header: name, optional xN repeat, optional `fade in|out` (which must follow the repeat).
const SECTION_RE = /^\[(\w+)(?:\s+x(\d+))?(?:\s+fade\s+(in|out))?\]\s*$/;
const ARRANGE_RE = /^arrange\s+(.+)$/;
const ROW_RE = /^(\w+)\s+(.+)$/;
const SCALE_LINE_RE = /^scale\b/;
const SCALE_RE = /^scale\s+(\S+)\s+(\w+)(?:\s+(-?\d+))?\s*$/;
const ROOT_RE = /^[A-Ga-g](#|b)?$/;

function isComment(line: string): boolean {
  return line.trim().startsWith("#");
}

// fx buses and the numeric keys each accepts. The parser derives its validation from this table,
// so the IR shape (FxConfig) and the accepted grammar cannot drift.
const FX_BUSES: Record<string, readonly string[]> = {
  delay: ["time", "sync", "feedback", "wet"],
  reverb: ["room", "damp", "wet"],
  master: ["compress"],
};

export function parseTrack(text: string, opts?: { source?: boolean }): ParseResult {
  const lines = text.split(/\r?\n/);
  const src: SourceCtx | undefined = opts?.source ? { lines } : undefined;
  const errors: ParseError[] = [];

  // Pass 1: header values (apply globally regardless of position).
  const header = { ...DEFAULTS } as {
    bpm: number; beats: number; steps: number; swing: number; master: number; seed: number; humanize: number;
  };
  const headerLocs: Record<string, SourceSpan> | undefined = src ? {} : undefined;
  lines.forEach((raw, i) => {
    if (isComment(raw) || raw.trim() === "") return;
    const m = HEADER_RE.exec(raw.trim());
    if (!m) return;
    const value = Number(m[2]);
    if (Number.isNaN(value)) {
      errors.push({ line: i + 1, message: `"${m[1]}" needs a number, got "${m[2]}"` });
      return;
    }
    (header as Record<string, number>)[m[1]] = value;
    if (headerLocs) {
      // Value = second token on the raw line (headers sit at column 0 in valid songs).
      const valTok = tokenColumns(raw)[1];
      if (valTok) headerLocs[m[1]] = { line: i + 1, startCol: valTok.startCol, endCol: valTok.endCol };
    }
  });

  // Scale resolution (last-wins, validated here so errors are collected before the early return).
  let scale: Scale = DEFAULT_SCALE;
  let scaleDesc: { root: string; flavour: string; baseOctave: number } | undefined;
  let scaleLoc: SourceSpan | undefined;
  lines.forEach((raw, i) => {
    const trimmed = raw.trim();
    if (!SCALE_LINE_RE.test(trimmed)) return;
    const m = SCALE_RE.exec(trimmed);
    if (!m) {
      errors.push({ line: i + 1, message: `malformed scale line: "${trimmed}"` });
      return;
    }
    const root = m[1], flavour = m[2], baseOctave = m[3] ? parseInt(m[3], 10) : 3;
    if (!ROOT_RE.test(root)) {
      errors.push({ line: i + 1, message: `scale root must be a note letter, got "${root}"` });
      return;
    }
    if (!SCALE_FLAVOURS[flavour]) {
      errors.push({ line: i + 1, message: `unknown scale flavour "${flavour}"` });
      return;
    }
    scale = makeScale(root, flavour, baseOctave);
    scaleDesc = { root, flavour, baseOctave };
    if (src) scaleLoc = { line: i + 1, startCol: leadingWs(raw), endCol: raw.length };
  });

  // fx pass: top-level mix-bus config, position-independent like headers. Lines deep-merge over
  // earlier ones per bus, last-wins per KEY (e.g. `fx delay time 0.5` then `fx delay wet 0.2`
  // keeps both; `fx delay time 0.5` then `fx delay time 0.7` → 0.7). Result attached as ir.fx,
  // left undefined when no fx lines appear.
  let fx: FxConfig | undefined;
  const fxLocs: Record<string, SourceSpan> | undefined = src ? {} : undefined;
  lines.forEach((raw, i) => {
    const trimmed = raw.trim();
    if (isComment(raw) || trimmed === "") return;
    if (!/^fx\b/.test(trimmed)) return;
    const tokens = trimmed.split(/\s+/).slice(1); // drop the leading `fx`
    const bus = tokens[0];
    if (!bus) {
      errors.push({ line: i + 1, message: `fx line needs a bus (delay, reverb, or master)` });
      return;
    }
    const keys = FX_BUSES[bus];
    if (!keys) {
      errors.push({ line: i + 1, message: `unknown fx bus "${bus}" (expected delay, reverb, or master)` });
      return;
    }
    const pairs = tokens.slice(1);
    if (pairs.length % 2 !== 0) {
      errors.push({ line: i + 1, message: `fx ${bus} has a key with no value` });
      return;
    }
    const merged: Record<string, number> = { ...(fx?.[bus as keyof FxConfig] as Record<string, number> | undefined) };
    // Raw-line token columns: [fx, bus, key, val, key, val, ...]; pair k's value is at cols[2+k+1].
    const cols = fxLocs ? tokenColumns(raw) : undefined;
    let ok = true;
    for (let k = 0; k < pairs.length; k += 2) {
      const key = pairs[k];
      if (!keys.includes(key)) {
        errors.push({ line: i + 1, message: `unknown key "${key}" for fx ${bus} (expected ${keys.join(", ")})` });
        ok = false;
        break;
      }
      const value = Number(pairs[k + 1]);
      if (Number.isNaN(value)) {
        errors.push({ line: i + 1, message: `fx ${bus} ${key} needs a number, got "${pairs[k + 1]}"` });
        ok = false;
        break;
      }
      merged[key] = value;
      if (fxLocs && cols) {
        const valTok = cols[2 + k + 1];
        if (valTok) fxLocs[`${bus}.${key}`] = { line: i + 1, startCol: valTok.startCol, endCol: valTok.endCol };
      }
    }
    if (!ok) return;
    fx = { ...fx, [bus]: merged };
  });

  // Lane pass: indentation-delimited blocks (timeline/bend/auto/tempo). Position-independent like
  // fx; the block reader collects each opener at column 0 plus its indented body, and the lane
  // dispatch turns them into ir.lanes (left undefined when no blocks appear).
  const { blocks, consumedLines: consumedByBlocks } = readBlocks(text);
  const laneResult = parseLanes(blocks, scale, src);
  errors.push(...laneResult.errors);

  // Pass 2: all sections + arrange.
  const sections: Section[] = [];
  const explicitInstruments: Record<string, InstrumentSpec> = {};
  const kitInstruments: Record<string, InstrumentSpec> = {};
  const imports: { name: string; line: number }[] = [];
  let current: Section | null = null;
  let arrange: string[] = [];
  let arrangeLine = 0;
  let arrangeLoc: SourceSpan | undefined;
  let arrangeTokenLocs: SourceSpan[] | undefined;

  const startSection = (name: string, repeat: number, line: number, fade?: "in" | "out", raw?: string): void => {
    if (sections.some((s) => s.name === name)) {
      errors.push({ line, message: `Duplicate section name "${name}"` });
    }
    let loc: SourceSpan | undefined;
    if (src && raw) {
      const open = raw.indexOf("[");
      const close = raw.indexOf("]");
      if (open >= 0 && close >= 0) loc = { line, startCol: open, endCol: close + 1 };
    }
    current = { name, repeat, tracks: [], ...(fade ? { fade } : {}), ...(loc ? { loc } : {}) };
    sections.push(current);
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = i + 1;
    const trimmed = raw.trim();
    if (trimmed === "" || isComment(raw)) continue;
    if (HEADER_RE.test(trimmed)) continue;
    if (SCALE_LINE_RE.test(trimmed)) continue;
    if (/^fx\b/.test(trimmed)) continue; // handled in the fx pass above
    if (consumedByBlocks.has(i)) continue; // opener + body lines already handled by the lane pass

    if (/^inst\b/.test(trimmed)) {
      // Pass the RAW line so param-value columns map to the source file (inst lines sit at column
      // 0 in valid songs, so raw === trimmed, but use raw for correctness).
      const r = parseInstrument(raw, line, src ? { lineNo: line } : undefined);
      if (r.error) {
        errors.push(r.error);
      } else if (r.name && r.spec) {
        if (explicitInstruments[r.name]) {
          errors.push({ line, message: `Duplicate instrument "${r.name}"` });
        } else {
          explicitInstruments[r.name] = r.spec;
        }
      }
      continue;
    }

    if (/^use\b/.test(trimmed)) {
      const imp = /^use\s+"([^"]+)"\s*$/.exec(trimmed);
      if (imp) {
        imports.push({ name: imp[1], line });
        continue;
      }
      const km = /^use\s+kit\s+(\w+)\s*$/.exec(trimmed);
      if (!km) {
        errors.push({ line, message: `Expected: use kit <name> or use "<module>"` });
      } else {
        const kit = KITS[km[1].toLowerCase()];
        if (!kit) {
          errors.push({ line, message: `Unknown kit "${km[1]}"` });
        } else {
          for (const [track, presetName] of Object.entries(kit)) {
            kitInstruments[track] = { ...PRESETS[presetName] };
          }
        }
      }
      continue;
    }

    const sec = SECTION_RE.exec(trimmed);
    if (sec) {
      startSection(sec[1], sec[2] ? Number(sec[2]) : 1, line, sec[3] as "in" | "out" | undefined, raw);
      continue;
    }
    // A line that opens like a section header but didn't match → a specific, friendly error rather
    // than the generic "Could not understand" fall-through (e.g. `[a fade sideways]`).
    if (trimmed.startsWith("[")) {
      errors.push({ line, message: `malformed section header: "${trimmed}" (expected [name xN fade in|out])` });
      continue;
    }

    const arr = ARRANGE_RE.exec(trimmed);
    if (arr) {
      arrange = arr[1].trim().split(/\s+/).filter((n) => n.length > 0);
      arrangeLine = line;
      if (src) {
        // Arrange sits at column 0; whole-line span + one span per section name (drop `arrange`).
        arrangeLoc = { line, startCol: leadingWs(raw), endCol: raw.length };
        arrangeTokenLocs = tokenColumns(raw).slice(1).map((t) => ({ line, startCol: t.startCol, endCol: t.endCol }));
      }
      continue;
    }

    const row = ROW_RE.exec(trimmed);
    if (row) {
      if (!current) startSection("main", 1, line);
      let rowSrc: { line: number; nameCol: number; restCol: number } | undefined;
      if (src) {
        // Language invariant: row lines have no leading indentation, so raw === trimmed here.
        const nameCol = raw.indexOf(row[1], leadingWs(raw));
        const restCol = raw.indexOf(row[2], nameCol + row[1].length);
        rowSrc = { line, nameCol, restCol };
      }
      const r = parseRow(row[1], row[2], header.steps, line, scale, rowSrc);
      if (r.error) errors.push(r.error);
      else if (r.track) current!.tracks.push(r.track);
      continue;
    }

    errors.push({ line, message: `Could not understand: "${trimmed}"` });
  }

  if (errors.length > 0) return { ir: null, errors, imports, arrangeLine };

  const ir: SongIR = {
    bpm: header.bpm,
    beats: header.beats,
    steps: header.steps,
    swing: header.swing,
    master: header.master,
    seed: header.seed,
    humanize: header.humanize,
    sections,
    arrange,
    instruments: { ...kitInstruments, ...explicitInstruments },
    scale: scaleDesc,
    fx,
    lanes: laneResult.lanes,
    ...(src
      ? {
          ...(headerLocs && Object.keys(headerLocs).length > 0 ? { headerLocs } : {}),
          ...(scaleLoc ? { scaleLoc } : {}),
          ...(arrangeLoc ? { arrangeLoc } : {}),
          ...(arrangeTokenLocs ? { arrangeTokenLocs } : {}),
          ...(fxLocs && Object.keys(fxLocs).length > 0 ? { fxLocs } : {}),
        }
      : {}),
  };
  return { ir, errors: [], imports, arrangeLine };
}
