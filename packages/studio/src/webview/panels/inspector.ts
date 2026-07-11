import type { Studio } from "../../studio";
import { WAVE_CARDS, CATEGORIES, voiceOf } from "../../model/soundLibrary";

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

export interface InspectorOptions { onAudition(sourceText: string, voice: "synth" | "sample"): void }

export function mountInspector(el: HTMLElement, studio: Studio, opts: InspectorOptions): { render(): void } {
  let selected = 0;
  let adding = false;               // "+ New" mode: next Use creates an instrument
  let armed: string | null = null;  // last-auditioned source; its card shows Use
  let selectNameNext: string | null = null; // select this instrument on the render after a + New

  const norm = (s?: string): string => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

  function cardHtml(src: string, label: string, current: string): string {
    const cur = !adding && norm(src) === current ? " cur" : "";
    const arm = armed === src ? " armed" : "";
    return `<button class="scard${cur}${arm}" data-src="${src}">${label}` +
      (armed === src ? `<span class="use" data-use="${src}">Use</span>` : "") + `</button>`;
  }
  function browserHtml(current: string): string {
    const waves = `<div class="sgrp"><h4>Waves</h4><div class="scards">` +
      WAVE_CARDS.map((w) => cardHtml(w, w, current)).join("") + `</div></div>`;
    const groups = CATEGORIES.map((c) => `<div class="sgrp"><h4>${c.name}</h4><div class="scards">` +
      c.presets.map((p) => cardHtml(`preset ${p}`, p, current)).join("") + `</div></div>`).join("");
    return `<div class="sbrowser">${waves}${groups}</div>`;
  }

  function render(): void {
    const m = studio.inspector();
    if (selectNameNext) {
      const i = m.instruments.findIndex((x) => x.name === selectNameNext);
      if (i >= 0) { selected = i; adding = false; selectNameNext = null; }
    }
    if (selected >= m.instruments.length) selected = 0;
    if (m.instruments.length === 0) adding = true;
    const chips = `<div class="insts">` + m.instruments.map((i, k) =>
      `<span class="chip ${!adding && k === selected ? "sel" : ""}" data-i="${k}">${i.name}</span>`).join("") +
      `<span class="chip new ${adding ? "sel" : ""}" data-new>+ New</span></div>`;
    const inst = adding ? undefined : m.instruments[selected];
    const head = adding
      ? `<div class="rname">New instrument — click a sound to hear it, Use to create it</div>`
      : `<div class="rname">${inst!.source}${inst!.presetOrWave ? " · " + inst!.presetOrWave : ""}</div>`;
    let groupsHtml = "";
    if (inst) {
      const groups: Record<string, string[]> = {};
      for (const p of inst.params) {
        const r = rangeFor(p.name);
        const cell = `<div class="p"><label><span>${p.name}</span><span>${p.present ? p.value : "–"}</span></label>` +
          `<input type="range" min="${r.min}" max="${r.max}" step="${r.step}" value="${p.value}" data-pm="${p.name}"></div>`;
        (groups[groupOf(p.name)] ??= []).push(cell);
      }
      groupsHtml = GROUP_ORDER
        .filter((g) => groups[g]?.length && !(g === "Sample" && inst.source !== "sample"))
        .map((g) => `<div class="grp"><h4>${g}</h4><div class="params">${groups[g].join("")}</div></div>`).join("");
    }
    el.innerHTML = chips + head + browserHtml(norm(inst?.sourceText)) + groupsHtml +
      `<div class="phint">Click a sound = hear it · Use = ${adding ? "create a new instrument" : "apply it"} · sliders fine-tune</div>`;
  }

  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const use = t.closest("[data-use]") as HTMLElement | null;
    if (use) { // must run before the [data-src] branch — the Use button nests inside the card
      const src = use.dataset.use!;
      if (adding) { const name = studio.addInstrument(src); if (name) selectNameNext = name; }
      else studio.setSound(studio.inspector().instruments[selected].name, src);
      armed = null;
      return; // the doc round-trip re-renders with the new state
    }
    const card = t.closest("[data-src]") as HTMLElement | null;
    if (card) { const src = card.dataset.src!; opts.onAudition(src, voiceOf(src)); armed = src; render(); return; }
    if (t.closest("[data-new]")) { adding = true; armed = null; render(); return; }
    const c = t.closest("[data-i]") as HTMLElement | null;
    if (c) { selected = Number(c.dataset.i); adding = false; armed = null; render(); }
  });
  el.addEventListener("change", (e) => {
    const inp = e.target as HTMLInputElement;
    if (!inp.dataset.pm) return;
    studio.setParam(studio.inspector().instruments[selected].name, inp.dataset.pm, Number(inp.value));
  });
  return { render };
}
