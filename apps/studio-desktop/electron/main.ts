import { app, BrowserWindow, Menu, dialog, ipcMain } from "electron";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { resolve as resolvePath, relative, isAbsolute } from "node:path";
import { parseProject, parseTrack, renderProject, encodeWav, loadPacks, referencedSamplePacks, type ProjectResolver, type PackStatus } from "smallbang";
import { addRecent } from "./recentFiles";

// esbuild bundles this to CommonJS (.cjs); __dirname is the dist-electron/ folder at runtime.
const here = __dirname;
const isDev = process.env.STUDIO_DEV === "1";

let win: BrowserWindow | null = null;
let currentPath: string | null = null;
let dirty = false;
let recent: string[] = [];

const recentPath = () => join(app.getPath("userData"), "recent.json");

async function loadRecent(): Promise<void> {
  try { recent = JSON.parse(await readFile(recentPath(), "utf8")); if (!Array.isArray(recent)) recent = []; }
  catch { recent = []; }
  recent = recent.filter((p) => existsSync(p));
}
async function persistRecent(): Promise<void> {
  await mkdir(dirname(recentPath()), { recursive: true });
  await writeFile(recentPath(), JSON.stringify(recent), "utf8");
}

function setTitle(): void {
  const name = currentPath ? basename(currentPath) : "Untitled";
  win?.setTitle(`${dirty ? "● " : ""}${name} — smallBANG Studio`);
}

function sendMenu(action: string, data?: unknown): void { win?.webContents.send("studio:menu", action, data); }

// Resolve `rel` under baseDir, refusing absolute paths or any that escape the project folder.
function resolveSafe(baseDir: string, rel: string): string {
  const base = resolvePath(baseDir);
  const full = resolvePath(base, rel);
  const r = relative(base, full);
  if (r === "" || r.startsWith("..") || isAbsolute(r)) throw new Error(`layer path escapes project folder: ${rel}`);
  return full;
}

// Discover the sample packs referenced across a project's note layers and load them from disk.
// Convention: a pack `id` lives at <baseDir>/packs/<id>/pack.track with its .wav files relative to
// that folder. All reads go through resolveSafe (no path-escape). Returns the decoded packs (to feed
// renderProject) plus per-pack status (for the Assets panel). Unresolved packs are simply omitted.
async function resolveProjectPacks(projectText: string, baseDir: string, sampleRate: number) {
  const { spec } = parseProject(projectText);
  const ids = new Set<string>();
  if (spec) {
    for (const layer of spec.layers) {
      if (layer.kind !== "note") continue;
      try {
        const text = await readFile(resolveSafe(baseDir, layer.file), "utf8");
        const ir = parseTrack(text).ir;
        if (ir) for (const id of referencedSamplePacks(ir)) ids.add(id);
      } catch { /* unreadable note layer → skip; its packs just won't be discovered here */ }
    }
  }
  const readManifest = async (id: string): Promise<string | null> => {
    try { return await readFile(resolveSafe(baseDir, `packs/${id}/pack.track`), "utf8"); }
    catch { return null; }
  };
  const resolveWav = async (id: string, file: string) =>
    new Uint8Array(await readFile(resolveSafe(baseDir, `packs/${id}/${file}`)));
  return loadPacks([...ids], readManifest, resolveWav, sampleRate);
}

async function doOpenPath(p: string): Promise<void> {
  const text = await readFile(p, "utf8");
  currentPath = p; dirty = false;
  recent = addRecent(recent, p); await persistRecent();
  buildMenu(); setTitle();
  sendMenu("open", { text, path: p });
}

async function openDialog(): Promise<void> {
  const r = await dialog.showOpenDialog(win!, { properties: ["openFile"], filters: [{ name: "smallBANG files", extensions: ["track", "sb"] }] });
  if (!r.canceled && r.filePaths[0]) await doOpenPath(r.filePaths[0]);
}

