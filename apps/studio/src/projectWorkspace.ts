export interface FileBuffer { text: string; dirty: boolean }
export interface ProjectWorkspace {
  open(rel: string, text: string): void;   // seed a buffer on first load; no-op if present
  has(rel: string): boolean;
  active(): string | undefined;
  setActive(rel: string): void;            // rel must be open
  text(rel: string): string;
  edit(rel: string, text: string): void;   // set text; dirty=true only if changed
  markSaved(rel: string): void;
  dirtyRels(): string[];
}

export function createProjectWorkspace(): ProjectWorkspace {
  const buffers = new Map<string, FileBuffer>();
  let activeRel: string | undefined;
  return {
    open(rel, text) { if (!buffers.has(rel)) buffers.set(rel, { text, dirty: false }); },
    has: (rel) => buffers.has(rel),
    active: () => activeRel,
    setActive(rel) { if (buffers.has(rel)) activeRel = rel; },
    text: (rel) => buffers.get(rel)?.text ?? "",
    edit(rel, text) { const b = buffers.get(rel); if (b && b.text !== text) { b.text = text; b.dirty = true; } },
    markSaved(rel) { const b = buffers.get(rel); if (b) b.dirty = false; },
    dirtyRels: () => [...buffers.entries()].filter(([, b]) => b.dirty).map(([rel]) => rel),
  };
}
