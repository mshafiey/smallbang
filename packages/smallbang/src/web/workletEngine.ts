import type { SongIR } from "../ir/types";
import type { AudioEngine, StepInfo } from "../engine/types";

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
// synthesis; this class is a thin bridge: it posts IR/play/stop/master and relays step events.
export class WorkletEngine implements AudioEngine {
  private onStep?: (info: StepInfo) => void;

  private constructor(
    private ctx: AudioContext,
    private node: AudioWorkletNode,
  ) {
    this.node.port.onmessage = (e: MessageEvent) => {
      const m = e.data;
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
    return new WorkletEngine(ctx, node);
  }

  load(ir: SongIR): void {
    this.node.port.postMessage({ type: "load", ir });
  }

  update(ir: SongIR): void {
    this.node.port.postMessage({ type: "update", ir });
  }

  async play(): Promise<void> {
    if (this.ctx.state === "suspended") await this.ctx.resume();
    this.node.port.postMessage({ type: "play" });
  }

  stop(): void {
    this.node.port.postMessage({ type: "stop" });
  }

  setMaster(value: number): void {
    this.node.port.postMessage({ type: "setMaster", value });
  }

  // Send decoded samples (name -> mono Float32Array at the context's sample rate) to the
  // worklet. They take priority over the built-in drums, like RenderOptions.samples offline.
  setSamples(samples: Record<string, Float32Array>): void {
    this.node.port.postMessage({ type: "samples", samples });
  }

  setOnStep(cb: (info: StepInfo) => void): void {
    this.onStep = cb;
  }

  now(): number {
    return this.ctx.currentTime;
  }
}
