import type { Studio } from "@track/studio";

// Instrument selector + a slider per param (units from the model). Changing a slider emits setParam.
export function mountInspector(el: HTMLElement, studio: Studio): { render(): void } {
  let selected = 0;
  function render(): void {
    const m = studio.inspector();
    if (m.instruments.length === 0) { el.innerHTML = `<div class="rname">No instruments</div>`; return; }
    if (selected >= m.instruments.length) selected = 0;
    const inst = m.instruments[selected];
    el.innerHTML =
      `<div class="insts">` + m.instruments.map((i, k) =>
        `<span class="chip ${k === selected ? "sel" : ""}" data-i="${k}">${i.name}</span>`).join("") + `</div>` +
      `<div class="rname">${inst.source}${inst.presetOrWave ? " · " + inst.presetOrWave : ""}</div>` +
      `<div class="params">` + inst.params.map((p) =>
        `<div class="param"><label><span>${p.name}</span><span>${p.present ? p.value : "–"}</span></label>` +
        (() => {
          const min = p.name === "octave" ? -3 : 0;
          const max = p.name === "cutoff" ? 8000 : p.name === "octave" ? 3 : 1;
          const step = p.name === "octave" ? 1 : 0.01;
          return `<input type="range" min="${min}" max="${max}" step="${step}" value="${p.value}" data-pm="${p.name}">`;
        })() +
        `</div>`,
      ).join("") + `</div>`;
  }
  el.addEventListener("click", (e) => {
    const c = (e.target as HTMLElement).closest("[data-i]") as HTMLElement | null;
    if (c) { selected = Number(c.dataset.i); render(); }
  });
  el.addEventListener("input", (e) => {
    const inp = e.target as HTMLInputElement;
    if (!inp.dataset.pm) return;
    const inst = studio.inspector().instruments[selected];
    studio.setParam(inst.name, inp.dataset.pm, Number(inp.value));
  });
  return { render };
}
