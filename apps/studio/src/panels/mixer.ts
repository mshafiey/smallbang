import type { Studio } from "@track/studio";

// One strip per track: pan + duck sliders (→ setPan/setDuck) and audition-only mute/solo toggles.
export function mountMixer(el: HTMLElement, studio: Studio): { render(): void } {
  function render(): void {
    const m = studio.mixer();
    const muted = studio.mutedSet(), solo = studio.soloSet();
    el.innerHTML = `<div class="strips">` + m.strips.map((s) =>
      `<div class="strip"><div class="nm">${s.name}</div>` +
      `<label class="rname">pan ${s.pan.toFixed(2)}</label>` +
      `<input type="range" min="-1" max="1" step="0.01" value="${s.pan}" data-pan="${s.name}">` +
      `<label class="rname">duck ${s.duck.toFixed(2)}</label>` +
      `<input type="range" min="0" max="1" step="0.01" value="${s.duck}" data-duck="${s.name}">` +
      `<div class="ms"><b class="${muted.has(s.name) ? "on" : ""}" data-m="${s.name}">M</b>` +
      `<b class="${solo.has(s.name) ? "on" : ""}" data-s="${s.name}">S</b></div></div>`,
    ).join("") + `</div>`;
  }
  el.addEventListener("input", (e) => {
    const inp = e.target as HTMLInputElement;
    if (inp.dataset.pan) studio.setPan(inp.dataset.pan, Number(inp.value));
    else if (inp.dataset.duck) studio.setDuck(inp.dataset.duck, Number(inp.value));
  });
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.dataset.m) { studio.setMute(t.dataset.m, !studio.mutedSet().has(t.dataset.m)); render(); }
    else if (t.dataset.s) { studio.setSolo(t.dataset.s, !studio.soloSet().has(t.dataset.s)); render(); }
  });
  return { render };
}
