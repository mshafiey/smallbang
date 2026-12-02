// packages/studio/src/studio.ts
import { parseTrack } from "smallbang-sound-engine";
import { deriveGridModel, type StepGridModel } from "./model/gridModel";
import { derivePianoModel, type PianoRollModel } from "./model/pianoModel";
import { deriveInspectorModel, type InspectorModel } from "./model/inspectorModel";
import { deriveMixerModel, type MixerModel } from "./model/mixerModel";
import { deriveArrangementModel, type ArrangementModel } from "./model/arrangementModel";
import { toggleCell, cycleVelocity } from "./gesture/gridGestures";
import { paintRow, setGate, setCellPitch } from "./gesture/rowGestures";
import { addChord as addChordEdit, noteToChord, removeChord as removeChordEdit } from "./gesture/chordGestures";
import { triadFrom } from "./util/harmony";
import { setPitch, removeNote, addNote } from "./gesture/pianoGestures";
import { setParam, setSound } from "./gesture/inspectorGestures";
import { setPan, setDuck, setFx } from "./gesture/mixerGestures";
import { reorder } from "./gesture/arrangementGestures";
import { addInstrument as addInstrumentGesture } from "./gesture/instAddGestures";
import { setRepeat as setRepeatEdit, addPlay as addPlayEdit, removePlay as removePlayEdit, addSection as addSectionGesture, duplicateSection as duplicateSectionGesture, removeSection as removeSectionGesture } from "./gesture/sectionGestures";
import { generateBeat, generateBassline, generateMelody, generateVariation, type BeatStyle } from "./generate/generators";
import type { Edit } from "./edit/edits";

export interface StudioOptions { onEdit: (edit: Edit) => void }
export interface Studio {
  setText(text: string): void;
  grid(): StepGridModel;
  piano(): PianoRollModel;
  inspector(): InspectorModel;
  mixer(): MixerModel;
  arrangement(): ArrangementModel;
  hasError(): boolean;
  toggleCell(sec: number, row: number, cell: number): void;
  cycleVelocity(sec: number, row: number, cell: number): void;
  setNotePitch(sec: number, note: number, midi: number): void;
  removeNote(sec: number, note: number): void;
  // Pitch entry on a pitched row: convert an editable rest cell ("." with its own span) into a note.
  addNote(sec: number, row: number, cell: number, midi: number): void;
  // Paint editable cells in [fromStep,toStep] on ("x") or off (".").
  paintRow(sec: number, row: number, fromStep: number, toStep: number, mode: "on" | "off"): void;
  // Set a note's duration (extend/shrink the tie run following it).
  setGate(sec: number, row: number, step: number, gateSteps: number): void;
  // Rewrite a note cell to a new pitch.
  setCellPitch(sec: number, row: number, cell: number, midi: number): void;
  // Chord brush: write an in-key triad on an empty cell / convert a note / remove a chord.
  addChord(sec: number, row: number, cell: number, rootMidi: number): void;
  chordizeNote(sec: number, row: number, cell: number): void;
  removeChord(sec: number, row: number, cell: number): void;
  // Inspector: set (replace or append) an instrument param.
  setParam(name: string, param: string, value: number): void;
  // Sound browser: replace the instrument's source expression (wave/preset/sample form).
  setSound(name: string, sourceText: string): void;
  // Sound browser "+ New": create `inst NAME = source` + an empty row in every section.
  // Returns the generated name (so the caller can select it), or null on parse-error state.
  addInstrument(sourceText: string): string | null;
  // Mixer: pan/duck per strip, fx per bus/key (replace or insert a new fx line).
  setPan(name: string, value: number): void;
  setDuck(name: string, value: number): void;
  setFx(bus: "delay" | "reverb" | "master", key: string, value: number): void;
  // Arrangement: rewrite (or create) the arrange line in a new section order.
  reorderSections(order: string[]): void;
  // Section building: header repeat, structural add/duplicate/remove, play-order entries.
  setSectionRepeat(sectionIdx: number, n: number): void;
  // Returns the new section's generated name, or null on parse-error state.
  addSection(): string | null;
  duplicateSection(sectionIdx: number): string | null;
  removeSection(sectionIdx: number): void;
  addPlay(name: string): void;
  removePlay(index: number): void;
  // AI tab: instant local generators. Beat/bassline/melody upsert rows in ONE section;
  // variation nudges ~15% of its editable cells. Each call = one undo step (or silent no-op).
  aiGenerate(kind: "beat" | "bassline" | "melody" | "variation", sectionIdx: number, style?: BeatStyle): void;
  // Mute/solo: audition-only studio state — NO source edit emitted.
  setMute(name: string, on: boolean): void;
  setSolo(name: string, on: boolean): void;
  mutedSet(): Set<string>;
  soloSet(): Set<string>;
}

