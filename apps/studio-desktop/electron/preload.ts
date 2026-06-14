import { contextBridge, ipcRenderer } from "electron";

// The only surface the renderer gets. Mirrors apps/studio's StudioBridge interface.
contextBridge.exposeInMainWorld("studioBridge", {
  openInitial: () => ipcRenderer.invoke("studio:openInitial"),
  resolveImport: (name: string) => ipcRenderer.invoke("studio:resolveImport", name),
  save: (text: string) => ipcRenderer.invoke("studio:save", text),
  saveAs: (text: string) => ipcRenderer.invoke("studio:saveAs", text),
  exportProject: (text: string) => ipcRenderer.invoke("studio:exportProject", text),
  pickLayerFile: (kind: "note" | "clip") => ipcRenderer.invoke("studio:pickLayerFile", kind),
  readProjectFile: (rel: string) => ipcRenderer.invoke("studio:readProjectFile", rel),
  writeProjectFile: (rel: string, text: string) => ipcRenderer.invoke("studio:writeProjectFile", rel, text),
  checkPacks: (text: string) => ipcRenderer.invoke("studio:checkPacks", text),
  setDirty: (dirty: boolean) => ipcRenderer.send("studio:setDirty", dirty),
  onMenu: (cb: (action: string, data?: unknown) => void) => {
    ipcRenderer.removeAllListeners("studio:menu"); // avoid stacking on a renderer reload
    ipcRenderer.on("studio:menu", (_e, action, data) => cb(action, data));
  },
});
