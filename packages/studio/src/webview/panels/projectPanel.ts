import type { ProjectStudio } from "../../project/projectStudio";
import { referencedPacks } from "../../project/referencedPacks";
import type { PackStatus } from "smallbang";

interface PanelBridge {
  pickLayerFile(kind: "note" | "clip"): Promise<{ name: string; rel: string } | null>;
  readProjectFile(rel: string): Promise<string | null>;
  checkPacks(text: string): Promise<PackStatus[]>;
}

export function mountProjectPanel(el: HTMLElement, studio: ProjectStudio, bridge: PanelBridge): { render(): void } {
  const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let renderToken = 0;
  function rowHTML(l: { name: string; kind: string; file: string; gain: number; pan: number }, i: number, n: number): string {
    return `<div class="lrow"><div class="lname">${l.name} <span class="tag">${l.kind}</span><small>${esc(l.file)}</small></div>` +
      `<input type="range" min="-24" max="6" step="0.5" value="${l.gain}" data-gain="${l.name}" title="gain ${l.gain}dB">` +
      `<input type="range" class="panr" min="-1" max="1" step="0.05" value="${l.pan}" data-pan="${l.name}" title="pan ${l.pan}">` +
      `<div class="rctl"><button data-up="${l.name}" ${i === 0 ? "disabled" : ""}>↑</button>` +
      `<button data-down="${l.name}" ${i === n - 1 ? "disabled" : ""}>↓</button>` +
      `<button data-rm="${l.name}">✕</button></div></div>`;
  }
  function render(): void {
    const m = studio.model();
    const token = ++renderToken;
    el.innerHTML =
      `<div class="ph"><span class="dot"></span>Layers</div>` +
      m.layers.map((l, i) => rowHTML(l, i, m.layers.length)).join("") +
      `<div class="add"><button data-add="note">+ note layer <small>.track</small></button>` +
      `<button data-add="clip">+ clip layer <small>.wav</small></button></div>` +
      `<div class="master">master limit <input type="range" min="-24" max="0" step="0.5" value="${m.master ?? 0}" data-master> <b>${m.master ?? "off"}${m.master != null ? " dB" : ""}</b></div>` +
      `<div class="ph" style="margin-top:16px"><span class="dot"></span>Assets</div>` +
      `<div class="assethint">sample packs — each lives in <b>packs/&lt;id&gt;/pack.track</b> with its <b>.wav</b> samples</div>` +
      `<div id="assetlist"><div class="assethint">scanning…</div></div>`;
    void renderAssets(token, m.layers.filter((l) => l.kind === "note"));
  }
  function packBadge(s: PackStatus | undefined): string {
    if (!s) return `<span class="tag notloaded" title="save the project (.sb) to resolve packs">unsaved</span>`;
    if (s.ok) return `<span class="tag loaded">loaded</span>`;
    const label = s.reason === "missing" ? "not found" : s.reason === "parse-error" ? "manifest error" : "samples missing";
    return `<span class="tag notloaded" title="${esc(s.detail ?? label)}">${label}</span>`;
  }
  async function renderAssets(token: number, noteLayers: { name: string; file: string }[]): Promise<void> {
    const byPack = new Map<string, string[]>();
    for (const l of noteLayers) {
      const text = await bridge.readProjectFile(l.file);
      if (!text) continue;
      for (const p of referencedPacks(text)) { byPack.set(p, [...(byPack.get(p) ?? []), l.name]); }
    }
    const list = el.querySelector("#assetlist");
    if (!list || token !== renderToken) return; // superseded by a newer render
    if (byPack.size === 0) { list.innerHTML = `<div class="assethint">No sample packs referenced.</div>`; return; }
    const status = await bridge.checkPacks(studio.text());
    if (token !== renderToken) return; // superseded during the checkPacks await
    const byId = new Map(status.map((s) => [s.id, s]));
    list.innerHTML = [...byPack.entries()].map(([pack, refs]) =>
      `<div class="lrow"><div class="lname">${esc(pack)} <span class="tag">pack</span><small>needed by ${esc(refs.join(", "))}</small></div>` +
      packBadge(byId.get(pack)) + `</div>`).join("");
  }
  // Commit on "change" (pointer release), not "input": each edit re-renders the panel, so reacting
  // per drag-tick would destroy the slider mid-drag. The native thumb still moves live during the drag.
  el.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.gain) studio.setGain(t.dataset.gain, Number(t.value));
    else if (t.dataset.pan) studio.setPan(t.dataset.pan, Number(t.value));
    else if (t.hasAttribute("data-master")) studio.setMaster(Number(t.value));
  });
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
    if (!b) return;
    const m = studio.model();
    if (b.dataset.rm) studio.removeLayer(b.dataset.rm);
    else if (b.dataset.up || b.dataset.down) {
      const name = (b.dataset.up ?? b.dataset.down)!;
      const order = m.layers.map((l) => l.name);
      const i = order.indexOf(name); const j = b.dataset.up ? i - 1 : i + 1;
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      studio.reorderLayers(order);
    } else if (b.dataset.add) {
      const kind = b.dataset.add as "note" | "clip";
      void bridge.pickLayerFile(kind).then((r) => {
        if (!r) return;
        const taken = new Set(m.layers.map((l) => l.name));
        let name = r.name || kind; let k = 2; while (taken.has(name)) name = `${r.name}_${k++}`;
        studio.addLayer(kind, name, r.rel);
      });
    }
  });
  return { render };
}
