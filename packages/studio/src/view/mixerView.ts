// packages/studio/src/view/mixerView.ts
import type { Studio } from "../studio";
// Thin DOM: per strip pan/duck range sliders + mute/solo buttons; per-fx control input.
export function mountMixer(el: HTMLElement, studio: Studio): void {
  el.innerHTML = "";
  const m = studio.mixer();
  m.strips.forEach((strip) => {
    const box = document.createElement("div"); box.className = "sb-strip";
    box.setAttribute("data-strip", strip.name);
    const head = document.createElement("div"); head.textContent = strip.name; box.appendChild(head);

    const pan = document.createElement("input");
    pan.type = "range"; pan.min = "-1"; pan.max = "1"; pan.step = "0.01";
    pan.setAttribute("data-pan", strip.name); pan.value = String(strip.pan);
    pan.onchange = () => studio.setPan(strip.name, +pan.value);
    box.appendChild(pan);

    const duck = document.createElement("input");
    duck.type = "range"; duck.min = "0"; duck.max = "1"; duck.step = "0.01";
    duck.setAttribute("data-duck", strip.name); duck.value = String(strip.duck);
    duck.onchange = () => studio.setDuck(strip.name, +duck.value);
    box.appendChild(duck);

    const mute = document.createElement("button");
    mute.setAttribute("data-mute", strip.name); mute.textContent = "M";
    mute.onclick = () => studio.setMute(strip.name, !studio.mutedSet().has(strip.name));
    box.appendChild(mute);

    const solo = document.createElement("button");
    solo.setAttribute("data-solo", strip.name); solo.textContent = "S";
    solo.onclick = () => studio.setSolo(strip.name, !studio.soloSet().has(strip.name));
    box.appendChild(solo);

    el.appendChild(box);
  });
  m.fx.forEach((f) => {
    const label = document.createElement("label");
    label.setAttribute("data-fx", `${f.bus}.${f.key}`);
    label.textContent = `${f.bus} ${f.key}`;
    const input = document.createElement("input");
    input.type = "number"; input.value = String(f.value);
    input.onchange = () => studio.setFx(f.bus, f.key, +input.value);
    label.appendChild(input);
    el.appendChild(label);
  });
}
