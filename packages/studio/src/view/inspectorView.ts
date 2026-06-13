// packages/studio/src/view/inspectorView.ts
import type { Studio } from "../studio";
// Thin DOM: per instrument, a preset/wave label + one labeled number input per catalog param.
// On change -> studio.setParam(name, param, +value). Host re-feeds setText to refresh.
export function mountInspector(el: HTMLElement, studio: Studio): void {
  el.innerHTML = "";
  studio.inspector().instruments.forEach((inst) => {
    const box = document.createElement("div"); box.className = "sb-inst";
    box.setAttribute("data-inst", inst.name);
    const head = document.createElement("div"); head.className = "sb-inst-head";
    head.textContent = `${inst.name} (${inst.source}${inst.presetOrWave ? ` ${inst.presetOrWave}` : ""})`;
    box.appendChild(head);
    inst.params.forEach((p) => {
      const label = document.createElement("label");
      label.textContent = `${p.name}${p.unit ? ` (${p.unit})` : ""}`;
      const input = document.createElement("input");
      input.type = "number";
      input.setAttribute("data-param", p.name);
      input.value = String(p.value);
      input.onchange = () => studio.setParam(inst.name, p.name, +input.value);
      label.appendChild(input);
      box.appendChild(label);
    });
    el.appendChild(box);
  });
}
