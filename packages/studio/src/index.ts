// packages/studio/src/index.ts
export { createStudio } from "./studio";
export type { Studio, StudioOptions } from "./studio";
export type { TextEdit } from "./edit/edits";
export { applyEdit } from "./edit/edits";
export { deriveGridModel } from "./model/gridModel";
export type { StepGridModel, GridRow, GridCell } from "./model/gridModel";
export { derivePianoModel } from "./model/pianoModel";
export type { PianoRollModel, PianoNote } from "./model/pianoModel";
export { mountGrid } from "./view/gridView";
export { mountPiano } from "./view/pianoView";
