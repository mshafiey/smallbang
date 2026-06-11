import { basicSetup } from "codemirror";
import { EditorView, Decoration, type DecorationSet } from "@codemirror/view";
import { EditorState, StateField, StateEffect, type Range } from "@codemirror/state";
import { parseTrack, resolveSong, renderSongToWav } from "smallbang";
import { WorkletEngine } from "smallbang/web";
import { buildPlayheadMap, type SectionGeom } from "./playheadMap";
import { fetchModule } from "./modules";
import {
  type Workspace, loadWorkspace, saveWorkspace, makeResolver,
  createFile, renameFile, deleteFile, setActive, setContent,
} from "./workspace";

// Bundled showcase tracks from the engine package, inlined at build time as raw text.
const exampleModules = import.meta.glob(
  "../../../packages/smallbang/examples/*.track",
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;
// Map "human name" -> source, derived from the filename (e.g. "solar-drift" -> "Solar Drift").
const examples: Array<{ key: string; name: string; source: string }> = Object.entries(exampleModules)
  .map(([path, source]) => {
    const key = path.split("/").pop()!.replace(/\.track$/, "");
    const name = key.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return { key, name, source };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

let engine: WorkletEngine;
try {
  engine = await WorkletEngine.create(`${import.meta.env.BASE_URL}track-synth.js`);
} catch (err) {
  document.getElementById("error")!.textContent =
    "Audio engine failed to load — this browser may not support AudioWorklet.";
  throw err;
}
const errorEl = document.getElementById("error")!;
const noticeEl = document.getElementById("notice")!;
const stepEl = document.getElementById("step")!;
const masterInput = document.getElementById("master") as HTMLInputElement;
const tabsEl = document.getElementById("tabs")!;

let ws: Workspace = loadWorkspace();
const resolve = makeResolver(() => ws, fetchModule);

// --- playhead state ---
interface Ev { section: string; posInSection: number; when: number; }
let queue: Ev[] = [];
let lastKey = "";
let playheadMap: Map<string, SectionGeom> = buildPlayheadMap(ws.files[ws.active] ?? "");
let mapValid = true;

const setPlayhead = StateEffect.define<DecorationSet>();
const playheadField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(setPlayhead)) deco = e.value;
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

function clearPlayhead(): void {
  queue = [];
  lastKey = "";
  editor.dispatch({ effects: setPlayhead.of(Decoration.none) });
}

// Resolve imports + parse the active file; apply only if still the latest request.
let reparseToken = 0;
async function reparse(text: string): Promise<void> {
  const token = ++reparseToken;
  const { ir, errors, notices } = await resolveSong(text, resolve);
  if (token !== reparseToken) return;
  if (ir) {
    engine.update(ir);
    errorEl.textContent = "";
    noticeEl.textContent = notices.join("   •   ");
    playheadMap = buildPlayheadMap(text);
    mapValid = true;
  } else {
    const e = errors[0];
    if (errors.length === 1 && e.message === "Song has no tracks to play") {
      errorEl.textContent = "";
      noticeEl.textContent = "This file has no sections to play.";
      engine.stop();
    } else {
      errorEl.textContent = e.line > 0 ? `Line ${e.line}: ${e.message}` : e.message;
      noticeEl.textContent = "";
    }
    mapValid = false;
    clearPlayhead();
  }
}

let debounce: number | undefined;
const editor = new EditorView({
  state: EditorState.create({
    doc: ws.files[ws.active] ?? "",
    extensions: [
      basicSetup,
      playheadField,
      EditorView.updateListener.of((u) => {
        if (!u.docChanged) return;
        ws = setContent(ws, ws.active, u.state.doc.toString());
        window.clearTimeout(debounce);
        debounce = window.setTimeout(() => {
          saveWorkspace(ws);
          reparse(ws.files[ws.active]);
        }, 150);
      }),
    ],
  }),
  parent: document.getElementById("editor")!,
});

function openInEditor(content: string): void {
  editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: content } });
}

function renderTabs(): void {
  tabsEl.replaceChildren();
  for (const name of Object.keys(ws.files)) {
    const tab = document.createElement("button");
    tab.className = "tab" + (name === ws.active ? " active" : "");
    tab.textContent = name;
    tab.addEventListener("click", () => switchTo(name));
    tab.addEventListener("dblclick", () => renameTab(name));
    const x = document.createElement("span");
    x.className = "tab-x";
    x.textContent = "×";
    x.title = "delete";
    x.addEventListener("click", (e) => {
      e.stopPropagation();
      removeTab(name);
    });
    tab.appendChild(x);
    tabsEl.appendChild(tab);
  }
  const add = document.createElement("button");
  add.className = "tab tab-add";
  add.textContent = "+";
  add.title = "new file";
  add.addEventListener("click", addTab);
  tabsEl.appendChild(add);
}

function switchTo(name: string): void {
  if (name === ws.active) return;
  ws = setContent(ws, ws.active, editor.state.doc.toString()); // flush current edits
  ws = setActive(ws, name);
  saveWorkspace(ws);
  openInEditor(ws.files[name]); // triggers the update listener -> reparse
  renderTabs();
}

function addTab(): void {
  ws = setContent(ws, ws.active, editor.state.doc.toString());
  ws = createFile(ws);
  saveWorkspace(ws);
  openInEditor(ws.files[ws.active]);
  renderTabs();
}

