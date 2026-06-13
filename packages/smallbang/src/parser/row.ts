import type { Step, Track, TrackKind } from "../ir/types";
import type { ParseError } from "./errors";
import { type Scale, DEFAULT_SCALE } from "../engine/notes";
import { parseRowToken, isGridString, isNoteToken, expandGrid } from "./steps";
import { bjorklund, rotateRight } from "./euclid";
import { gridColumns } from "./source";
import type { SourceSpan } from "./source";

// Optional source-provenance info passed in under `{ source: true }`. `line` is the 1-based raw
// line of the row; `nameCol` is the column of the row-name token; `restCol` is the column of the
// first char of `rest` in the raw line (so spans computed against `rest` can be shifted).
export interface RowSource {
  line: number;
  nameCol: number;
  restCol: number;
}

// Re-parse each simple pattern token to learn how many steps it produced, then stamp that token's
// span (with the real line patched in) onto those steps. A token that expands to N steps shares
// its span across those N (the Studio treats shared-span steps as edit-in-code). Only used for the
// simple pattern-token case (no transform tail, no spread); transform-affected steps keep loc
// undefined.
function assignTokenSpans(
  parsed: Step[],
  patternTokens: string[],
  tokenSpans: { token: string; span: SourceSpan }[],
  line: number,
  scale: Scale,
): void {
  let stepIdx = 0;
  // INVARIANT: this re-parse must produce the SAME step count for each token as the real parse in
  // parseRow did (both call parseRowToken on identical token strings). If the two counts diverge,
  // `n` here is wrong and spans silently misalign onto the wrong steps. Any new token form added to
  // parseRowToken MUST preserve this (deterministic, same step count for the same token text).
  for (let t = 0; t < patternTokens.length; t++) {
    const r = parseRowToken(patternTokens[t], scale);
    const n = r && "steps" in r ? r.steps.length : 1;
    const ts = tokenSpans[t];
    const span: SourceSpan | undefined = ts ? { ...ts.span, line } : undefined;
    for (let k = 0; k < n && stepIdx < parsed.length; k++, stepIdx++) {
      if (span) parsed[stepIdx].loc = span;
    }
  }
}

export interface RowResult {
  track?: Track;
  error?: ParseError;
}

const HIT = 0.8;
const TRANSFORM_KEYWORDS = new Set(["rev", "fast", "slow", "arp"]);

// Span-aware version of splitRowTokens. `baseCol` is the column of `rest`'s first char in the
// raw line. Returns null on unbalanced brackets (same contract as splitRowTokens). The returned
// span's `line` is 0 here (col-relative); the caller patches it with the real line number.
export function splitRowTokenSpans(
  rest: string,
  baseCol: number,
): { token: string; span: SourceSpan }[] | null {
  const out: { token: string; span: SourceSpan }[] = [];
  let cur = "";
  let depth = 0;
  let tokenStart = -1;
  const flush = (endCol: number): void => {
    if (cur.length > 0) {
      out.push({ token: cur, span: { line: 0, startCol: baseCol + tokenStart, endCol: baseCol + endCol } });
    }
    cur = "";
    tokenStart = -1;
  };
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    // `->` is the inline-glide arrow, NOT a `<...>` group close. When the accumulator ends with `-`
    // we are mid-arrow, so treat this `>` as a literal char (keep it in the token, don't decrement
    // depth). Checking only the accumulator tail (the char just before `>`) is sufficient for
    // well-formed tokens: a real group close is never immediately preceded by a bare `-`.
    if (ch === ">" && cur.endsWith("-")) {
      cur += ch;
    } else if (ch === "<" || ch === "[") {
      if (tokenStart < 0) tokenStart = i;
      depth++;
      cur += ch;
    } else if (ch === ">" || ch === "]") {
      depth--;
      if (depth < 0) return null; // closing with no matching open
      cur += ch;
    } else if (/\s/.test(ch) && depth === 0) {
      flush(i);
    } else {
      if (tokenStart < 0) tokenStart = i;
      cur += ch;
    }
  }
  if (depth !== 0) return null; // unclosed group
  flush(rest.length);
  return out;
}

