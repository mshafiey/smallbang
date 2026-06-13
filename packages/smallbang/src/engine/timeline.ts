import type { SongIR, Section, Frame, Trigger, Step, Track } from "../ir/types";
import { eventRng } from "./random";

export type { Frame, Trigger };

// RNG channel salts: choice and prob each draw from their own stream so that adding a `?` to one
// row never reshuffles another row's `[a|b]` choices (channel independence). Humanize keeps its
// existing un-salted stream so old songs render byte-identically.
const CHOICE_SALT = 0x517cc1b7;
const PROB_SALT = 0x9e3779b5;
// Naturalness salts (each its own stream, keyed by the same event coordinates as loudness, so a
// row gaining/losing notes never reshuffles another row's draws). The loudness humanize draw stays
// on its EXISTING un-salted stream — these never touch it.
const TIME_SALT = 0x7f4a7c15;   // lay-back timing (all hit/note triggers)
const PITCH_SALT = 0x2545f491;  // per-note pitch jitter (note triggers only)
const BRIGHT_SALT = 0x9e3779b1; // per-note brightness jitter (note triggers only)

// If humanize > 0, return a clone of the step with its velocity scaled by a seeded ±15% factor
// (keyed by the event's position). Otherwise return the step unchanged.
function humanizeStep(
  step: Step,
  humanize: number,
  seed: number,
  orderIndex: number,
  pos: number,
  rowIndex: number,
): Step {
  if (humanize <= 0 || (step.type !== "hit" && step.type !== "note")) return step;
  const r = 2 * eventRng(seed, orderIndex, pos, rowIndex) - 1; // [-1, 1)
  const g = Math.max(0, 1 + 0.15 * humanize * r);
  return { ...step, velocity: step.velocity * g };
}

// Naturalness fields for one event (humanize > 0). Each draws from its own salted stream keyed by
// the event's coordinates, so all sub-hits of the event share these (we compute once per event and
// stamp every emitted trigger). timeOffset applies to hit AND note triggers; freq/cutoff scales are
// note-only (the caller passes isNote). Returns undefined fields to skip when humanize is 0.
function naturalness(
  humanize: number,
  isNote: boolean,
  seed: number,
  orderIndex: number,
  pos: number,
  rowIndex: number,
): { timeOffset?: number; freqScale?: number; cutoffScale?: number } {
  if (humanize <= 0) return {};
  // Lay-back only: [0, 0.015·h) seconds, never negative.
  const tr = eventRng(seed ^ TIME_SALT, orderIndex, pos, rowIndex);
  const fields: { timeOffset?: number; freqScale?: number; cutoffScale?: number } = {
    timeOffset: tr * 0.015 * humanize,
  };
  if (isNote) {
    const pr = 2 * eventRng(seed ^ PITCH_SALT, orderIndex, pos, rowIndex) - 1; // [-1, 1)
    const cents = pr * 3 * humanize;
    fields.freqScale = Math.pow(2, cents / 1200);
    const br = 2 * eventRng(seed ^ BRIGHT_SALT, orderIndex, pos, rowIndex) - 1; // [-1, 1)
    fields.cutoffScale = 1 + br * 0.06 * humanize;
  }
  return fields;
}

// Resolve a group step (cycle/choice) to one of its options; pass through plain steps unchanged.
// cycle advances per global bar; choice draws once per event from the choice RNG channel.
function resolveGroup(
  step: Step,
  ir: SongIR,
  seed: number,
  globalFrame: number,
  orderIndex: number,
  pos: number,
  rowIndex: number,
): Step {
  if (step.type === "cycle") {
    const barIndex = Math.floor(globalFrame / ir.steps);
    return step.options[barIndex % step.options.length];
  }
  if (step.type === "choice") {
    const r = eventRng(seed ^ CHOICE_SALT, orderIndex, pos, rowIndex);
    let idx = Math.floor(r * step.options.length);
    if (idx >= step.options.length) idx = step.options.length - 1; // r === 1 edge guard
    return step.options[idx];
  }
  return step;
}

