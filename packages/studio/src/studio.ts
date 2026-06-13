// packages/studio/src/studio.ts
import { parseTrack } from "smallbang";
import { deriveGridModel, type StepGridModel } from "./model/gridModel";
import { derivePianoModel, type PianoRollModel } from "./model/pianoModel";
import { toggleCell, cycleVelocity } from "./gesture/gridGestures";
import { setPitch, removeNote } from "./gesture/pianoGestures";
import type { TextEdit } from "./edit/edits";

export interface StudioOptions { onEdit: (edit: TextEdit) => void }
export interface Studio {
  setText(text: string): void;
  grid(): StepGridModel;
  piano(): PianoRollModel;
  hasError(): boolean;
  toggleCell(sec: number, row: number, cell: number): void;
  cycleVelocity(sec: number, row: number, cell: number): void;
  setNotePitch(sec: number, note: number, midi: number): void;
  removeNote(sec: number, note: number): void;
}

export function createStudio(opts: StudioOptions): Studio {
  let grid: StepGridModel = { steps: 16, sections: [] };
  let piano: PianoRollModel = { steps: 16, sections: [] };
  let error = false;
  const emit = (e: TextEdit | null): void => { if (e) opts.onEdit(e); };
  return {
    setText(text) {
      const { ir, errors } = parseTrack(text, { source: true });
      if (ir && errors.length === 0) { grid = deriveGridModel(ir); piano = derivePianoModel(ir); error = false; }
      else { error = true; } // keep last valid models
    },
    grid: () => grid,
    piano: () => piano,
    hasError: () => error,
    toggleCell: (s, r, c) => emit(toggleCell(grid.sections[s].rows[r].cells[c])),
    cycleVelocity: (s, r, c) => emit(cycleVelocity(grid.sections[s].rows[r].cells[c])),
    setNotePitch: (s, n, midi) => emit(setPitch(piano.sections[s].notes[n], midi)),
    removeNote: (s, n) => emit(removeNote(piano.sections[s].notes[n])),
  };
}
