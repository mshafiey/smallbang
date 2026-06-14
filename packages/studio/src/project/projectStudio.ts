import { spanToEdit, type Edit } from "../edit/edits";
import { fmt } from "../gesture/inspectorGestures";
import { deriveProjectModel, serializeProject, serializeLayerLine, dbStr, type ProjectModel, type ProjectLayerRow } from "./projectModel";

export interface ProjectStudioOptions { onEdit: (edit: Edit) => void }
export interface ProjectStudio {
  setText(text: string): void;
  text(): string;
  model(): ProjectModel;
  hasError(): boolean;
  setGain(name: string, db: number): void;
  setPan(name: string, value: number): void;
  setMaster(db: number): void;
  addLayer(kind: "note" | "clip", name: string, file: string): void;
  removeLayer(name: string): void;
  reorderLayers(order: string[]): void;
}

export function createProjectStudio(opts: ProjectStudioOptions): ProjectStudio {
  let model = deriveProjectModel("");
  let valid = false;
  let raw = "";
  const reserialize = (m: ProjectModel): void => opts.onEdit({ replaceAll: serializeProject(m) });
  const patch = (name: string, f: (l: ProjectLayerRow) => ProjectLayerRow): ProjectModel =>
    ({ ...model, layers: model.layers.map((l) => (l.name === name ? f(l) : l)) });
  return {
    setText(text) { raw = text; const m = deriveProjectModel(text); valid = m.valid; if (m.valid) model = m; },
    model: () => model,
    text: () => raw,
    hasError: () => !valid,
    setGain(name, db) {
      const l = model.layers.find((x) => x.name === name); if (!l) return;
      if (l.gainLoc) opts.onEdit(spanToEdit(l.gainLoc, dbStr(db)));
      else reserialize(patch(name, (x) => ({ ...x, gain: db })));
    },
    setPan(name, value) {
      const l = model.layers.find((x) => x.name === name); if (!l) return;
      if (l.panLoc) opts.onEdit(spanToEdit(l.panLoc, fmt(value)));
      else reserialize(patch(name, (x) => ({ ...x, pan: value })));
    },
    setMaster(db) {
      if (model.masterLoc) opts.onEdit(spanToEdit(model.masterLoc, dbStr(db)));
      else reserialize({ ...model, master: db });
    },
    addLayer(kind, name, file) {
      if (model.layers.some((l) => l.name === name)) return; // dedupe (caller should pre-dedupe names)
      const row: ProjectLayerRow = { name, kind, file, gain: 0, pan: 0, rawLine: serializeLayerLine({ kind, name, file }) };
      reserialize({ ...model, layers: [...model.layers, row] });
    },
    removeLayer(name) { reserialize({ ...model, layers: model.layers.filter((l) => l.name !== name) }); },
    reorderLayers(order) {
      const byName = new Map(model.layers.map((l) => [l.name, l]));
      const layers = order.map((n) => byName.get(n)).filter((x): x is ProjectLayerRow => !!x);
      if (layers.length !== model.layers.length) return;
      reserialize({ ...model, layers });
    },
  };
}