// Expand one resolved hit/note step into the triggers it fires this frame. Honors roll (N quick
// sub-hits) and arp (chord pitches as ascending/descending sub-hits). Each emitted trigger has
// already been humanized.
//
// arp+roll precedence: when a track is arped AND the step is a chord that also carries roll, arp
// wins — the chord arpeggiates and the roll field is dropped (kept simple per spec note "Roll on a
// chord without arp repeats the whole chord"; with arp the chord is already exploding into sub-hits).
//
// humanize-per-sub: all sub-hits of one event share the same humanize draw (keyed by the event's
// (seed, orderIndex, pos, rowIndex) — identical for every sub of that event), so a roll/arp scales
// uniformly. Deterministic and acceptable; we do not draw a fresh factor per sub-hit.
function expandStep(
  step: Step,
  track: Track,
  humanize: number,
  seed: number,
  orderIndex: number,
  pos: number,
  rowIndex: number,
  gateSteps: number,
  glideFrom: number | undefined,
): Trigger[] {
  if (step.type !== "hit" && step.type !== "note") return [];
  // humanizeStep preserves the kind (hit/note) for hit/note input, so this narrowing is sound.
  const humanized = humanizeStep(step, humanize, seed, orderIndex, pos, rowIndex) as
    Extract<Step, { type: "hit" | "note" }>;
  // Every emitted trigger inherits the parent step's gate length, and (notes only) its glide
  // source. Sub-hits from roll/arp all share the parent's gateSteps and glideFrom.
  const mk = (s: Step, sub?: { i: number; n: number }): Trigger => {
    const t: Trigger = { name: track.name, kind: track.kind, step: s, gateSteps };
    if (glideFrom !== undefined) t.glideFrom = glideFrom;
    if (s.type === "note" && s.glideTo !== undefined) t.glideTo = s.glideTo;
    if (sub) t.sub = sub;
    return t;
  };

  // arp: chord (multi-pitch note) on an arped track → one single-pitch sub-hit per pitch.
  if (track.arp && humanized.type === "note" && humanized.pitches.length > 1) {
    const pitches = [...humanized.pitches].sort((a, b) => a - b);
    if (track.arp === "down") pitches.reverse();
    const M = pitches.length;
    return pitches.map((pitch, i) => {
      // Strip roll: arp takes precedence; emitted sub-steps are plain single-pitch notes.
      const { roll: _roll, ...rest } = humanized;
      return mk({ ...rest, pitches: [pitch] }, { i, n: M });
    });
  }

  // roll: N quick sub-hits of the same step content. Strip `roll` from the emitted copies so no
  // downstream pass double-expands; `sub` carries the expansion.
  if (humanized.roll && humanized.roll >= 2) {
    const n = humanized.roll;
    const { roll: _roll, ...bare } = humanized;
    return Array.from({ length: n }, (_v, i) => mk({ ...bare }, { i, n }));
  }

  return [mk(humanized)];
}

// Gate length for a trigger at frame `pos` (global index `globalFrame`) in `track`'s row: 1 plus
// the number of consecutive `hold` steps immediately following it, walking forward with multi-bar
// indexing and bounded by the section instance end (`pos + k < total`). A walked cycle/choice step
// is resolved at the walked frame's exact coordinates — identical to how the main loop will resolve
// it when it reaches that frame — so the count stays deterministic and seed-stable. The walk stops
// at the first resolved non-hold step (rest/hit/note).
function gateLength(
  track: Track,
  ir: SongIR,
  seed: number,
  globalFrame: number,
  orderIndex: number,
  pos: number,
  rowIndex: number,
  total: number,
): number {
  let holds = 0;
  for (let k = 1; pos + k < total; k++) {
    const raw = track.steps[(pos + k) % track.steps.length];
    if (!raw) break;
    const resolved = resolveGroup(raw, ir, seed, globalFrame + k, orderIndex, pos + k, rowIndex);
    if (resolved.type !== "hold") break;
    holds++;
  }
  return 1 + holds;
}

