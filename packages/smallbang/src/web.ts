// Browser entry: live-playback helper layered over the AudioWorklet. Node consumers should
// import from "smallbang-sound-engine" instead (this module references browser-only APIs).
export { WorkletEngine } from "./web/workletEngine";
export type { AudioEngine, StepInfo } from "./engine/types";
export { MultiTrackEngine } from "./web/multiTrackEngine";
export type { MtStepInfo, LayerLoad, BakedClipLoad, EnginePort } from "./web/multiTrackEngine";
