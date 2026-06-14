import { app, BrowserWindow, Menu, dialog, ipcMain } from "electron";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, basename } from "node:path";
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

async function doOpenPath(p: string): Promise<void> {
  const text = await readFile(p, "utf8");
  currentPath = p; dirty = false;
  recent = addRecent(recent, p); await persistRecent();
  buildMenu(); setTitle();
  sendMenu("open", { text, path: p });
}

async function openDialog(): Promise<void> {
  const r = await dialog.showOpenDialog(win!, { properties: ["openFile"], filters: [{ name: "track", extensions: ["track"] }] });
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
    const r = await dialog.showSaveDialog(win!, { filters: [{ name: "track", extensions: ["track"] }] });
    if (r.canceled || !r.filePath) return null;
    currentPath = r.filePath;
  }
  await writeFile(currentPath, text, "utf8");
  dirty = false; recent = addRecent(recent, currentPath); await persistRecent(); buildMenu(); setTitle();
  return currentPath;
});
ipcMain.handle("studio:saveAs", async (_e, text: string) => {
  const r = await dialog.showSaveDialog(win!, { filters: [{ name: "track", extensions: ["track"] }] });
  if (r.canceled || !r.filePath) return null;
  currentPath = r.filePath; await writeFile(currentPath, text, "utf8");
  dirty = false; recent = addRecent(recent, currentPath); await persistRecent(); buildMenu(); setTitle();
  return currentPath;
});
ipcMain.on("studio:setDirty", (_e, d: boolean) => { dirty = d; setTitle(); });

app.whenReady().then(async () => {
  await loadRecent();
  buildMenu();
  await createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) void createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
