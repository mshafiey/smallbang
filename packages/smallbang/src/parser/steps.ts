import type { Step } from "../ir/types";
import { type Scale, DEFAULT_SCALE, noteToMidi, degreeToMidi, freqToMidi } from "../engine/notes";

const NOTE_RE = /^[A-Ga-g](#|b)?(-?\d)$/;
const DEGREE_RE = /^\d+$/;
const HZ_RE = /^(\d+(?:\.\d+)?)Hz$/;
const GHOST = 0.5, HIT = 0.8, ACCENT = 1.0;

// Matches an @N velocity annotation where N is purely decimal digits.
// The atom base precedes @N; optional roll/prob suffixes (*N, ?P) may follow.
// Capture groups: (1) atom before @, (2) velocity digits, (3) trailing suffixes (*N/?P).
const VEL_RE = /^(.*?)@(\d+)((?:\*\d+)?(?:\?\d*)?)$/;
// Matches any @... annotation (used to detect malformed velocity annotations).
const VEL_ANY_RE = /^(.*?)@(.+)$/;

// Peel an optional @N velocity annotation. Returns the reconstructed base token (atom +
// any trailing roll/prob suffixes) and velocity in 0..1, or an error for a malformed/out-of-range N.
// `null` velocity means "no @N present".
function peelVelocity(token: string): { base: string; velocity: number | null } | { error: string } {
  const m = VEL_RE.exec(token);
  if (m) {
    const n = Number(m[2]);
    if (!Number.isInteger(n) || n < 0 || n > 127) {
      return { error: `velocity must be 0-127, got "${m[2]}" in "${token}"` };
    }
    // Reconstruct the base: atom part + trailing suffixes (e.g. x@64*3 → base "x*3").
    return { base: m[1] + m[3], velocity: n / 127 };
  }
  // If there's an @ but the part after it isn't a valid integer (+ optional suffixes), it's malformed.
  const any = VEL_ANY_RE.exec(token);
  if (any) {
    return { error: `velocity must be 0-127, got "${any[2]}" in "${token}"` };
  }
  return { base: token, velocity: null };
}

export function isNoteToken(token: string): boolean {
  return NOTE_RE.test(token);
}

// Result of parsing a token that may legally fail with a friendly message. `null` means "not
// this kind of token" (caller may try another parse); `{ error }` means "this *was* this kind
// of token but it is malformed" — a hard parse error with a one-line message.
export type StepParse =
  | { steps: Step[] }
  | { error: string }
  | null;

// Resolve one atom (a note token or a scale degree) to a MIDI number, or null if it is neither.
// Returns { error } for a malformed Hz literal (f <= 0); the caller surfaces the friendly message.
function atomToMidi(atom: string, scale: Scale): number | null | { error: string } {
  const hz = HZ_RE.exec(atom);
  if (hz) {
    const f = Number(hz[1]);
    if (f <= 0) return { error: `Hz value must be positive: "${atom}"` };
    return freqToMidi(f);
  }
  if (NOTE_RE.test(atom)) return noteToMidi(atom);
  if (DEGREE_RE.test(atom)) {
    const d = parseInt(atom, 10);
    if (d >= 1) return degreeToMidi(d, scale);
  }
  return null;
}

// Parse a single atom with no suffixes/counts: ./_/o/x/X or a note/degree/chord. Returns null
// for anything else (including count tokens and suffixed tokens).
export function parseStepToken(token: string, scale: Scale = DEFAULT_SCALE): Step | null {
  if (token === ".") return { type: "rest" };
  if (token === "_") return { type: "hold" };
  if (token === "o") return { type: "hit", velocity: GHOST };
  if (token === "x") return { type: "hit", velocity: HIT };
  if (token === "X") return { type: "hit", velocity: ACCENT };
  // Inline glide `A->B`: a note on the FROM pitch that slides toward the TO pitch over its gate.
  const glide = token.split("->");
  if (glide.length === 2) {
    const from = atomToMidi(glide[0], scale);
    const to = atomToMidi(glide[1], scale);
    if (from === null || to === null || typeof from === "object" || typeof to === "object") return null;
    return { type: "note", pitches: [from], velocity: HIT, glideTo: to };
  }
  // note / degree / chord (parts joined by "+")
  const parts = token.split("+");
  const pitches: number[] = [];
  for (const part of parts) {
    const midi = atomToMidi(part, scale);
    if (midi === null) return null;
    if (typeof midi === "object") return null; // error object — not a valid atom (caller re-checks)
    pitches.push(midi);
  }
  return { type: "note", pitches, velocity: HIT };
}

const COUNT_RE = /^(\d+)([._oxX])$/;
// An atom optionally followed by suffixes: base, then *N (roll), then ?P (prob).
const SUFFIXED_RE = /^(.*?)((?:\*\d+)?(?:\?\d*)?)$/;
const ROLL_RE = /\*(\d+)/;
const PROB_RE = /\?(\d*)/;

// Apply roll/prob suffixes to a base step. `raw` is the full token (for error messages).
// Returns the step with suffixes attached, or an error string.
function applySuffixes(base: Step, suffix: string, raw: string): { steps: Step[] } | { error: string } {
  if (suffix === "") return { steps: [base] };
  // Suffixes only valid on hit/note.
  if (base.type !== "hit" && base.type !== "note") {
    return { error: `suffixes are not allowed on "${raw}"` };
  }
  const step: Step = { ...base };

  const rollM = ROLL_RE.exec(suffix);
  if (rollM) {
    const n = parseInt(rollM[1], 10);
    if (n < 2 || n > 9) {
      return { error: `roll count must be 2-9, got "${rollM[1]}" in "${raw}"` };
    }
    step.roll = n;
  }

  const probM = PROB_RE.exec(suffix);
  if (probM) {
    if (probM[1] === "") {
      step.prob = 0.5;
    } else {
      const p = parseInt(probM[1], 10);
      if (p < 1 || p > 99) {
        return { error: `probability must be 1-99, got "${probM[1]}" in "${raw}"` };
      }
      step.prob = p / 100;
    }
  }

  return { steps: [step] };
}

// Parse a single atom that may carry roll/prob suffixes (e.g. `x*3`, `C4?75`, `1+3+5*2?50`).
// Returns null if the token is not an atom (so the caller can try counts/groups); returns an
// error for an atom-shaped token whose suffix is malformed.
export function parseAtomToken(token: string, scale: Scale = DEFAULT_SCALE): StepParse {
  // Peel @N velocity first; it composes with roll/prob suffixes on the remaining base.
  const v = peelVelocity(token);
  if ("error" in v) return { error: v.error };
  if (v.velocity !== null) {
    const inner = parseAtomToken(v.base, scale); // recurse on the base (handles roll/prob)
    if (inner === null || "error" in inner) return inner;
    const applied = inner.steps.map((s) => (s.type === "hit" || s.type === "note" ? { ...s, velocity: v.velocity! } : s));
    if (!applied.some((s) => s.type === "hit" || s.type === "note")) {
      return { error: `@N velocity is not allowed on "${v.base}"` };
    }
    return { steps: applied };
  }
  // Non-positive Hz check: produce a friendly error before hitting the silent null path. Also
  // covers either side of an inline glide `A->B`, which parseStepToken would otherwise silently
  // reject as an unknown token.
  for (const atom of v.base.split("->")) {
    const hzm = HZ_RE.exec(atom);
    if (hzm && Number(hzm[1]) <= 0) return { error: `Hz value must be positive: "${token}"` };
  }
  // Fast path: a plain atom with no suffix characters.
  if (!token.includes("*") && !token.includes("?")) {
    const step = parseStepToken(v.base, scale);
    return step ? { steps: [step] } : null;
  }
  const m = SUFFIXED_RE.exec(token);
  if (!m) return null;
  const baseTok = m[1], suffix = m[2];
  if (suffix === "") return null; // no recognised suffix; not an atom-with-suffix
  const base = parseStepToken(baseTok, scale);
  if (!base) {
    // Base isn't a valid atom; the token might be e.g. a count token `4x*2` handled elsewhere.
    return null;
  }
  return applySuffixes(base, suffix, token);
}

// Full token parse used by the row parser: counts, roll/prob suffixes, and `<>`/`[]` groups.
// Returns { steps } on success, { error } for a malformed but recognised token, null if the
// token is not understood at all (so the caller can treat it as a transform keyword/unknown).
export function parseRowToken(token: string, scale: Scale = DEFAULT_SCALE): StepParse {
  // Groups first (their delimiters never overlap with atoms/counts).
  if (token[0] === "<" || token[0] === "[") {
    return parseGroupToken(token, scale);
  }
  const m = COUNT_RE.exec(token);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n < 1) return null;
    const base = parseStepToken(m[2], scale);
    if (!base) return null;
    return { steps: Array.from({ length: n }, () => ({ ...base })) };
  }
  // A count token carrying a suffix (e.g. "4x*2") is an error — counts can't be suffixed.
  const cm = /^\d+[._oxX]((?:\*\d+)?(?:\?\d*)?)$/.exec(token);
  if (cm && cm[1] !== "") {
    return { error: `count tokens cannot take suffixes: "${token}"` };
  }
  return parseAtomToken(token, scale);
}

