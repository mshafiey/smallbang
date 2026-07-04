import type { SongIR } from "../ir/types";
import type { ScheduleWindow } from "../worklet/schedule";
import { addWorkletModule } from "./workletEngine";

export interface MtStepInfo { layer: number; step: number; posInSection: number; section: string; when: number }
export interface MtPosInfo { pos: number; when: number }   // absolute project sample + ctx time
export interface LayerLoad { ir: SongIR; gainL: number; gainR: number; windows: ScheduleWindow[] | null }  // null = legacy loop-forever
export interface BakedClipLoad { samples: Float32Array; offset: number; gainL: number; gainR: number }     // `loop` GONE

// The minimal message port surface the engine drives (AudioWorkletNode.port satisfies this).
export interface EnginePort {
  postMessage(message: unknown): void;
  onmessage: ((e: { data: unknown }) => void) | null;
}

// Multi-track live engine. Owns one AudioContext + one "track-synth" node (created in `create`);
// the message protocol is exercised through the injected port (testable without Web Audio).
export class MultiTrackEngine {
  private onStep?: (info: MtStepInfo) => void;
  private onPos?: (info: MtPosInfo) => void;
  private ctx?: AudioContext;

  constructor(private readonly port: EnginePort) {
    this.port.onmessage = (e: { data: unknown }) => {
      const m = e.data as { type?: string } & MtStepInfo;
      if (m && m.type === "step" && this.onStep) {
        this.onStep({ layer: m.layer, step: m.step, posInSection: m.posInSection, section: m.section, when: m.when });
        return;
      }
      if (m && (m as any).type === "pos" && this.onPos) {
        this.onPos({ pos: (m as any).pos, when: (m as any).when });
        return;
      }
    };
  }

  static async create(workletUrl = "/track-synth.js"): Promise<MultiTrackEngine> {
    const ctx = new AudioContext();
    await addWorkletModule(ctx, workletUrl);
    const node = new AudioWorkletNode(ctx, "track-synth", { outputChannelCount: [2] });
    node.connect(ctx.destination);
    const eng = new MultiTrackEngine(node.port as unknown as EnginePort);
    eng.ctx = ctx;
    return eng;
  }

  loadProject(layers: LayerLoad[], clips: BakedClipLoad[], master: number | null, projectLen: number | null): void {
    this.port.postMessage({ type: "loadProject", layers, clips, master, projectLen });
  }

  // Hot-swap the project while keeping the playhead (click-guard fade-out/fade-in handled in worklet).
  swapProject(layers: LayerLoad[], clips: BakedClipLoad[], master: number | null, projectLen: number | null): void {
    this.port.postMessage({ type: "swapProject", layers, clips, master, projectLen });
  }

  setClipMix(index: number, gainL: number, gainR: number): void {
    this.port.postMessage({ type: "setClipMix", index, gainL, gainR });
  }

  get sampleRate(): number { return this.ctx?.sampleRate ?? 44100; }

  updateLayer(index: number, ir: SongIR): void {
    this.port.postMessage({ type: "updateLayer", index, ir });
  }

  setLayerMix(index: number, gainL: number, gainR: number): void {
    this.port.postMessage({ type: "setLayerMix", index, gainL, gainR });
  }

  setMaster(value: number | null): void {
    this.port.postMessage({ type: "setMaster", value });
  }

  async play(from = 0): Promise<void> {
    if (this.ctx?.state === "suspended") await this.ctx.resume();
    this.port.postMessage({ type: "play", from });
  }

  // Jump the playhead to an absolute project sample. While playing the worklet applies it at the
  // next block boundary with the click-guard fade; while stopped it just parks the position.
  seek(pos: number): void {
    this.port.postMessage({ type: "seek", pos });
  }

  stop(): void {
    this.port.postMessage({ type: "stop" });
  }

  setOnStep(cb: (info: MtStepInfo) => void): void {
    this.onStep = cb;
  }

  setOnPos(cb: (info: MtPosInfo) => void): void {
    this.onPos = cb;
  }

  now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }
}
