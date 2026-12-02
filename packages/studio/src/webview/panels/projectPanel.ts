import type { ProjectStudio } from "../../project/projectStudio";
import { referencedPacks } from "../../project/referencedPacks";
import type { PackStatus } from "smallbang-sound-engine";
import type { PanelBridge } from "../panelBridge";
import { createAssetStore } from "../../timeline/assetStore";
import { mountTimeline, type TimelineAudition } from "./timeline";
import type { Edit } from "../../edit/edits";

export function mountProjectPanel(
  el: HTMLElement, studio: ProjectStudio, bridge: PanelBridge,
  opts: { onAudition?: (a: TimelineAudition) => void; onEdit?: (edit: Edit) => void; onSeek?: (beat: number) => void } = {},
): { render(): void; setPlayheadBeat(beat: number | null): void; fileChanged(rel: string): void } {
  const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let renderToken = 0;

  // Static skeleton, built ONCE: the timeline owns the top slot (and rebuilds its own innerHTML on
  // each render); the bottom bar (add / master / assets) is re-rendered separately below.
  el.innerHTML = `<div class="tl-slot"></div><div class="pp-bottom"></div>`;
  const slot = el.querySelector(".tl-slot") as HTMLElement;
  const bottom = el.querySelector(".pp-bottom") as HTMLElement;

  const assets = createAssetStore(bridge, () => timeline.render());
  const timeline = mountTimeline(slot, studio, assets, opts);

  function renderBottom(): void {
    const m = studio.model();
    const token = ++renderToken;
    bottom.innerHTML =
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
    const list = bottom.querySelector("#assetlist");
    if (!list || token !== renderToken) return; // superseded by a newer render
    if (byPack.size === 0) { list.innerHTML = `<div class="assethint">No sample packs referenced.</div>`; return; }
    const status = await bridge.checkPacks(studio.text());
    if (token !== renderToken) return; // superseded during the checkPacks await
    const byId = new Map(status.map((s) => [s.id, s]));
    list.innerHTML = [...byPack.entries()].map(([pack, refs]) =>
      `<div class="lrow"><div class="lname">${esc(pack)} <span class="tag">pack</span><small>needed by ${esc(refs.join(", "))}</small></div>` +
      packBadge(byId.get(pack)) + `</div>`).join("");
  }

  function render(): void { timeline.render(); renderBottom(); }

  // Bottom-bar gestures only — the timeline owns its own header/zoom/audition events.
  // Commit on "change" (pointer release), not "input": each edit re-renders, so reacting per
  // drag-tick would destroy the slider mid-drag. The native thumb still moves live during the drag.
  bottom.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.hasAttribute("data-master")) studio.setMaster(Number(t.value));
  });
  bottom.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
    if (!b) return;
    const m = studio.model();
    if (b.dataset.add) {
      const kind = b.dataset.add as "note" | "clip";
      void bridge.pickLayerFile(kind).then((r) => {
        if (!r) return;
        const taken = new Set(m.layers.map((l) => l.name));
        let name = r.name || kind; let k = 2; while (taken.has(name)) name = `${r.name}_${k++}`;
        studio.addLayer(kind, name, r.rel);
      });
    }
  });

  return {
    render,
    setPlayheadBeat: (beat) => timeline.setPlayheadBeat(beat),
    fileChanged: (rel) => assets.invalidate(rel),
  };
}