export function isGridString(token: string): boolean {
  return /^[oxX._]+$/.test(token);
}

export function expandGrid(token: string): Step[] {
  return [...token].map((ch): Step => {
    if (ch === "o") return { type: "hit", velocity: GHOST };
    if (ch === "x") return { type: "hit", velocity: HIT };
    if (ch === "X") return { type: "hit", velocity: ACCENT };
    if (ch === "_") return { type: "hold" };
    return { type: "rest" };
  });
}

// Parse a group token: `<a b c>` (cycle, space-separated) or `[a|b|c]` (choice, pipe-separated).
// Elements are plain atoms only — no nesting, no suffixes, no counts. Returns null if the token
// is not a group; an error string for a malformed group.
export function parseGroupToken(token: string, scale: Scale = DEFAULT_SCALE): StepParse {
  const open = token[0];
  const isCycle = open === "<";
  const isChoice = open === "[";
  if (!isCycle && !isChoice) return null;

  const close = isCycle ? ">" : "]";
  if (token[token.length - 1] !== close) {
    return { error: `unbalanced group "${token}"` };
  }
  const inner = token.slice(1, -1);
  // Reject nesting / mixed bracket characters inside.
  if (/[<>\[\]]/.test(inner)) {
    return { error: `groups cannot be nested: "${token}"` };
  }

  const rawParts = isCycle ? inner.trim().split(/\s+/) : inner.split("|");
  // For a choice, leading/trailing pipe or empty cell shows up as "".
  const parts = isCycle ? rawParts.filter((p) => p.length > 0) : rawParts;

  if (isCycle && parts.length === 0) {
    return { error: `empty group "${token}"` };
  }
  if (isChoice && (parts.length === 0 || parts.some((p) => p.trim() === ""))) {
    return { error: `empty group element in "${token}"` };
  }

  const options: Step[] = [];
  for (const part of parts) {
    const p = part.trim();
    // No suffixes/counts inside a group.
    if (p.includes("*") || p.includes("?")) {
      return { error: `suffixes are not allowed inside groups: "${token}"` };
    }
    const step = parseStepToken(p, scale);
    if (!step) {
      // Check if it failed due to a recognisable error (e.g. non-positive Hz).
      const midi = atomToMidi(p, scale);
      if (midi !== null && typeof midi === "object") return { error: midi.error };
      return { error: `unknown group element "${p}" in "${token}"` };
    }
    options.push(step);
  }

  return { steps: [{ type: isCycle ? "cycle" : "choice", options }] };
}
