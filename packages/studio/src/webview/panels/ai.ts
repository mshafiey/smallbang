import type { Studio } from "../../studio";

export interface AiPanelHooks {
  postPrompt(prompt: string): void;
  pickFile(sectionIdx: number): void;
  record(sectionIdx: number, bars: number): void;
}

// Count-in metronome. Audio OUTPUT works in the webview (only the mic is blocked), so the clicks
// play here; the host records the mic and discards the count-in window by startSec. Injectable so
// the panel wiring is unit-testable without WebAudio.
export type CountInPlayer = (beatMs: number, beats: number) => void;

let actx: (AudioContext | null) = null;
function ensureAudio(): AudioContext | null {
  try {
    const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext });
    const AC = Ctor.AudioContext ?? Ctor.webkitAudioContext;
    if (!AC) return null;
    if (!actx) actx = new AC();
    if (actx.state === "suspended") void actx.resume();
    return actx;
  } catch { return null; }
}
const defaultCountIn: CountInPlayer = (beatMs, beats) => {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t0 = ctx.currentTime;
  for (let i = 0; i < beats; i++) {
    const t = t0 + (i * beatMs) / 1000;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.frequency.value = i === 0 ? 1500 : 1000; // accent beat 1
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(g).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.06);
  }
};

// Generators row (instant, local) + Voice→beat (record / WAV file) + whole-song prompt box. The
// panel never talks to the network and never sees the mic: Record posts beatbox-record to the host,
// which records via ffmpeg; the host answers with beatbox-status (→ setStatus) and beatbox-countin
// (→ countIn, which plays the clicks).
export function mountAi(el: HTMLElement, studio: Studio, hooks: AiPanelHooks, countInPlayer: CountInPlayer = defaultCountIn): {
  render(): void; setStatus(state: "busy" | "ok" | "error", message: string): void; countIn(beatMs: number, beats: number): void; reset(): void;
} {
  let status = "";
  let busy = false;
  function render(): void {
    const prev = (el.querySelector(".aiprompt") as HTMLTextAreaElement | null)?.value ?? "";
    const secs = studio.grid().sections;
    const dis = busy ? " disabled" : ""; // a prompt in flight disables generators too — their edit would collide with the incoming rewrite
    el.innerHTML =
      `<div class="airow">` +
      (secs.length > 1
        ? `<select class="aisec">` + secs.map((s, i) => `<option value="${i}">${s.name || "main"}</option>`).join("") + `</select>`
        : "") +
      `<select class="aistyle"><option value="house">house</option><option value="breaks">breaks</option><option value="hiphop">hiphop</option></select>` +
      `<button class="aigen" data-kind="beat"${dis}>Beat</button><button class="aigen" data-kind="bassline"${dis}>Bassline</button>` +
      `<button class="aigen" data-kind="melody"${dis}>Melody</button><button class="aigen" data-kind="variation"${dis}>Variation</button></div>` +
      `<div class="airow btbrow"><span class="btblabel">Voice → beat</span>` +
      `<button class="btbrec" data-kind="rec"${dis}>● Record</button>` +
      `<select class="btbbars"${dis}><option value="1">1 bar</option><option value="2">2 bars</option></select>` +
      `<button class="btbfile" data-kind="file"${dis}>From a WAV file…</button>` +
      `<span class="btbcountin"></span></div>` +
      `<textarea class="aiprompt" rows="3" placeholder="Describe a change — e.g. darker techno beat with a rolling bassline"></textarea>` +
      `<div class="airow"><button class="aigo"${dis}>Go</button><span class="aistatus">${status}</span></div>` +
      `<div class="phint">Generators are instant and local · Record/WAV turns your voice into a beat · Go sends the whole song to your configured AI — either way, one Ctrl+Z undoes it</div>`;
    (el.querySelector(".aiprompt") as HTMLTextAreaElement).value = prev;
  }
  const section = (): number => Number((el.querySelector(".aisec") as HTMLSelectElement | null)?.value ?? 0);
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.classList.contains("aigen") && !busy) {
      const style = (el.querySelector(".aistyle") as HTMLSelectElement).value as "house" | "breaks" | "hiphop";
      studio.aiGenerate(t.dataset.kind as "beat" | "bassline" | "melody" | "variation", section(), style);
    } else if (t.classList.contains("aigo") && !busy) {
      const prompt = (el.querySelector(".aiprompt") as HTMLTextAreaElement).value.trim();
      if (prompt) hooks.postPrompt(prompt);
    } else if (t.classList.contains("btbrec") && !busy) {
      ensureAudio(); // prime WebAudio inside the user gesture so the later count-in clicks are audible
      const bars = Number((el.querySelector(".btbbars") as HTMLSelectElement | null)?.value ?? 1);
      hooks.record(section(), bars);
    } else if (t.classList.contains("btbfile") && !busy) {
      hooks.pickFile(section());
    }
  });
  return {
    render,
    setStatus(state, message) { busy = state === "busy"; status = message; render(); },
    countIn(beatMs, beats) { countInPlayer(beatMs, beats); },
    reset() { busy = false; status = ""; render(); },
  };
}
