import type { SongIR } from "../ir/types";
import type { AudioEngine, StepInfo } from "../engine/types";
import type { EnginePort } from "./multiTrackEngine";

// Load the AudioWorklet module. A direct addModule(url) is a CORS *module* fetch; in a sandboxed,
// cross-origin host (e.g. the VS Code webview, whose dist resources live on a separate
// vscode-resource origin) the host can reject that fetch and Play goes silent. So fetch the script
// ourselves (allowed by connect-src) and addModule a same-context blob: URL instead (allowed by the
// blob: CSP entry). Fall back to the direct URL for plain same-origin web hosts where fetch+blob is
// unnecessary or unavailable.
export async function addWorkletModule(ctx: AudioContext, url: string): Promise<void> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`worklet fetch ${url} → HTTP ${res.status}`);
    const code = await res.text();
    const blobUrl = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    try {
      await ctx.audioWorklet.addModule(blobUrl);
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  } catch {
    await ctx.audioWorklet.addModule(url);
  }
}

// AudioEngine backed by the AudioWorklet ("track-synth"). The worklet owns the transport and
// synthesis; this class is a thin bridge: it posts a single-layer project and relays step
// events. The worklet only understands the multi-track protocol (loadProject/updateLayer/...,
// see synthProcessor.ts) — load()/update() wrap a lone IR as a one-layer project so playback
// works, matching MultiTrackEngine's message shapes exactly (kept in sync with it deliberately).
// updateLayer only mutates an *existing* track slot (synthProcessor.ts's "updateLayer" case is a
// no-op if this.tracks[index] doesn't exist yet) — so the first ever load()/update() call must
// bootstrap the track via loadProject, same as Studio's usage of MultiTrackEngine always calls
// loadProject before the first play(). The playground's main.ts only ever calls update() (never
// load()), so update() itself tracks whether a track has been bootstrapped yet.
// The message protocol is exercised through the injected port (testable without Web Audio).
export class WorkletEngine implements AudioEngine {
  private onStep?: (info: StepInfo) => void;
  private ctx?: AudioContext;
  private loaded = false;

  constructor(private readonly port: EnginePort) {
    this.port.onmessage = (e: { data: unknown }) => {
      const m = e.data as { type?: string } & StepInfo;
      if (m && m.type === "step" && this.onStep) {
        this.onStep({ step: m.step, posInSection: m.posInSection, section: m.section, when: m.when });
      }
    };
  }

  static async create(workletUrl = "/track-synth.js"): Promise<WorkletEngine> {
    const ctx = new AudioContext();
    await addWorkletModule(ctx, workletUrl);
    const node = new AudioWorkletNode(ctx, "track-synth", { outputChannelCount: [2] });
    node.connect(ctx.destination);
    const eng = new WorkletEngine(node.port as unknown as EnginePort);
    eng.ctx = ctx;
    return eng;
  }

  load(ir: SongIR): void {
    this.postLoadProject(ir);
  }

  update(ir: SongIR): void {
    if (this.loaded) {
      this.port.postMessage({ type: "updateLayer", index: 0, ir });
    } else {
      this.postLoadProject(ir);
    }
  }

  private postLoadProject(ir: SongIR): void {
    this.port.postMessage({
      type: "loadProject",
      layers: [{ ir, gainL: 1, gainR: 1, windows: null }],
      clips: [],
      master: null,
      projectLen: null,
    });
    this.loaded = true;
  }

  async play(): Promise<void> {
    if (this.ctx?.state === "suspended") await this.ctx.resume();
    this.port.postMessage({ type: "play" });
  }

  stop(): void {
    this.port.postMessage({ type: "stop" });
  }

  setMaster(value: number): void {
    this.port.postMessage({ type: "setMaster", value });
  }

  setOnStep(cb: (info: StepInfo) => void): void {
    this.onStep = cb;
  }

  now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }
}
