import type { SongIR } from "../ir/types";

export interface StepInfo {
  step: number;         // step within the bar (cursor % steps)
  posInSection: number; // position within the current section instance
  section: string;      // playing section name
  when: number;         // AudioContext time this step sounds
}

export interface AudioEngine {
  load(ir: SongIR): void;
  play(): Promise<void>;
  stop(): void;
  update(ir: SongIR): void;
  setMaster(value: number): void;
  setOnStep(cb: (info: StepInfo) => void): void;
  now(): number;
}
