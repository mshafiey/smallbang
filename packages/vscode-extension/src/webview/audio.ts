// Runs inside the VS Code webview (browser context). Hosts the Web Audio engine and reports
// the active step, timed off the audio clock, back to the extension. No UI.
import { WorkletEngine } from "smallbang/web";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
declare global { interface Window { __workletUri: string } }

const vscode = acquireVsCodeApi();
let engine: WorkletEngine | undefined;
interface Ev { section: string; posInSection: number; step: number; when: number }
let queue: Ev[] = [];
let lastKey = "";

async function ensureEngine(): Promise<WorkletEngine> {
  if (engine) return engine;
  engine = await WorkletEngine.create(window.__workletUri);
  engine.setOnStep((info) =>
    queue.push({ section: info.section, posInSection: info.posInSection, step: info.step, when: info.when }),
  );
  requestAnimationFrame(frameLoop);
  return engine;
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
  requestAnimationFrame(frameLoop);
}

window.addEventListener("message", async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m?.type === "load") { const eng = await ensureEngine(); eng.load(m.ir); }
    else if (m?.type === "update") { engine?.update(m.ir); }
    else if (m?.type === "play") { const eng = await ensureEngine(); await eng.play(); }
    else if (m?.type === "stop") { engine?.stop(); queue = []; lastKey = ""; }
  } catch (err) {
    vscode.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
});

vscode.postMessage({ type: "ready" });
