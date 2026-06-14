import type { Studio } from "@track/studio";

const GROUP: Record<string, string> = {
  cutoff: "Filter", resonance: "Filter", hpf: "Filter", hp: "Filter", bp: "Filter", wobble: "Filter",
  attack: "Envelope", decay: "Envelope", sustain: "Envelope", release: "Envelope",
  reverse: "Sample", start: "Sample", speed: "Sample",
};
const GROUP_ORDER = ["Filter", "Envelope", "Shape", "Sample"];
const groupOf = (name: string): string => GROUP[name] ?? "Shape";
function rangeFor(name: string): { min: number; max: number; step: number } {
  if (name === "octave") return { min: -3, max: 3, step: 1 };
  if (name === "cutoff" || name === "hpf") return { min: 0, max: 8000, step: 10 };
  if (name === "unison") return { min: 1, max: 7, step: 1 };
  if (name === "detune") return { min: 0, max: 100, step: 1 };
  return { min: 0, max: 1, step: 0.01 };
}

export function mountInspector(el: HTMLElement, studio: Studio): { render(): void } {
  let selected = 0;
  function render(): void {
    const m = studio.inspector();
    if (m.instruments.length === 0) { el.innerHTML = `<div class="rname">No instruments</div>`; return; }
    if (selected >= m.instruments.length) selected = 0;
    const inst = m.instruments[selected];
    const groups: Record<string, string[]> = {};
    for (const p of inst.params) {
      const r = rangeFor(p.name);
      const cell = `<div class="p"><label><span>${p.name}</span><span>${p.present ? p.value : "–"}</span></label>` +
        `<input type="range" min="${r.min}" max="${r.max}" step="${r.step}" value="${p.value}" data-pm="${p.name}"></div>`;
      (groups[groupOf(p.name)] ??= []).push(cell);
    }
    const groupsHtml = GROUP_ORDER
      .filter((g) => groups[g]?.length && !(g === "Sample" && inst.source !== "sample"))
      .map((g) => `<div class="grp"><h4>${g}</h4><div class="params">${groups[g].join("")}</div></div>`).join("");
    el.innerHTML = `<div class="insts">` + m.instruments.map((i, k) =>
      `<span class="chip ${k === selected ? "sel" : ""}" data-i="${k}">${i.name}</span>`).join("") + `</div>` +
      `<div class="rname">${inst.source}${inst.presetOrWave ? " · " + inst.presetOrWave : ""}</div>` + groupsHtml;
  }
  el.addEventListener("click", (e) => {
    const c = (e.target as HTMLElement).closest("[data-i]") as HTMLElement | null;
    if (c) { selected = Number(c.dataset.i); render(); }
  });
  el.addEventListener("change", (e) => {
    const inp = e.target as HTMLInputElement;
    if (!inp.dataset.pm) return;
    studio.setParam(studio.inspector().instruments[selected].name, inp.dataset.pm, Number(inp.value));
  });
  return { render };
}