export function createStudio(opts: StudioOptions): Studio {
  let grid: StepGridModel = { steps: 16, sections: [] };
  let piano: PianoRollModel = { steps: 16, sections: [] };
  let inspector: InspectorModel = { instruments: [] };
  let mixer: MixerModel = { strips: [], fx: [] };
  let arrangement: ArrangementModel = { order: [], hasArrangeLine: false, sections: [] };
  let error = false;
  let lastText: string | null = null;
  const muted = new Set<string>();
  const solo = new Set<string>();
  const emit = (e: Edit | null): void => { if (e) opts.onEdit(e); };
  return {
    setText(text) {
      const { ir, errors } = parseTrack(text, { source: true });
      if (ir && errors.length === 0) {
        grid = deriveGridModel(ir, text); piano = derivePianoModel(ir);
        inspector = deriveInspectorModel(ir); mixer = deriveMixerModel(ir); arrangement = deriveArrangementModel(ir);
        error = false;
        lastText = text;
      } else { error = true; } // keep last valid models
    },
    grid: () => grid,
    piano: () => piano,
    inspector: () => inspector,
    mixer: () => mixer,
    arrangement: () => arrangement,
    hasError: () => error,
    toggleCell: (s, r, c) => emit(toggleCell(grid.sections[s].rows[r].cells[c])),
    cycleVelocity: (s, r, c) => emit(cycleVelocity(grid.sections[s].rows[r].cells[c])),
    setNotePitch: (s, n, midi) => emit(setPitch(piano.sections[s].notes[n], midi)),
    removeNote: (s, n) => emit(removeNote(piano.sections[s].notes[n])),
    addNote: (s, r, c, midi) => {
      const cell = grid.sections[s]?.rows[r]?.cells[c];
      if (!cell || !cell.editable || cell.value !== "rest" || !cell.loc) return; // only editable rests
      emit(addNote(cell.loc, midi));
    },
    paintRow: (s, r, from, to, mode) => { const row = grid.sections[s]?.rows[r]; if (row) emit(paintRow(row, from, to, mode)); },
    setGate: (s, r, step, gate) => { const row = grid.sections[s]?.rows[r]; if (row) emit(setGate(row, step, gate)); },
    setCellPitch: (s, r, c, midi) => { const cell = grid.sections[s]?.rows[r]?.cells[c]; if (cell) emit(setCellPitch(cell, midi)); },
    addChord: (s, r, c, rootMidi) => {
      const cell = grid.sections[s]?.rows[r]?.cells[c];
      if (cell) emit(addChordEdit(cell, triadFrom(rootMidi, grid.scale)));
    },
    chordizeNote: (s, r, c) => {
      const cell = grid.sections[s]?.rows[r]?.cells[c];
      if (cell && cell.pitch != null) emit(noteToChord(cell, triadFrom(cell.pitch, grid.scale)));
    },
    removeChord: (s, r, c) => {
      const cell = grid.sections[s]?.rows[r]?.cells[c];
      if (cell) emit(removeChordEdit(cell));
    },
    setParam: (name, p, v) => {
      const inst = inspector.instruments.find((i) => i.name === name);
      if (inst) emit(setParam(inst, p, v));
    },
    setSound: (name, sourceText) => {
      const inst = inspector.instruments.find((i) => i.name === name);
      if (inst) emit(setSound(inst, sourceText));
    },
    addInstrument: (sourceText) => {
      if (error || lastText === null) return null; // models must match the text we rewrite
      const r = addInstrumentGesture(lastText, inspector, grid, sourceText);
      emit(r.edit);
      return r.name;
    },
    setPan: (name, v) => {
      const strip = mixer.strips.find((s) => s.name === name);
      if (strip) emit(setPan(strip, v));
    },
    setDuck: (name, v) => {
      const strip = mixer.strips.find((s) => s.name === name);
      if (strip) emit(setDuck(strip, v));
    },
    setFx: (bus, key, v) => emit(setFx(mixer, bus, key, v)),
    reorderSections: (order) => emit(reorder(arrangement, order)),
    setSectionRepeat: (i, n) => emit(setRepeatEdit(arrangement, i, n)),
    addSection: () => {
      if (error || lastText === null) return null;
      const r = addSectionGesture(lastText, grid, arrangement);
      if (!r) return null;
      emit(r.edit);
      return r.name;
    },
    duplicateSection: (i) => {
      if (error || lastText === null) return null;
      const r = duplicateSectionGesture(lastText, grid, arrangement, i);
      if (!r) return null;
      emit(r.edit);
      return r.name;
    },
    removeSection: (i) => { if (!error && lastText !== null) emit(removeSectionGesture(lastText, grid, arrangement, i)); },
    addPlay: (name) => emit(addPlayEdit(arrangement, name)),
    removePlay: (i) => emit(removePlayEdit(arrangement, i)),
    aiGenerate: (kind, i, style) => {
      if (error || lastText === null) return;
      const rng = Math.random;
      emit(kind === "beat" ? generateBeat(lastText, grid, inspector, i, style ?? "house", rng)
        : kind === "bassline" ? generateBassline(lastText, grid, inspector, i, rng)
        : kind === "melody" ? generateMelody(lastText, grid, inspector, i, rng)
        : generateVariation(lastText, grid, i, rng));
    },
    setMute: (name, on) => { if (on) muted.add(name); else muted.delete(name); },
    setSolo: (name, on) => { if (on) solo.add(name); else solo.delete(name); },
    mutedSet: () => muted,
    soloSet: () => solo,
  };
}
