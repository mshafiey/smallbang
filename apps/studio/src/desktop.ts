// The desktop file-glue. Active only when the Electron preload has injected window.studioBridge;
// in the browser getBridge() returns undefined and the web localStorage workspace is used instead.

export type MenuAction = "new" | "open" | "save" | "saveAs";

export interface StudioBridge {
  openInitial(): Promise<{ text: string; path: string } | null>;
  resolveImport(name: string): Promise<string | null>;
  save(text: string): Promise<string | null>;
  saveAs(text: string): Promise<string | null>;
  setDirty(dirty: boolean): void;
  onMenu(cb: (action: MenuAction, data?: { text: string; path: string }) => void): void;
}

// Minimal editor surface wireDesktop needs — main.ts adapts the CodeMirror view to this.
export interface EditorPort { getText(): string; setText(text: string): void }

export function getBridge(): StudioBridge | undefined {
  return (window as unknown as { studioBridge?: StudioBridge }).studioBridge;
}

// Route native menu actions to the editor + bridge. Pure and host-agnostic (testable with stubs).
export function wireDesktop(editor: EditorPort, bridge: StudioBridge): void {
  bridge.onMenu((action, data) => {
    if (action === "open" && data) { editor.setText(data.text); bridge.setDirty(false); }
    else if (action === "new") { editor.setText(""); bridge.setDirty(false); }
    else if (action === "save") { void bridge.save(editor.getText()).then((p) => { if (p) bridge.setDirty(false); }); }
    else if (action === "saveAs") { void bridge.saveAs(editor.getText()).then((p) => { if (p) bridge.setDirty(false); }); }
  });
}
