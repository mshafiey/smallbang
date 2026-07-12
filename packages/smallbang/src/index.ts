// Public API for the `.track` core library: parsing, the Song IR, import resolution,
// sequencing math, and the sound catalog. The browser audio player (the AudioWorklet
// engine and web/*) is intentionally NOT exported — the library is "everything but audio output".

export { parseTrack } from "./parser/parser";
export type { ParseError, ParseResult } from "./parser/errors";

export { parseProject, isProject } from "./parser/project";
export { renderProject } from "./dsp/renderProject";
export type { ProjectResolver } from "./dsp/renderProject";
export { panGains, bakeClip } from "./dsp/clip";
export type { BakedClip, BakeParams } from "./dsp/clip";
export { planLane, projectEndSamples } from "./dsp/placement";
export type { PlannedPlacement } from "./dsp/placement";
export { songLengthSamples } from "./engine/length";
export type { ScheduleWindow } from "./worklet/schedule";

export { resolveSong } from "./engine/resolveSong";
export type { Resolver, ResolveResult } from "./engine/resolveSong";

export { buildTimeline } from "./engine/timeline";
export type { Frame, Trigger } from "./engine/timeline";

export { noteToFreq, SCALE_FLAVOURS } from "./engine/notes";
export { stepDuration, swingDelay } from "./engine/timing";
export { isGridString, isNoteToken } from "./parser/steps";

export { buildPlayheadMap, selectActiveCells } from "./playhead/playheadMap";
export type { CellSpan, RowGeom, SectionGeom, ActiveCells } from "./playhead/playheadMap";

export { getInstrument, resolveInstrument } from "./sounds/defaults";
export { PRESETS, KITS } from "./sounds/presets";
export { SAMPLES } from "./sounds/samples";

export { renderTrackToWav } from "./dsp/renderTrack";
export type { RenderTrackOptions } from "./dsp/renderTrack";
export { renderSongToSamples, renderSongToWav } from "./dsp/render";
export type { RenderOptions } from "./dsp/render";
export { encodeWav, decodeWav } from "./engine/wav";
export { dbToGain } from "./engine/db";
export { generateDrums } from "./dsp/drumSamples";

export { LANGUAGE_CATALOG } from "./catalog";
export type { LanguageCatalog } from "./catalog";

export { midiToTrack, trackToMidi } from "./midi/index";

export { referencedSamplePacks } from "./ir/referencedSamplePacks";

export { parsePack } from "./parser/pack";
export { loadPack, loadPacks } from "./loader/pack";
export type { FileResolver, PackStatus, LoadPacksResult } from "./loader/pack";
export type { PackSpec, SampledInstrument } from "./ir/types";

export type {
  SongIR, Section, Track, Step, TrackKind, InstrumentSpec, VoiceType, Wave,
  ProjectSpec, LayerSpec, Placement, PlacementLocs, SourceSpan,
} from "./ir/types";