// Expand arrange (or file order) × repeats × bars into one frame per global step.
// Each track is indexed at (position % rowLength) so multi-bar rows evolve across bars.
// Generators resolve here: cycle (per global bar), choice/prob (seeded per event), and roll/arp
// expand into sub-step triggers carrying `sub: {i,n}`. Each trigger also carries a gate length
// (consecutive following holds) and, for notes, a glide source (previous note's first pitch on the
// same row within the same section instance).
export function buildTimeline(ir: SongIR): Frame[] {
  const order = ir.arrange.length > 0 ? ir.arrange : ir.sections.map((s) => s.name);
  const byName = new Map<string, Section>();
  for (const s of ir.sections) byName.set(s.name, s);
  const seed = ir.seed ?? 1;
  const humanize = ir.humanize ?? 0;

  const frames: Frame[] = [];
  let globalFrame = 0; // global step index across the whole built timeline (for cycle bar index)
  order.forEach((name, orderIndex) => {
    const section = byName.get(name);
    if (!section) return; // parser guarantees names exist; skip defensively
    const total = section.repeat * ir.steps;
    // glide source per row, reset at each section instance start: the first pitch (MIDI) of the
    // most recent earlier note trigger emitted on that row within this instance.
    const lastNote: (number | undefined)[] = section.tracks.map(() => undefined);
    for (let p = 0; p < total; p++) {
      const triggers: Trigger[] = [];
      section.tracks.forEach((track, rowIndex) => {
        const raw = track.steps[p % track.steps.length];
        if (!raw) return;
        // 1/2: resolve cycle/choice groups to a concrete step.
        const resolved = resolveGroup(raw, ir, seed, globalFrame, orderIndex, p, rowIndex);
        if (resolved.type !== "hit" && resolved.type !== "note") return; // rests/holds → no trigger
        // 3: probability gate (own RNG channel).
        if (resolved.prob !== undefined) {
          if (eventRng(seed ^ PROB_SALT, orderIndex, p, rowIndex) >= resolved.prob) return;
        }
        // 4: gate length — consecutive following holds within the section instance.
        const gateSteps = gateLength(track, ir, seed, globalFrame, orderIndex, p, rowIndex, total);
        // glide source: notes only. Read the previous note's pitch before recording this one, so a
        // note never glides from itself. Arp sub-triggers all share this parent's glideFrom.
        let glideFrom: number | undefined;
        if (resolved.type === "note") {
          glideFrom = lastNote[rowIndex];
          lastNote[rowIndex] = resolved.pitches[0]; // ORIGINAL first pitch, before any arp split
        }
        // 5/6/7: roll/arp expansion + humanize.
        const emitted = expandStep(resolved, track, humanize, seed, orderIndex, p, rowIndex, gateSteps, glideFrom);
        // Naturalness (humanize > 0): one seeded draw set per event, shared by every sub-hit.
        // timeOffset for hit+note; freq/cutoff scale for notes only. Independent salted streams,
        // so this leaves the loudness humanize draw byte-identical and untouched.
        const nat = naturalness(humanize, resolved.type === "note", seed, orderIndex, p, rowIndex);
        if (nat.timeOffset !== undefined || nat.freqScale !== undefined || nat.cutoffScale !== undefined) {
          for (const t of emitted) {
            if (nat.timeOffset !== undefined) t.timeOffset = nat.timeOffset;
            if (nat.freqScale !== undefined) t.freqScale = nat.freqScale;
            if (nat.cutoffScale !== undefined) t.cutoffScale = nat.cutoffScale;
          }
        }
        // 8: section fade. Deterministic pass order is resolve → prob → humanize → FADE: the fade is
        // applied AFTER humanize so the ramp is an exact, reproducible multiplier on top of the
        // humanized velocity (rather than humanize jostling an already-faded value). The factor is a
        // linear ramp over the section instance (total = repeat × steps). fade-in uses (p+1)/total so
        // the first step isn't velocity-0; fade-out uses 1 − p/total (final steps may be near-silent,
        // which is fine — floor is 0). All sub-hits of an event share the event's factor.
        if (section.fade && (resolved.type === "hit" || resolved.type === "note")) {
          const factor = section.fade === "in" ? (p + 1) / total : 1 - p / total;
          for (const t of emitted) {
            if (t.step.type === "hit" || t.step.type === "note") {
              t.step = { ...t.step, velocity: t.step.velocity * factor };
            }
          }
        }
        triggers.push(...emitted);
      });
      frames.push({ section: name, pos: p, triggers });
      globalFrame++;
    }
  });
  return frames;
}
