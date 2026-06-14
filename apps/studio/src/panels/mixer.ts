import type { Studio } from "@track/studio";

// One full-width row per track (pan · duck · M/S) + an FX line. Sliders commit on "change" (release)
// so a drag doesn't trigger a re-render that destroys the slider mid-drag. M/S are audition-only.
function fxMax(key: string): { max: number; step: number } {
  if (key === "sync") return { max: 16, step: 1 };
  if (key === "time") return { max: 2, step: 0.01 };
  return { max: 1, step: 0.01 };
}
export function mountMixer(el: HTMLElement, studio: Studio): { render(): void } {
  function render(): void {
    const m = studio.mixer();
    const muted = studio.mutedSet(), solo = studio.soloSet();
    const rows = m.strips.map((s) =>
      `<div class="mrow"><div class="nm">${s.name}</div>` +
      `<div class="mc"><div class="lab">pan ${s.pan.toFixed(2)}</div><input type="range" min="-1" max="1" step="0.05" value="${s.pan}" data-pan="${s.name}"></div>` +
      `<div class="mc"><div class="lab">duck ${s.duck.toFixed(2)}</div><input type="range" min="0" max="1" step="0.05" value="${s.duck}" data-duck="${s.name}"></div>` +
      `<div class="ms"><b class="${muted.has(s.name) ? "m" : ""}" data-m="${s.name}">M</b><b class="${solo.has(s.name) ? "s" : ""}" data-s="${s.name}">S</b></div></div>`).join("");
    const fx = m.fx.length
      ? `<div class="fxbar">` + m.fx.map((f) => { const r = fxMax(f.key);
          return `<span class="fxc">${f.bus} ${f.key} <input type="range" min="0" max="${r.max}" step="${r.step}" value="${f.value}" data-fx="${f.bus}.${f.key}"></span>`; }).join("") + `</div>`
      : "";
    el.innerHTML = rows + fx;
  }
  el.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.pan) studio.setPan(t.dataset.pan, Number(t.value));
    else if (t.dataset.duck) studio.setDuck(t.dataset.duck, Number(t.value));
    else if (t.dataset.fx) { const [bus, key] = t.dataset.fx.split("."); studio.setFx(bus as "delay" | "reverb" | "master", key, Number(t.value)); }
  });
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.dataset.m) { studio.setMute(t.dataset.m, !studio.mutedSet().has(t.dataset.m)); render(); }
    else if (t.dataset.s) { studio.setSolo(t.dataset.s, !studio.soloSet().has(t.dataset.s)); render(); }
  });
  return { render };
}
