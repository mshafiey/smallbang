// Runs inside the VS Code webview (browser context). Hosts the Web Audio engine and a small
// transport UI. The Play-button click is the in-frame user gesture Web Audio requires to make
// sound; while playing it reports the active step (timed off the audio clock) to the extension.
import { WorkletEngine } from "smallbang/web";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
declare global { interface Window { __workletUri: string } }

type IR = Parameters<WorkletEngine["load"]>[0];

const vscode = acquireVsCodeApi();
let engine: WorkletEngine | undefined;
let enginePromise: Promise<WorkletEngine> | undefined;
let playing = false;
let looping = false;
let currentIr: IR | undefined;
interface Ev { section: string; posInSection: number; step: number; when: number }
let queue: Ev[] = [];
let lastKey = "";

const toggle = document.getElementById("toggle") as HTMLButtonElement;
const statusEl = document.getElementById("status") as HTMLElement;
const titleEl = document.getElementById("title") as HTMLElement;
const closeBtn = document.getElementById("close") as HTMLButtonElement;

// Build the engine at most once. Created from the click handler so the AudioContext starts under
// a user gesture (the browser blocks audio that isn't triggered by an in-frame interaction).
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

async function start(): Promise<void> {
  if (!currentIr) { statusEl.textContent = "No song loaded yet."; return; }
  try {
    const eng = await ensureEngine();
    eng.load(currentIr);
    await eng.play();
    playing = true;
    startLoop();
    toggle.textContent = "⏹ Stop";
    statusEl.textContent = "Playing — edit the file to change it live";
    vscode.postMessage({ type: "started" });
  } catch (err) {
    statusEl.textContent = "Audio failed to start.";
    vscode.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
}

function doStop(): void {
  engine?.stop();
  playing = false;
  looping = false;
  queue = [];
  lastKey = "";
  toggle.textContent = "▶ Play";
  statusEl.textContent = "Stopped";
  vscode.postMessage({ type: "stopped" });
}

toggle.addEventListener("click", () => { playing ? doStop() : void start(); });
closeBtn.addEventListener("click", () => { if (playing) doStop(); vscode.postMessage({ type: "requestClose" }); });

window.addEventListener("message", (e: MessageEvent) => {
  const m = e.data;
  if (m?.type === "load") {
    currentIr = m.ir;
    if (typeof m.title === "string") titleEl.textContent = m.title;
    if (playing) engine?.update(m.ir);
  } else if (m?.type === "update") {
    currentIr = m.ir;
    if (playing) engine?.update(m.ir);
  } else if (m?.type === "stop") {
    if (playing) doStop();
  }
});
