import type { ProjectFileTree, ProjectFileNode } from "./projectFiles";

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function mountExplorer(el: HTMLElement, opts: { onSelect: (rel: string) => void }): {
  render(tree: ProjectFileTree, activeRel: string | undefined, dirtyRels: string[]): void;
} {
  function node(n: ProjectFileNode, activeRel: string | undefined, dirty: Set<string>, indent = false): string {
    const cls = ["fnode", n.editable ? "edit" : "inert", indent ? "indent" : "",
      n.rel === activeRel ? "active" : ""].filter(Boolean).join(" ");
    const dot = dirty.has(n.rel) ? `<span class="dot">●</span>` : "";
    return `<div class="${cls}" data-rel="${esc(n.rel)}" data-editable="${n.editable}">${esc(n.label)}${dot}</div>`;
  }
  function render(tree: ProjectFileTree, activeRel: string | undefined, dirtyRels: string[]): void {
    const dirty = new Set(dirtyRels);
    const group = (title: string, body: string): string => `<div class="fgroup"><h4>${title}</h4>${body}</div>`;
    const packs = tree.packs.map((p) =>
      node(p.manifest, activeRel, dirty) + p.samples.map((s) => node(s, activeRel, dirty, true)).join("")).join("");
    el.innerHTML =
      group("Project", node(tree.project, activeRel, dirty)) +
      group("Layers", tree.layers.map((l) => node(l, activeRel, dirty)).join("") || `<div class="fhint">none</div>`) +
      group("Packs", packs || `<div class="fhint">none</div>`);
  }
  el.addEventListener("click", (e) => {
    const f = (e.target as HTMLElement).closest(".fnode") as HTMLElement | null;
    if (f && f.dataset.editable === "true" && f.dataset.rel) opts.onSelect(f.dataset.rel);
  });
  return { render };
}
