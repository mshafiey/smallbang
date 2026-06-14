import "./theme.css";
import { basicSetup } from "codemirror";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { createStudio, applyEdit } from "@track/studio";
import { loadWorkspace, saveWorkspace, setContent, type Workspace } from "./workspace";
import { createTransport } from "./transport";
import { mountGrid } from "./panels/grid";
import { mountPiano } from "./panels/piano";
import { mountInspector } from "./panels/inspector";
import { mountMixer } from "./panels/mixer";
import { mountArrangement } from "./panels/arrangement";

let ws: Workspace = loadWorkspace();
let transport: Awaited<ReturnType<typeof createTransport>> | undefined;

// Studio brain: a gesture's Edit is written straight back into the document (one undo step).
const studio = createStudio({
  onEdit: (edit) => {
    const next = applyEdit(view.state.doc.toString(), edit);
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
  },
});

const renderers: Array<() => void> = []; // panels register here (later tasks)
function refresh(text: string): void {
  studio.setText(text);
  document.getElementById("badge")!.toggleAttribute("hidden", !studio.hasError());
  for (const r of renderers) r();
  void transport?.reparse(text);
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

renderers.push(mountGrid(document.getElementById("p-grid")!, studio).render);
renderers.push(mountPiano(document.getElementById("p-piano")!, studio).render);
renderers.push(mountInspector(document.getElementById("p-inspector")!, studio).render);
renderers.push(mountMixer(document.getElementById("p-mixer")!, studio).render);
renderers.push(mountArrangement(document.getElementById("p-arrangement")!, studio).render);

refresh(ws.files[ws.active] ?? "");

createTransport(() => ws).then((t) => {
  transport = t;
  void t.reparse(view.state.doc.toString());
  document.getElementById("play")!.addEventListener("click", () => void t.play());
  document.getElementById("stop")!.addEventListener("click", () => t.stop());
  document.getElementById("export")!.addEventListener("click", () => void t.exportWav());
});

// Exposed for panels + tests.
export { studio, view, renderers, refresh };