// Split a row's token stream on whitespace while keeping `<...>` and `[...]` groups intact
// (they contain spaces/pipes). Returns null on unbalanced brackets. Delegates to the span-aware
// core so there is ONE tokeniser.
export function splitRowTokens(rest: string): string[] | null {
  const spans = splitRowTokenSpans(rest, 0);
  return spans === null ? null : spans.map((s) => s.token);
}

// Apply the row-level transforms (rev / fast / slow). `arp` is handled by the caller (it sets a
// track flag, not the step list). Returns the transformed steps or an error message.
function applyTransforms(
  steps: Step[],
  tail: string[],
): { steps: Step[]; arp?: "up" | "down" } | { error: string } {
  let out = steps;
  let arp: "up" | "down" | undefined;
  for (let i = 0; i < tail.length; i++) {
    const word = tail[i];
    if (word === "rev") {
      out = [...out].reverse();
    } else if (word === "fast" || word === "slow") {
      const arg = tail[i + 1];
      const n = arg !== undefined && /^\d+$/.test(arg) ? parseInt(arg, 10) : NaN;
      if (Number.isNaN(n) || n < 2) {
        return { error: `${word} needs a whole number >= 2, got "${arg ?? ""}"` };
      }
      i++; // consume the number
      if (word === "fast") {
        const L = out.length;
        out = Array.from({ length: L }, (_, idx) => ({ ...out[(idx * n) % L] }));
      } else {
        const L = out.length;
        const stretched: Step[] = Array.from({ length: L * n }, () => ({ type: "hold" as const }));
        for (let j = 0; j < L; j++) stretched[j * n] = { ...out[j] };
        out = stretched;
      }
    } else if (word === "arp") {
      const arg = tail[i + 1];
      if (arg !== "up" && arg !== "down") {
        return { error: `arp needs "up" or "down", got "${arg ?? ""}"` };
      }
      arp = arg;
      i++; // consume direction
    } else {
      return { error: `Unknown token "${word}"` };
    }
  }
  return { steps: out, arp };
}

// Build a Euclidean spread pattern: K hits over `steps` slots (velocity 0.8), optional rotate R.
// `consumed` is how many of `args` the generator ate (so the caller can slice the transform tail).
function buildSpread(args: string[], steps: number): { steps: Step[]; consumed: number } | { error: string } {
  const kArg = args[0];
  const k = kArg !== undefined && /^\d+$/.test(kArg) ? parseInt(kArg, 10) : NaN;
  if (Number.isNaN(k) || k < 1 || k > steps) {
    return { error: `spread count must be 1-${steps}, got "${kArg ?? ""}"` };
  }
  let rotate = 0;
  let consumed = 1;
  if (args[1] === "rotate") {
    const rArg = args[2];
    const r = rArg !== undefined && /^-?\d+$/.test(rArg) ? parseInt(rArg, 10) : NaN;
    if (Number.isNaN(r)) {
      return { error: `rotate needs a whole number, got "${rArg ?? ""}"` };
    }
    rotate = r;
    consumed = 3;
  }
  let pattern = bjorklund(k, steps);
  if (rotate !== 0) pattern = rotateRight(pattern, rotate);
  const out: Step[] = pattern.map((hit): Step => (hit ? { type: "hit", velocity: HIT } : { type: "rest" }));
  return { steps: out, consumed };
}

