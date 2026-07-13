import type { Studio } from "../../studio";

export interface AiPanelHooks { postPrompt(prompt: string): void; pickFile(sectionIdx: number): void }

// Generators row (instant, local) + whole-song prompt box. The panel never talks to the network:
// Go posts ai-prompt to the host; the extension answers with ai-status which lands in setStatus.
export function mountAi(el: HTMLElement, studio: Studio, hooks: AiPanelHooks): {
  render(): void; setStatus(state: "busy" | "ok" | "error", message: string): void; reset(): void;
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
      `<button class="btbfile" data-kind="file"${dis}>From a WAV file…</button></div>` +
      `<textarea class="aiprompt" rows="3" placeholder="Describe a change — e.g. darker techno beat with a rolling bassline"></textarea>` +
      `<div class="airow"><button class="aigo"${dis}>Go</button><span class="aistatus">${status}</span></div>` +
      `<div class="phint">Generators are instant and local · Go sends the whole song to your configured AI — either way, one Ctrl+Z undoes it</div>`;
    (el.querySelector(".aiprompt") as HTMLTextAreaElement).value = prev;
  }
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.classList.contains("aigen") && !busy) {
      const sec = Number((el.querySelector(".aisec") as HTMLSelectElement | null)?.value ?? 0);
      const style = (el.querySelector(".aistyle") as HTMLSelectElement).value as "house" | "breaks" | "hiphop";
      studio.aiGenerate(t.dataset.kind as "beat" | "bassline" | "melody" | "variation", sec, style);
    } else if (t.classList.contains("aigo") && !busy) {
      const prompt = (el.querySelector(".aiprompt") as HTMLTextAreaElement).value.trim();
      if (prompt) hooks.postPrompt(prompt);
    } else if (t.classList.contains("btbfile") && !busy) {
      const sec = Number((el.querySelector(".aisec") as HTMLSelectElement | null)?.value ?? 0);
      hooks.pickFile(sec);
    }
  });
  return {
    render,
    setStatus(state, message) { busy = state === "busy"; status = message; render(); },
    reset() { busy = false; status = ""; render(); },
  };
}
