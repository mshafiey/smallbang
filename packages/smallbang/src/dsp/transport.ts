import type { SongIR, Frame } from "../ir/types";
import { buildTimeline } from "../engine/timeline";
import { stepDuration, swingDelay } from "../engine/timing";
import { TempoMap } from "../engine/tempoMap";

// Pure, sample-driven clock. Walks the timeline on an absolute sample position and reports
// each step fire (its Frame, its step-within-bar, and the sample offset inside the block).
// Loops at the end of the timeline; swaps a pending song at the next bar boundary.
//
// Timing is anchored to `origin`, the absolute sample of the current song's globalStep 0.
// On a bar-boundary swap, `origin` moves to the boundary sample so the new song's step 0
// fires exactly there — seamless across tempo/timeline changes.
export class Transport {
  private timeline: Frame[] = [];
  private pending: SongIR | null = null;
  private bpm = 120;
  private beats = 4;
  private steps = 16;
  private swing = 0;
  private tempoMap: TempoMap | null = null;
  private stepDur = 0;        // cached stepDuration(bpm, steps, beats) — set in load/adopt
  private beatsPerStep = 0;   // cached beats/steps — set in load/adopt

  private cursor = 0;       // index into timeline (wraps)
  private globalStep = 0;   // monotonic step counter for the current song (timing + step-in-bar)
  private origin = 0;       // absolute sample of globalStep 0 for the current song
  private posSamples = 0;   // absolute samples elapsed
  private nextFire = 0;     // absolute sample at which `cursor` fires

  constructor(private sampleRate: number) {}

  load(ir: SongIR): void {
    this.bpm = ir.bpm;
    this.beats = ir.beats;
    this.steps = ir.steps;
    this.swing = ir.swing;
    this.stepDur = stepDuration(this.bpm, this.steps, this.beats);
    this.beatsPerStep = this.beats / this.steps;
    this.tempoMap = ir.lanes?.tempo ? new TempoMap(ir.bpm, ir.lanes.tempo.points) : null;
    this.timeline = buildTimeline(ir);
    this.pending = null;
    this.reset();
  }

  // Queue a new song; adopted (timeline + tempo) at the next bar boundary.
  updatePending(ir: SongIR): void {
    this.pending = ir;
  }

  reset(): void {
    this.cursor = 0;
    this.globalStep = 0;
    this.origin = 0;
    this.posSamples = 0;
    this.nextFire = this.fireSampleFor(0);
  }

  private fireSampleFor(globalStep: number): number {
    const baseSec = this.tempoMap ? this.tempoMap.beatToSeconds(globalStep * this.beatsPerStep) : globalStep * this.stepDur;
    const t = baseSec + swingDelay(globalStep % this.steps, this.stepDur, this.swing);
    return this.origin + Math.round(t * this.sampleRate);
  }

  private adopt(ir: SongIR, boundarySample: number): void {
    this.bpm = ir.bpm;
    this.beats = ir.beats;
    this.steps = ir.steps;
    this.swing = ir.swing;
    this.stepDur = stepDuration(this.bpm, this.steps, this.beats);
    this.beatsPerStep = this.beats / this.steps;
    this.tempoMap = ir.lanes?.tempo ? new TempoMap(ir.bpm, ir.lanes.tempo.points) : null;
    this.timeline = buildTimeline(ir);
    this.pending = null;
    this.origin = boundarySample; // new song's step 0 lands exactly on the bar boundary
    this.globalStep = 0;
    this.cursor = 0;
  }

  // Advance by n samples firing NO triggers — used to re-enter a window mid-way after a swap.
  // Delegates to process() with a no-op callback so all internal counters advance identically.
  fastForward(n: number): void { this.process(n, () => {}); }

  process(count: number, onFire: (frame: Frame, stepInBar: number, offsetInBlock: number) => void): void {
    if (this.timeline.length === 0) {
      this.posSamples += count;
      return;
    }
    const end = this.posSamples + count;
    while (this.nextFire < end) {
      const frame = this.timeline[this.cursor];
      onFire(frame, this.globalStep % this.steps, this.nextFire - this.posSamples);
      this.globalStep++;
      this.cursor++;
      if (this.cursor % this.steps === 0 && this.pending) {
        // Bar boundary with a queued song: the boundary is where the *next* step would have
        // fired under the current timing; re-anchor the new song's step 0 to that sample.
        this.adopt(this.pending, this.fireSampleFor(this.globalStep));
      } else if (this.cursor >= this.timeline.length) {
        this.cursor = 0; // loop the current song
      }
      this.nextFire = this.fireSampleFor(this.globalStep);
    }
    this.posSamples = end;
  }
}