export function parseRow(
  name: string,
  rest: string,
  steps: number,
  line: number,
  scale: Scale = DEFAULT_SCALE,
  src?: RowSource,
): RowResult {
  const tokens = splitRowTokens(rest.trim());
  if (tokens === null) {
    return { error: { line, message: `Unbalanced brackets in row "${name}"` } };
  }
  const fail = (message: string): RowResult => ({ error: { line, message } });

  // Grid-string single-token fast path (unchanged behaviour for old syntax).
  if (tokens.length === 1 && isGridString(tokens[0]) && !isNoteToken(tokens[0])) {
    const parsed = expandGrid(tokens[0]);
    if (src) {
      // `restCol` already points at the first non-whitespace char of the row body (ROW_RE strips
      // the separating whitespace), so the grid string's first char sits at `restCol`.
      const spans = gridColumns(tokens[0], src.line, src.restCol);
      parsed.forEach((s, i) => {
        if (spans[i]) s.loc = spans[i];
      });
    }
    return finalize(name, parsed, undefined, steps, line, src);
  }

  // Find where the pattern ends and the transform-tail begins: the first top-level transform
  // keyword. `spread` is a whole-pattern generator and must be the first pattern token.
  let tail: string[];
  let parsed: Step[];

  if (tokens[0] === "spread") {
    const sp = buildSpread(tokens.slice(1), steps);
    if ("error" in sp) return fail(sp.error);
    parsed = sp.steps;
    tail = tokens.slice(1 + sp.consumed);
    // Any pattern tokens before a transform keyword in the tail is illegal here — handled by
    // applyTransforms returning an Unknown token error for stray atoms.
  } else {
    // Reject `spread` appearing after other pattern tokens.
    if (tokens.includes("spread")) {
      return fail(`spread must be the only pattern in row "${name}"`);
    }
    const splitAt = tokens.findIndex((t) => TRANSFORM_KEYWORDS.has(t));
    const patternTokens = splitAt === -1 ? tokens : tokens.slice(0, splitAt);
    tail = splitAt === -1 ? [] : tokens.slice(splitAt);

    parsed = [];
    for (const tok of patternTokens) {
      const r = parseRowToken(tok, scale);
      if (r === null) {
        return fail(`Unknown token "${tok}" in row "${name}"`);
      }
      if ("error" in r) {
        return fail(r.error);
      }
      parsed.push(...r.steps);
    }

    // Per-token spans for the simple pattern-token case. A transform tail (rev/fast/slow/spread)
    // reorders/duplicates/stretches steps so their spans no longer map cleanly to source tokens —
    // in that case we leave step.loc undefined (the Studio falls back to edit-in-code).
    if (src && tail.length === 0) {
      const tokenSpans = splitRowTokenSpans(rest.trim(), src.restCol) ?? [];
      assignTokenSpans(parsed, patternTokens, tokenSpans, src.line, scale);
    }
  }

  const t = applyTransforms(parsed, tail);
  if ("error" in t) return fail(t.error);

  return finalize(name, t.steps, t.arp, steps, line, src);
}

function finalize(
  name: string,
  parsed: Step[],
  arp: "up" | "down" | undefined,
  steps: number,
  line: number,
  src?: RowSource,
): RowResult {
  if (parsed.length === 0 || parsed.length % steps !== 0) {
    return {
      error: { line, message: `Row "${name}" has ${parsed.length} steps; length must be a multiple of ${steps}` },
    };
  }
  const kind: TrackKind = parsed.some((s) => isPitched(s)) ? "pitched" : "drum";
  const track: Track = { name, kind, steps: parsed };
  if (arp) track.arp = arp;
  if (src) {
    track.loc = { line: src.line, startCol: src.nameCol, endCol: src.nameCol + name.length };
    // bodyLoc spans the first..last pattern step that carries provenance (whole-row gestures).
    const located = parsed.filter((s): s is Step & { loc: SourceSpan } => s.loc !== undefined);
    if (located.length > 0) {
      const first = located[0].loc;
      const last = located[located.length - 1].loc;
      track.bodyLoc = { line: first.line, startCol: first.startCol, endCol: last.endCol };
    }
  }
  return { track };
}

// A step (or any element it could resolve to) carries pitch.
function isPitched(s: Step): boolean {
  if (s.type === "note") return true;
  if (s.type === "cycle" || s.type === "choice") return s.options.some(isPitched);
  return false;
}
