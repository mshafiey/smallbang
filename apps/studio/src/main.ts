import "./theme.css";
import { basicSetup } from "codemirror";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { createStudio, applyEdit, createProjectStudio } from "@track/studio";
import type { ProjectStudio } from "@track/studio";
import { loadWorkspace, saveWorkspace, setContent, type Workspace } from "./workspace";
import { createTransport } from "./transport";
import { mountGrid } from "./panels/grid";
import { mountPiano } from "./panels/piano";
import { mountInspector } from "./panels/inspector";
import { mountMixer } from "./panels/mixer";
import { mountArrangement } from "./panels/arrangement";
import { highlightGrid, clearGrid } from "./playhead";
import { getBridge, wireDesktop, isProjectPath, type EditorPort } from "./desktop";
import { mountProjectPanel } from "./projectPanel";

let ws: Workspace = loadWorkspace();
let transport: Awaited<ReturnType<typeof createTransport>> | undefined;
let lastStep: { section: string; posInSection: number } | undefined;

// Studio brain: a gesture's Edit is written straight back into the document (one undo step).
const studio = createStudio({
  onEdit: (edit) => {
    const next = applyEdit(view.state.doc.toString(), edit);
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
  },
});

let projectMode = false;
let projectStudio: ProjectStudio | undefined;
let projectPanelView: { render(): void } | undefined;
function refresh(text: string): void {
  if (projectMode) {
    projectStudio?.setText(text);
    document.getElementById("badge")!.toggleAttribute("hidden", !projectStudio || !projectStudio.hasError());
    projectPanelView?.render();
    return;
  }
  studio.setText(text);
  document.getElementById("badge")!.toggleAttribute("hidden", !studio.hasError());
  renderActive();
  void transport?.reparse(text);
  if (lastStep && activeTab === "grid") highlightGrid(studio, gridEl, lastStep.section, lastStep.posInSection);
}

const view = new EditorView({
  parent: document.getElementById("editor")!,
  state: EditorState.create({
    doc: ws.files[ws.active] ?? "",
    extensions: [
      basicSetup,
      EditorView.theme({ "&": { fontSize: "13px" }, ".cm-content": { fontFamily: "var(--mono)" } }, { dark: true }),
      EditorView.updateListener.of((u) => {
        if (!u.docChanged) return;
        const text = u.state.doc.toString();
        ws = setContent(ws, ws.active, text);
        saveWorkspace(ws);
        refresh(text);
      }),
    ],
  }),
});

const panelRenders: Record<string, () => void> = {
  grid: mountGrid(document.getElementById("p-grid")!, studio).render,
  piano: mountPiano(document.getElementById("p-piano")!, studio).render,
  inspector: mountInspector(document.getElementById("p-inspector")!, studio).render,
  mixer: mountMixer(document.getElementById("p-mixer")!, studio).render,
  arrangement: mountArrangement(document.getElementById("p-arrangement")!, studio).render,
};
let activeTab = document.querySelector("#ptabs .ptab.on")?.getAttribute("data-tab") ?? "grid";
function renderActive(): void { panelRenders[activeTab]?.(); }
document.querySelectorAll<HTMLElement>("#ptabs .ptab").forEach((btn) =>
  btn.addEventListener("click", () => {
    activeTab = btn.dataset.tab!;
    document.querySelectorAll("#ptabs .ptab").forEach((b) => b.classList.toggle("on", b === btn));
    document.querySelectorAll<HTMLElement>("#ptab-body .pane").forEach((p) => { p.hidden = p.dataset.pane !== activeTab; });
    renderActive();
    if (activeTab === "grid") {
      if (lastStep) highlightGrid(studio, gridEl, lastStep.section, lastStep.posInSection);
    } else {
      clearGrid(gridEl);
    }
  }));

const gridEl = document.getElementById("p-grid")!;
refresh(ws.files[ws.active] ?? "");

createTransport(() => ws).then((t) => {
  transport = t;
  void t.reparse(view.state.doc.toString());
  document.getElementById("play")!.addEventListener("click", () => void t.play());
  document.getElementById("export")!.addEventListener("click", () => void t.exportWav());
  t.onStep((s) => {
    lastStep = { section: s.section, posInSection: s.posInSection };
    if (activeTab === "grid") highlightGrid(studio, gridEl, s.section, s.posInSection);
    document.getElementById("step")!.textContent = `${s.section} · step ${s.step + 1}`;
  });
  document.getElementById("stop")!.addEventListener("click", () => { t.stop(); clearGrid(gridEl); lastStep = undefined; });
});

// Exposed for panels + tests.
export { studio, view, refresh };

const gutter = document.getElementById("gutter")!, splitEl = document.getElementById("split")!;
gutter.addEventListener("mousedown", (e) => {
  e.preventDefault();
  const move = (ev: MouseEvent) => {
    const pct = Math.min(70, Math.max(20, (ev.clientX / splitEl.clientWidth) * 100));
    splitEl.style.gridTemplateColumns = `${pct}% 6px 1fr`;
  };
  const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
  window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
});

const exampleModules = import.meta.glob("../../../packages/smallbang/examples/*.track", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const sel = document.getElementById("examples") as HTMLSelectElement;
for (const [path, src] of Object.entries(exampleModules)) {
  const key = path.split("/").pop()!.replace(/\.track$/, "");
  const o = document.createElement("option"); o.value = key; o.textContent = key; sel.appendChild(o);
  (sel as any)["_" + key] = src;
}
sel.addEventListener("change", () => {
  const src = (sel as any)["_" + sel.value];
  if (src) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: src } });
  sel.value = "";
});

// Desktop host: when running inside Electron, drive files natively instead of the localStorage tabs.
const desktopBridge = getBridge();
if (desktopBridge) {
  const songOnly = ["play", "stop", "export", "examples"].map((id) => document.getElementById(id)!);
  const exportProjectBtn = document.getElementById("export-project") as HTMLButtonElement;
  const panelsEl = document.getElementById("panels")!;
  const tabsEl = document.getElementById("tabs");
  if (tabsEl) tabsEl.style.display = "none"; // native files, not in-app tabs

  const projectPanelEl = document.getElementById("project-panel")!;
  projectStudio = createProjectStudio({
    onEdit: (edit) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: applyEdit(view.state.doc.toString(), edit) } }),
  });
  projectPanelView = mountProjectPanel(projectPanelEl, projectStudio, desktopBridge);

  function setMode(path: string): void {
    projectMode = !!path && isProjectPath(path);
    for (const el of songOnly) el.style.display = projectMode ? "none" : "";
    panelsEl.style.display = projectMode ? "none" : "";
    projectPanelEl.hidden = !projectMode;
    exportProjectBtn.hidden = !projectMode;
    refresh(view.state.doc.toString());
  }

  const port: EditorPort = {
    getText: () => view.state.doc.toString(),
    setText: (t) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: t } }),
  };
  wireDesktop(port, desktopBridge, setMode);
  view.dom.addEventListener("input", () => desktopBridge.setDirty(true));
  exportProjectBtn.addEventListener("click", () => {
    const step = document.getElementById("step")!;
    step.textContent = "exporting…";
    desktopBridge.exportProject(view.state.doc.toString()).then(
      (p) => { step.textContent = p ? `exported → ${p.split(/[\\/]/).pop()}` : "export canceled"; },
      (err) => { step.textContent = `export failed: ${err instanceof Error ? err.message : String(err)}`; },
    );
  });
  void desktopBridge.openInitial().then((r) => { if (r) { port.setText(r.text); setMode(r.path); } });
}
