import type { SongIR } from "../ir/types";
import type { AudioEngine, StepInfo } from "../engine/types";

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
    await ctx.audioWorklet.addModule(workletUrl);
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
