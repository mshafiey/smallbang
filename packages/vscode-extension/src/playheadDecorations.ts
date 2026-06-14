import * as vscode from "vscode";
import { selectActiveCells, type SectionGeom } from "smallbang";

const firing = vscode.window.createTextEditorDecorationType({
  backgroundColor: new vscode.ThemeColor("editor.findMatchHighlightBackground"),
  borderRadius: "2px",
});
const current = vscode.window.createTextEditorDecorationType({
  backgroundColor: new vscode.ThemeColor("editor.wordHighlightBackground"),
});

export function applyHighlight(
  editor: vscode.TextEditor,
  map: Map<string, SectionGeom>,
  section: string,
  posInSection: number,
): void {
  const active = selectActiveCells(map, section, posInSection);
  if (!active) { clearHighlight(editor); return; }
  const doc = editor.document;
  const docLen = doc.getText().length;
  const fire: vscode.Range[] = [];
  const cur: vscode.Range[] = [];
  for (const c of active.cells) {
    if (c.to > docLen) continue; // stale map between an edit and the next update
    const range = new vscode.Range(doc.positionAt(c.from), doc.positionAt(c.to));
    (c.firing ? fire : cur).push(range);
  }
  editor.setDecorations(firing, fire);
  editor.setDecorations(current, cur);
}

export function clearHighlight(editor: vscode.TextEditor): void {
  editor.setDecorations(firing, []);
  editor.setDecorations(current, []);
}

export function disposeDecorationTypes(): void {
  firing.dispose();
  current.dispose();
}
