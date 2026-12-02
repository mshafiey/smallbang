import type { Resolver } from "smallbang-sound-engine";
import { SEED_TRACK } from "./seed";

export interface Workspace {
  active: string;
  files: Record<string, string>;
}

const SYNTHS = `inst lead = preset brightlead cutoff 3200 reverb 0.25 pan -0.2
inst bass = preset reese
inst pad  = preset softpad reverb 0.45
`;

const PARTS = `[bridge x2]
kick  x.......x.......
clap  ....x.......x...
lead  C4 . E4 . G4 . E4 . C4 . E4 . G4 . B4 .
`;

export const DEFAULT_WORKSPACE: Workspace = {
  active: "song",
  files: { song: SEED_TRACK, synths: SYNTHS, parts: PARTS },
};

const KEY = "track.workspace";

function clone(ws: Workspace): Workspace {
  return { active: ws.active, files: { ...ws.files } };
}

function uniqueName(files: Record<string, string>, base: string): string {
  if (!(base in files)) return base;
  let i = 2;
  while (`${base}${i}` in files) i++;
  return `${base}${i}`;
}

export function createFile(ws: Workspace, base = "untitled"): Workspace {
  const name = uniqueName(ws.files, base);
  const next = clone(ws);
  next.files[name] = "";
  next.active = name;
  return next;
}

export function renameFile(ws: Workspace, from: string, to: string): Workspace | { error: string } {
  const trimmed = to.trim();
  if (!trimmed) return { error: "Name cannot be empty" };
  if (!(from in ws.files)) return { error: `No file "${from}"` };
  if (trimmed !== from && trimmed in ws.files) return { error: `"${trimmed}" already exists` };
  const next = clone(ws);
  const content = next.files[from];
  delete next.files[from];
  next.files[trimmed] = content;
  if (next.active === from) next.active = trimmed;
  return next;
}

export function deleteFile(ws: Workspace, name: string): Workspace {
  if (Object.keys(ws.files).length <= 1) return ws; // refuse the last file
  if (!(name in ws.files)) return ws;
  const next = clone(ws);
  delete next.files[name];
  if (next.active === name) next.active = Object.keys(next.files)[0];
  return next;
}

export function setActive(ws: Workspace, name: string): Workspace {
  if (!(name in ws.files)) return ws;
  const next = clone(ws);
  next.active = name;
  return next;
}

export function setContent(ws: Workspace, name: string, content: string): Workspace {
  if (!(name in ws.files)) return ws;
  const next = clone(ws);
  next.files[name] = content;
  return next;
}

export function loadWorkspace(): Workspace {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return clone(DEFAULT_WORKSPACE);
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed && typeof parsed === "object" &&
      typeof (parsed as Workspace).active === "string" &&
      (parsed as Workspace).files && typeof (parsed as Workspace).files === "object" &&
      Object.keys((parsed as Workspace).files).length > 0 &&
      (parsed as Workspace).active in (parsed as Workspace).files
    ) {
      const p = parsed as Workspace;
      return { active: p.active, files: { ...p.files } };
    }
    return clone(DEFAULT_WORKSPACE);
  } catch {
    return clone(DEFAULT_WORKSPACE);
  }
}

export function saveWorkspace(ws: Workspace): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ws));
  } catch {
    /* ignore unavailable/quota */
  }
}

// Resolver that checks the current workspace's files first, then a fallback (bundled modules).
export function makeResolver(getWs: () => Workspace, fallback: Resolver): Resolver {
  return async (name) => {
    const files = getWs().files;
    return Object.prototype.hasOwnProperty.call(files, name) ? files[name] : fallback(name);
  };
}