function renameTab(name: string): void {
  const to = window.prompt(`Rename "${name}" to:`, name);
  if (!to || to === name) return;
  const r = renameFile(ws, name, to);
  if ("error" in r) {
    noticeEl.textContent = r.error;
    return;
  }
  ws = r;
  saveWorkspace(ws);
  renderTabs();
}

function removeTab(name: string): void {
  const prevActive = ws.active;
  ws = deleteFile(ws, name);
  saveWorkspace(ws);
  if (ws.active !== prevActive) openInEditor(ws.files[ws.active]);
  renderTabs();
}

renderTabs();
reparse(ws.files[ws.active] ?? "");

// The slider is the live master-volume authority. Initialize once from the active file.
const initialIr = parseTrack(ws.files[ws.active] ?? "").ir;
const initialMaster = initialIr ? initialIr.master : 1;
masterInput.value = String(initialMaster);
engine.setMaster(initialMaster);

document.getElementById("play")!.addEventListener("click", () => engine.play());
document.getElementById("stop")!.addEventListener("click", () => {
  engine.stop();
  clearPlayhead();
});
masterInput.addEventListener("input", () => engine.setMaster(Number(masterInput.value)));

// Examples selector: open the chosen showcase track as a fresh workspace tab.
const examplesEl = document.getElementById("examples") as HTMLSelectElement;
for (const ex of examples) {
  const opt = document.createElement("option");
  opt.value = ex.key;
  opt.textContent = ex.name;
  examplesEl.appendChild(opt);
}
examplesEl.addEventListener("change", () => {
  const ex = examples.find((e) => e.key === examplesEl.value);
  examplesEl.value = ""; // reset so the same example can be reopened
  if (!ex) return; // placeholder selected
  ws = setContent(ws, ws.active, editor.state.doc.toString()); // flush current edits
  ws = createFile(ws, ex.key); // unique tab named after the example, becomes active
  ws = setContent(ws, ws.active, ex.source);
  saveWorkspace(ws);
  openInEditor(ws.files[ws.active]); // triggers update listener -> reparse
  renderTabs();
});

const exportBtn = document.getElementById("export") as HTMLButtonElement;
exportBtn.addEventListener("click", async () => {
  const { ir, errors } = await resolveSong(editor.state.doc.toString(), resolve);
  if (!ir) {
    const e = errors[0];
    errorEl.textContent = e ? (e.line > 0 ? `Line ${e.line}: ${e.message}` : e.message) : "Nothing to export.";
    return;
  }
  const label = exportBtn.textContent;
  exportBtn.disabled = true;
  exportBtn.textContent = "Rendering…";
  try {
    errorEl.textContent = "";
    // renderSongToWav returns a Uint8Array view; pass it as a BlobPart (the cast only
    // satisfies the lib's ArrayBufferLike/SharedArrayBuffer typing — the view's own
    // byteOffset/byteLength are honoured, so this is correct even if it were ever a slice).
    const blob = new Blob([renderSongToWav(ir) as BlobPart], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${ws.active}.wav`;
    a.click();
    URL.revokeObjectURL(url);
  } catch {
    errorEl.textContent = "Export failed.";
  } finally {
    exportBtn.disabled = false;
    exportBtn.textContent = label;
  }
});

engine.setOnStep((info) => {
  queue.push({ section: info.section, posInSection: info.posInSection, when: info.when });
  stepEl.textContent = `${info.section} · step ${info.step + 1}`;
});

function buildDecorations(section: string, posInSection: number): DecorationSet {
  const geom = playheadMap.get(section);
  if (!geom) return Decoration.none;
  if (geom.blockTo > editor.state.doc.length) return Decoration.none;
  const ranges: Range<Decoration>[] = [];
  const startLine = editor.state.doc.lineAt(geom.blockFrom).number;
  const endLine = editor.state.doc.lineAt(geom.blockTo).number;
  for (let ln = startLine; ln <= endLine; ln++) {
    const line = editor.state.doc.line(ln);
    ranges.push(Decoration.line({ class: "ph-section" }).range(line.from));
  }
  for (const row of geom.rows) {
    if (row.cells.length === 0) continue;
    const cell = row.cells[posInSection % row.cells.length];
    ranges.push(
      Decoration.mark({ class: cell.firing ? "ph-fire" : "ph-cell" }).range(cell.from, cell.to),
    );
  }
  return Decoration.set(ranges, true);
}

function frameLoop(): void {
  const now = engine.now();
  let latest: Ev | null = null;
  let drained = 0;
  while (drained < queue.length && queue[drained].when <= now) {
    latest = queue[drained];
    drained++;
  }
  if (drained > 0) queue = queue.slice(drained);
  if (latest && mapValid) {
    const key = `${latest.section}:${latest.posInSection}`;
    if (key !== lastKey) {
      lastKey = key;
      editor.dispatch({
        effects: setPlayhead.of(buildDecorations(latest.section, latest.posInSection)),
      });
    }
  }
  requestAnimationFrame(frameLoop);
}
requestAnimationFrame(frameLoop);

(window as unknown as { __editor: EditorView; __ws: () => Workspace }).__editor = editor;
(window as unknown as { __editor: EditorView; __ws: () => Workspace }).__ws = () => ws;
// Test/verify hook: render the active song to a WAV Blob (or null if it has no sections).
(window as unknown as { __exportActive: () => Promise<Blob | null> }).__exportActive = async () => {
  const { ir } = await resolveSong(editor.state.doc.toString(), resolve);
  if (!ir) return null;
  return new Blob([renderSongToWav(ir) as BlobPart], { type: "audio/wav" });
};
