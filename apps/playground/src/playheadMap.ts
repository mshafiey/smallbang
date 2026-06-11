import { isGridString, isNoteToken } from "smallbang";

export interface CellSpan {
  from: number;
  to: number;
  firing: boolean;
}

export interface RowGeom {
  name: string;
  cells: CellSpan[];
}

export interface SectionGeom {
  name: string;
  blockFrom: number; // doc offset: start of the section's first line
  blockTo: number;   // doc offset: end of the section's last line
  rows: RowGeom[];
}

// Mirrors the parser's line classification, but records source offsets so the UI
// can highlight the playing cell in each row. Assumes "\n"-separated text (the
// CodeMirror document form). Built only on a successful parse.
const HEADER_RE = /^(bpm|steps|swing|master)\s+\S+\s*$/;
const SECTION_RE = /^\[(\w+)(?:\s+x\d+)?\]\s*$/;
const ARRANGE_RE = /^arrange\s+/;
const INST_RE = /^inst\s+\w+\s*=/;
const USE_RE = /^use\b/;
const ROW_RE = /^(\s*)(\w+)(\s+)(.+?)\s*$/;

function firesChar(c: string): boolean {
  return c === "x" || c === "X";
}

function firesToken(t: string): boolean {
  return t === "x" || t === "X" || isNoteToken(t);
}

export function buildPlayheadMap(text: string): Map<string, SectionGeom> {
  const map = new Map<string, SectionGeom>();
  const lines = text.split("\n");
  let offset = 0;
  let current: SectionGeom | null = null;

  for (const line of lines) {
    const lineStart = offset;
    const lineEnd = offset + line.length;
    offset = lineEnd + 1; // skip the "\n"

    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    if (HEADER_RE.test(trimmed)) continue;
    if (ARRANGE_RE.test(trimmed)) continue;
    if (INST_RE.test(trimmed)) continue;
    if (USE_RE.test(trimmed)) continue;

    const sec = SECTION_RE.exec(trimmed);
    if (sec) {
      current = { name: sec[1], blockFrom: lineStart, blockTo: lineEnd, rows: [] };
      map.set(sec[1], current);
      continue;
    }

    const row = ROW_RE.exec(line);
    if (row) {
      if (!current) {
        current = { name: "main", blockFrom: lineStart, blockTo: lineEnd, rows: [] };
        map.set("main", current);
      }
      const restStart = lineStart + row[1].length + row[2].length + row[3].length;
      const rest = row[4];
      const cells: CellSpan[] = [];

      const tokens = rest.split(/\s+/).filter((t) => t.length > 0);
      if (tokens.length === 1 && isGridString(tokens[0]) && !isNoteToken(tokens[0])) {
        const grid = tokens[0];
        for (let i = 0; i < grid.length; i++) {
          cells.push({ from: restStart + i, to: restStart + i + 1, firing: firesChar(grid[i]) });
        }
      } else {
        const re = /\S+/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(rest)) !== null) {
          const from = restStart + m.index;
          cells.push({ from, to: from + m[0].length, firing: firesToken(m[0]) });
        }
      }

      current.rows.push({ name: row[2], cells });
      current.blockTo = lineEnd;
    }
  }

  return map;
}