function buildMenu(): void {
  const recentItems: Electron.MenuItemConstructorOptions[] = recent.length
    ? recent.map((p) => ({ label: p, click: () => void doOpenPath(p) }))
    : [{ label: "(none)", enabled: false }];
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: "File",
      submenu: [
        { label: "New", accelerator: "CmdOrCtrl+N", click: () => { currentPath = null; dirty = false; setTitle(); sendMenu("new"); } },
        { label: "Open…", accelerator: "CmdOrCtrl+O", click: () => void openDialog() },
        { label: "Save", accelerator: "CmdOrCtrl+S", click: () => sendMenu("save") },
        { label: "Save As…", accelerator: "CmdOrCtrl+Shift+S", click: () => sendMenu("saveAs") },
        { label: "Open Recent", submenu: [...recentItems, { type: "separator" as const }, { label: "Clear", click: () => { recent = []; void persistRecent(); buildMenu(); } }] },
        { type: "separator" as const }, { role: "quit" as const },
      ],
    },
    { role: "editMenu" as const },
    { role: "viewMenu" as const },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createWindow(): Promise<void> {
  win = new BrowserWindow({
    width: 1440, height: 900, backgroundColor: "#070a07",
    webPreferences: { preload: join(here, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  if (isDev) await win.loadURL("http://localhost:5173/");
  else await win.loadFile(join(here, "..", "renderer", "index.html"));
}

// IPC: file ops requested by the renderer (via the preload bridge).
ipcMain.handle("studio:openInitial", () => null); // v1: start with an untitled buffer
ipcMain.handle("studio:resolveImport", async (_e, name: string) => {
  if (!currentPath) return null;
  const p = join(dirname(currentPath), `${name}.track`);
  try { return await readFile(p, "utf8"); } catch { return null; }
});
ipcMain.handle("studio:save", async (_e, text: string) => {
  if (!currentPath) {
    const r = await dialog.showSaveDialog(win!, { filters: [{ name: "smallBANG files", extensions: ["track", "sb"] }] });
    if (r.canceled || !r.filePath) return null;
    currentPath = r.filePath;
  }
  await writeFile(currentPath, text, "utf8");
  dirty = false; recent = addRecent(recent, currentPath); await persistRecent(); buildMenu(); setTitle();
  return currentPath;
});
ipcMain.handle("studio:saveAs", async (_e, text: string) => {
  const r = await dialog.showSaveDialog(win!, { defaultPath: currentPath ?? undefined, filters: [{ name: "smallBANG files", extensions: ["track", "sb"] }] });
  if (r.canceled || !r.filePath) return null;
  currentPath = r.filePath; await writeFile(currentPath, text, "utf8");
  dirty = false; recent = addRecent(recent, currentPath); await persistRecent(); buildMenu(); setTitle();
  return currentPath;
});
ipcMain.on("studio:setDirty", (_e, d: boolean) => { dirty = d; setTitle(); });
ipcMain.handle("studio:exportProject", async (_e, text: string) => {
  if (!currentPath) throw new Error("Save the project (.sb) before exporting.");
  const { spec, errors } = parseProject(text);
  if (!spec || errors.length > 0) {
    const f = errors[0];
    throw new Error(f ? `Project error — line ${f.line}: ${f.message}` : "Invalid project file.");
  }
  const baseDir = dirname(currentPath);
  const resolve: ProjectResolver = async (rel) => {
    const p = resolveSafe(baseDir, rel);
    if (rel.toLowerCase().endsWith(".track")) return await readFile(p, "utf8");
    if (rel.toLowerCase().endsWith(".wav")) return new Uint8Array(await readFile(p));
    throw new Error(`Unsupported clip format (only .wav): ${rel}`);
  };
  const { packs } = await resolveProjectPacks(text, baseDir, 44100);
  const [L, R] = await renderProject(spec, resolve, { packs });
  const wav = new Uint8Array(encodeWav([L, R], 44100));
  const def = basename(currentPath).replace(/\.sb$/i, "") + ".wav";
  const r = await dialog.showSaveDialog(win!, { defaultPath: def, filters: [{ name: "wav", extensions: ["wav"] }] });
  if (r.canceled || !r.filePath) return null;
  await writeFile(r.filePath, wav);
  return r.filePath;
});

ipcMain.handle("studio:checkPacks", async (_e, text: string): Promise<PackStatus[]> => {
  if (!currentPath) return []; // unsaved project — no folder to resolve packs against
  const { status } = await resolveProjectPacks(text, dirname(currentPath), 44100);
  return status;
});

ipcMain.handle("studio:pickLayerFile", async (_e, kind: "note" | "clip") => {
  if (!currentPath) return null; // need the .sb folder to make a relative path
  const ext = kind === "note" ? "track" : "wav";
  const r = await dialog.showOpenDialog(win!, { properties: ["openFile"], filters: [{ name: ext, extensions: [ext] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const baseDir = dirname(currentPath);
  let rel: string;
  try { rel = relative(baseDir, r.filePaths[0]); } catch { return null; }
  if (rel.startsWith("..") || rel === "" || isAbsolute(rel)) return null; // must live under the project folder
  rel = rel.split(/[\\/]/).join("/"); // forward slashes in the .sb
  const name = basename(rel).replace(/\.(track|wav)$/i, "").replace(/[^A-Za-z0-9_]/g, "_");
  return { name, rel };
});
ipcMain.handle("studio:readProjectFile", async (_e, rel: string) => {
  if (!currentPath) return null;
  try { return await readFile(resolveSafe(dirname(currentPath), rel), "utf8"); } catch { return null; }
});
ipcMain.handle("studio:writeProjectFile", async (_e, rel: string, text: string): Promise<boolean> => {
  if (!currentPath) return false;
  try { await writeFile(resolveSafe(dirname(currentPath), rel), text, "utf8"); return true; }
  catch { return false; }
});

app.whenReady().then(async () => {
  await loadRecent();
  buildMenu();
  await createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) void createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
