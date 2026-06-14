// Runs inside the VS Code webview (browser context). Hosts the Web Audio engine and reports
// the active step, timed off the audio clock, back to the extension. No UI.
import { WorkletEngine } from "smallbang/web";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
declare global { interface Window { __workletUri: string } }

const vscode = acquireVsCodeApi();
let engine: WorkletEngine | undefined;
let enginePromise: Promise<WorkletEngine> | undefined;
let looping = false;
interface Ev { section: string; posInSection: number; step: number; when: number }
let queue: Ev[] = [];
let lastKey = "";

// Build the engine at most once, even if `load` and `play` arrive back-to-back in the same turn.
function ensureEngine(): Promise<WorkletEngine> {
  enginePromise ??= WorkletEngine.create(window.__workletUri).then((eng) => {
    eng.setOnStep((info) =>
      queue.push({ section: info.section, posInSection: info.posInSection, step: info.step, when: info.when }),
    );
    engine = eng;
    return eng;
  });
  return enginePromise;
}

function startLoop(): void {
  if (!looping) { looping = true; requestAnimationFrame(frameLoop); }
}

function frameLoop(): void {
  if (engine) {
    const now = engine.now();
    let latest: Ev | null = null;
    let drained = 0;
    while (drained < queue.length && queue[drained].when <= now) { latest = queue[drained]; drained++; }
    if (drained > 0) queue = queue.slice(drained);
    if (latest) {
      const key = `${latest.section}:${latest.posInSection}`;
      if (key !== lastKey) {
        lastKey = key;
        vscode.postMessage({ type: "highlight", section: latest.section, posInSection: latest.posInSection, step: latest.step });
      }
    }
  }
  if (looping) requestAnimationFrame(frameLoop);
}

window.addEventListener("message", async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m?.type === "load") { const eng = await ensureEngine(); eng.load(m.ir); }
    else if (m?.type === "update") { engine?.update(m.ir); }
    else if (m?.type === "play") { const eng = await ensureEngine(); startLoop(); await eng.play(); }
    else if (m?.type === "stop") { engine?.stop(); queue = []; lastKey = ""; looping = false; }
  } catch (err) {
    vscode.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
});
