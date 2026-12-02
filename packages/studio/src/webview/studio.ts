// packages/studio/src/webview/studio.ts
import "./theme.css";
import { parseTrack, dbToGain, panGains, bakeClip, planLane, projectEndSamples, songLengthSamples, type SongIR, type ScheduleWindow } from "smallbang-sound-engine";
import { base64ToBytes } from "./bytes";
import { createStudio } from "../index";
import { createProjectStudio } from "../project/projectStudio";
import { createHostRpc, type StudioHost, type InboundMessage, type ProjectBundleLayer, type BundleClip } from "./host";
import { panelBridgeFromRpc } from "./panelBridge";
import { mountGrid } from "./panels/grid";
import { mountPiano } from "./panels/piano";
import { mountInspector } from "./panels/inspector";
import { mountMixer } from "./panels/mixer";
import { mountArrangement } from "./panels/arrangement";
import { mountAi } from "./panels/ai";
import { mountProjectPanel } from "./panels/projectPanel";
import type { TimelineAudition } from "./panels/timeline";
import { highlightGrid, clearGrid } from "./playhead";
import { structuralFingerprint } from "../project/structuralFingerprint";

// A minimal slice of MultiTrackEngine, so tests can inject a fake without Web Audio.
export interface StudioEngine {
  loadProject(layers: { ir: SongIR; gainL: number; gainR: number; windows: ScheduleWindow[] | null }[], clips: { samples: Float32Array; offset: number; gainL: number; gainR: number }[], master: number | null, projectLen: number | null): void;
  swapProject(layers: { ir: SongIR; gainL: number; gainR: number; windows: ScheduleWindow[] | null }[], clips: { samples: Float32Array; offset: number; gainL: number; gainR: number }[], master: number | null, projectLen: number | null): void;
  setClipMix(index: number, gainL: number, gainR: number): void;
  sampleRate: number;
  updateLayer(index: number, ir: SongIR): void;
  setLayerMix(index: number, gainL: number, gainR: number): void;
  setMaster(value: number | null): void;
  seek(pos: number): void;
  play(from?: number): Promise<void>;
  stop(): void;
  now(): number;
  setOnStep(cb: (i: { layer: number; section: string; posInSection: number; step: number; when: number }) => void): void;
  setOnPos(cb: (info: { pos: number; when: number }) => void): void;
}

export interface MountStudioOptions {
  workletUri: string;
  // Injectable for tests; defaults to the real MultiTrackEngine.
  makeEngine?: (workletUri: string) => Promise<StudioEngine>;
}

const SHELL_HTML = `
<div id="bar">
  <button id="play">▶ Play</button><button id="stop">⏹</button>
  <button id="export-song">⤓ WAV</button>
  <button id="export-project" hidden>⤓ Export Project WAV</button>
  <span id="badge" class="badge" hidden>⚠ parse error — showing last valid</span>
  <span id="step" class="pill">step –</span>
</div>
<div id="ptabs">
  <button class="ptab on" data-tab="grid">Step grid</button>
  <button class="ptab" data-tab="piano">Piano roll</button>
  <button class="ptab" data-tab="inspector">Sound</button>
  <button class="ptab" data-tab="mixer">Mixer</button>
  <button class="ptab" data-tab="arrangement">Arrangement</button>
  <button class="ptab" data-tab="ai">AI</button>
</div>
<div id="panels">
  <div class="pane" data-pane="grid" id="p-grid"></div>
  <div class="pane" data-pane="piano" id="p-piano" hidden></div>
  <div class="pane" data-pane="inspector" id="p-inspector" hidden></div>
  <div class="pane" data-pane="mixer" id="p-mixer" hidden></div>
  <div class="pane" data-pane="arrangement" id="p-arrangement" hidden></div>
  <div class="pane" data-pane="ai" id="p-ai" hidden></div>
</div>
<div id="project-panel" hidden></div>`;

// Shared bundle→engine baker for BOTH the initial load (startProject) and the live swap. Decodes
// each clip lane once, plans every lane against the shared project end, and returns everything
// the engine + applyProjectMix need. Clip decode failures are collected, not thrown — a skipped
// clip must keep the rest of the project playing (spec §6).
function bakeBundle(b: { master: number; bpm: number; layers: ProjectBundleLayer[]; clips: BundleClip[] }, e: StudioEngine): {
  built: { layerDocId: string; ir: SongIR; gainL: number; gainR: number; placements: ProjectBundleLayer["placements"] }[];
  layerLoads: { ir: SongIR; gainL: number; gainR: number; windows: { start: number; end: number }[] }[];
  bakedClips: { samples: Float32Array; offset: number; gainL: number; gainR: number }[];
  slotsByLane: { slot: number; placementGain: number }[][];
  projectEnd: number;
  clipErrors: string[];
} {
  const note = b.layers.filter((l) => l.kind === "note");
  const built = note.map((l) => {
    const ir = parseTrack(l.trackText).ir;
    const g = dbToGain(l.gain); const [pl, pr] = panGains(l.pan);
    return { layerDocId: l.layerDocId, ir, gainL: g * pl, gainR: g * pr, placements: l.placements ?? [{ atBeat: 0 }] };
  }).filter((x) => x.ir) as { layerDocId: string; ir: SongIR; gainL: number; gainR: number; placements: ProjectBundleLayer["placements"] }[];
  // Decode each clip lane's body ONCE (a placement-less probe bake yields the raw resampled
  // body); a lane that fails to decode is skipped but surfaced (e.g. non-16-bit WAV) — a
  // silently-dropped clip is indistinguishable from a bug.
  const clipErrors: string[] = [];
  const clipLanes: { c: BundleClip; body: Float32Array }[] = [];
  for (const c of b.clips ?? []) {
    try { clipLanes.push({ c, body: bakeClip(base64ToBytes(c.wav), { placement: {} }, e.sampleRate, b.bpm).samples }); }
    catch (err) { clipErrors.push(`${c.name}: ${err instanceof Error ? err.message : String(err)}`); }
  }
  // Plan every lane against the shared project end (loop-until-next / overlap-cut windows).
  const noteLanes = built.map((l) => ({ placements: l.placements, bodyLen: songLengthSamples(l.ir, e.sampleRate) }));
  const clipLaneBodies = clipLanes.map(({ c, body }) => ({ placements: c.placements ?? [{ atBeat: 0 }], bodyLen: body.length }));
  const projectEnd = projectEndSamples([...noteLanes, ...clipLaneBodies], b.bpm, e.sampleRate);
  const layerLoads = built.map((l, i) => ({
    ir: l.ir, gainL: l.gainL, gainR: l.gainR,
    windows: planLane(noteLanes[i], b.bpm, e.sampleRate, projectEnd)
      .filter((pp) => pp.window > 0)
      .map((pp) => ({ start: pp.offset, end: pp.offset + pp.window })),
  }));
  const bakedClips: { samples: Float32Array; offset: number; gainL: number; gainR: number }[] = [];
  const slotsByLane: { slot: number; placementGain: number }[][] = [];
  clipLanes.forEach(({ c, body }, laneIdx) => {
    const slots: { slot: number; placementGain: number }[] = [];
    for (const pp of planLane(clipLaneBodies[laneIdx], b.bpm, e.sampleRate, projectEnd)) {
      if (pp.window <= 0) continue;
      const baked = bakeClip(body, { placement: pp.placement, laneGain: c.gain, lanePan: c.pan, windowSamples: pp.window }, e.sampleRate, b.bpm);
      slots.push({ slot: bakedClips.length, placementGain: pp.placement.gain ?? 0 });
      bakedClips.push(baked);
    }
    slotsByLane.push(slots);
  });
  return { built, layerLoads, bakedClips, slotsByLane, projectEnd, clipErrors };
}

export function mountStudio(root: HTMLElement, host: StudioHost, opts: MountStudioOptions): void {
  root.innerHTML = SHELL_HTML;
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const rpc = createHostRpc((m) => host.post(m));
  const bridge = panelBridgeFromRpc(rpc);

  let docId = "";
  let kind: "song" | "project" = "song";
  let lastStep: { section: string; posInSection: number } | undefined;

  const studio = createStudio({ onEdit: (edit) => { if (docId) host.post({ type: "edit", docId, edit }); } });
  const projectStudio = createProjectStudio({ onEdit: (edit) => { if (docId) host.post({ type: "edit", docId, edit }); } });

  const gridEl = $("#p-grid");
  const aiPanel = mountAi($("#p-ai"), studio, {
    postPrompt: (prompt) => { if (docId) host.post({ type: "ai-prompt", docId, prompt }); },
    pickFile: (sectionIdx) => { if (docId) host.post({ type: "beatbox-file", docId, sectionIdx }); },
    record: (sectionIdx, bars) => { if (docId) host.post({ type: "beatbox-record", docId, sectionIdx, bars }); },
  });
  const panelRenders: Record<string, () => void> = {
    grid: mountGrid(gridEl, studio).render,
    piano: mountPiano($("#p-piano"), studio).render,
    inspector: mountInspector($("#p-inspector"), studio, { onAudition: auditionSource }).render,
    mixer: mountMixer($("#p-mixer"), studio).render,
    arrangement: mountArrangement($("#p-arrangement"), studio).render,
    ai: aiPanel.render,
  };
  let audition: TimelineAudition = { muted: new Set(), solo: new Set() };
  const projectPanel = mountProjectPanel($("#project-panel"), projectStudio, bridge, {
    onAudition: (a) => { audition = a; applyProjectMix(); },
    onEdit: (edit) => { if (docId) host.post({ type: "edit", docId, edit }); },
    onSeek: (beat) => {
      // Live-seek only when the shown doc IS the playing doc — the panel can follow the user to a
      // different project while audio keeps running, and that doc's ruler must not jump the other
      // project's playback (same docId discipline as swapProjectLive).
      if (playing && kind === "project" && docId === playingDocId && playingBpm != null && engine) {
        engine.seek(Math.round(beat * (60 / playingBpm) * engine.sampleRate));
      } else {
        startAtBeatByDoc.set(docId, beat);     // remembered for the next Play
        projectPanel.setPlayheadBeat(beat);    // park the line where playback will start
      }
    },
  });

  let activeTab = "grid";
  function renderActive(): void { panelRenders[activeTab]?.(); }
  root.querySelectorAll<HTMLElement>("#ptabs .ptab").forEach((btn) =>
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab!;
      root.querySelectorAll("#ptabs .ptab").forEach((b) => b.classList.toggle("on", b === btn));
      root.querySelectorAll<HTMLElement>("#panels .pane").forEach((p) => { p.hidden = p.dataset.pane !== activeTab; });
      renderActive();
      if (activeTab === "grid" && lastStep) highlightGrid(studio, gridEl, lastStep.section, lastStep.posInSection);
      else if (activeTab !== "grid") clearGrid(gridEl);
    }));

  function applyKind(k: "song" | "project"): void {
    // View switches do NOT stop playback — Stop is the only way to halt audio.
    kind = k;
    $("#panels").hidden = k !== "song";
    $("#ptabs").hidden = k !== "song";
    $("#project-panel").hidden = k !== "project";
    ($("#export-project") as HTMLElement).hidden = k !== "project";
    ($("#export-song") as HTMLElement).hidden = k !== "song";
  }

  function renderText(text: string): void {
    if (kind === "project") {
      projectStudio.setText(text);
      $("#badge").toggleAttribute("hidden", !projectStudio.hasError());
      projectPanel.render();
      return;
    }
    studio.setText(text);
    $("#badge").toggleAttribute("hidden", !studio.hasError());
    renderActive();
    void reparse(text);
  }

  // --- transport (multi-track live playback for both song and project modes) ---
  const makeEngine = opts.makeEngine ?? (async (uri) => {
    const { MultiTrackEngine } = await import("smallbang-sound-engine/web");
    return (await MultiTrackEngine.create(uri)) as unknown as StudioEngine;
  });
  let engine: StudioEngine | undefined;
  let enginePromise: Promise<StudioEngine> | undefined;
  let playing = false;
  let playToken = 0;
  let playingBpm: number | null = null;
  const REBUILD_DEBOUNCE_MS = 250;
  let rebuildTimer: ReturnType<typeof setTimeout> | undefined;
  let playingDocId = "";          // the .sb whose bundle is loaded; "" when stopped
  const startAtBeatByDoc = new Map<string, number>();   // play-from marker per project doc, consumed on Play
  let playingFingerprint = "";    // structure of the playing text; updated when a swap LANDS,
                                  // so a lost rebuild request self-heals on the next text push
  let buildSeq = 0;               // stamps each buildProject request; the extension echoes it in
  let lastSwapSeq = 0;            // the bundle so out-of-order bundle arrivals can be dropped
  let lastIr: SongIR | undefined;
  // When playing a project, maps step.layer indices → the originating layer doc.
  let playingLayers: { layerDocId: string; index: number }[] = [];
  // Per clip LANE (source order): the engine slot indices it occupies (one slot per planned
  // placement) with each slot's per-placement gain, so applyProjectMix can re-derive all of them.
  let clipSlotsByLane: { slot: number; placementGain: number }[][] = [];
  const ensureEngine = (): Promise<StudioEngine> => (enginePromise ??= makeEngine(opts.workletUri).then((e) => {
    e.setOnStep((i) => {
      lastStep = { section: i.section, posInSection: i.posInSection };
      // Highlight the grid only when the step belongs to the layer shown in this view.
      // Song mode plays a single layer (index 0) which always corresponds to the shown doc.
      const isShown = playingLayers.length === 0 || playingLayers[i.layer]?.layerDocId === docId;
      if (isShown && activeTab === "grid") highlightGrid(studio, gridEl, i.section, i.posInSection);
      $("#step").textContent = `${i.section} · step ${i.step + 1}`;
    });
    e.setOnPos((i) => {
      // Gate on docId === playingDocId too — the view can be re-pointed to a different project
      // while playback continues, and the position feed must not bleed the playing doc's
      // position onto another shown doc's parked playhead (same discipline as onSeek).
      if (playing && kind === "project" && docId === playingDocId && playingBpm != null) projectPanel.setPlayheadBeat((i.pos / e.sampleRate) * (playingBpm / 60));
    });
    engine = e; return e;
  }));
  async function reparse(text: string): Promise<void> {
    const { ir, errors } = parseTrack(text);
    if (ir && errors.length === 0) { lastIr = ir; if (playing && kind === "song") engine?.updateLayer(0, ir); }
  }
  function reportAudioError(err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    const badge = $("#badge");
    badge.textContent = `⚠ audio error: ${message}`;
    badge.removeAttribute("hidden");
    host.post({ type: "error", message });
    projectPanel.setPlayheadBeat(null);
  }

  // One-shot sound preview for the Sound tab: a tiny throwaway track played through the SAME
  // engine as Play. Never touches the document. playToken supersession means Play/Stop/another
  // audition cancels it, exactly like competing Plays.
  function auditionSource(sourceText: string, voice: "synth" | "sample"): void {
    const row = voice === "sample" ? "p x . . . . . . ." : "p C3 _ _ . . . . .";
    const previewIr = parseTrack(`bpm 120\nsteps 8\n\ninst p = ${sourceText}\n\n[a]\n${row}\n\narrange a`).ir;
    if (!previewIr) return;
    const token = ++playToken;
    playing = false; playingLayers = []; clipSlotsByLane = [];
    void (async () => {
      try {
        const e = await ensureEngine();
        if (token !== playToken) return;
        e.stop();
        e.loadProject([{ ir: previewIr, gainL: 1, gainR: 1, windows: null }], [], null, null);
        await e.play();
        // Stop after the preview body — the engine would otherwise keep going/looping.
        const ms = (songLengthSamples(previewIr, e.sampleRate) / e.sampleRate) * 1000;
        setTimeout(() => { if (token === playToken) { e.stop(); $("#step").textContent = "step –"; } }, ms + 200);
      } catch (err) {
        engine = undefined; enginePromise = undefined; // drop the failed engine (same as Play)
        reportAudioError(err);
      }
    })();
  }

  // Load + play a multi-track project from a bundle of layer texts + baked clips. Note layers
  // play live (compacted note-only indices are what the worklet reports as step.layer) inside
  // their planned placement windows; clip layers are decoded once and baked per planned placement
  // (one engine slot each) at the engine sample rate. The whole project loops at projectEnd.
  async function startProject(b: { docId: string; master: number; bpm: number; layers: ProjectBundleLayer[]; clips: BundleClip[] }): Promise<void> {
    const token = ++playToken;
    playing = true;
    clearTimeout(rebuildTimer);
    playingBpm = b.bpm;
    playingDocId = b.docId;
    playingFingerprint = structuralFingerprint(projectStudio.text()) ?? "";
    try {
      const e = await ensureEngine();
      if (token !== playToken) return;
      const baked = bakeBundle(b, e);
      if (baked.clipErrors.length) reportAudioError(new Error(`clip(s) skipped — ${baked.clipErrors.join("; ")}`));
      playingLayers = baked.built.map((l, i) => ({ layerDocId: l.layerDocId, index: i }));
      clipSlotsByLane = baked.slotsByLane;
      const total = baked.built.length + baked.bakedClips.length;
      $("#step").textContent = `playing ${total} layer(s)`;
      e.loadProject(baked.layerLoads, baked.bakedClips, b.master, baked.projectEnd);
      applyProjectMix();
      const startBeat = startAtBeatByDoc.get(b.docId) ?? 0;
      startAtBeatByDoc.delete(b.docId);                     // consumed — a plain Play next time starts at 0
      await e.play(startBeat > 0 ? Math.round(startBeat * (60 / b.bpm) * e.sampleRate) : 0);
    } catch (err) {
      playing = false;
      engine = undefined;
      enginePromise = undefined;
      reportAudioError(err);
    }
  }

  // Hot-swap the playing project after a structural edit: re-bake the fresh bundle and hand it to
  // the worklet's click-guard swap — the playhead is kept, Play is never re-sent. Failure keeps the
  // OLD state playing (spec §6): report, don't tear down the engine like a failed Play does.
  async function swapProjectLive(b: { docId: string; master: number; bpm: number; layers: ProjectBundleLayer[]; clips: BundleClip[]; seq?: number }): Promise<void> {
    if (!playing || b.docId !== playingDocId) return;
    // Rebuild requests are not serialized in the extension: a slow older build can land AFTER a
    // newer one. Swapping to it would move audio backwards, and since the fingerprint is computed
    // from the CURRENT text the mismatch would never re-arm a corrective rebuild. Drop stale seqs.
    if (b.seq != null && b.seq <= lastSwapSeq) return;
    const token = playToken;
    try {
      const e = await ensureEngine();
      if (!playing || token !== playToken) return;          // Stop/Play won the race mid-bake
      if (b.seq != null && b.seq <= lastSwapSeq) return;    // a newer bundle already landed while awaiting
      const baked = bakeBundle(b, e);
      if (baked.clipErrors.length) reportAudioError(new Error(`clip(s) skipped — ${baked.clipErrors.join("; ")}`));
      e.swapProject(baked.layerLoads, baked.bakedClips, b.master, baked.projectEnd);
      // Bookkeeping only AFTER the engine accepted the swap: a throw above must leave the webview
      // still describing the OLD (and still playing, spec §6) state, or applyProjectMix would push
      // mix values at slot indices the engine doesn't have.
      playingLayers = baked.built.map((l, i) => ({ layerDocId: l.layerDocId, index: i }));
      clipSlotsByLane = baked.slotsByLane;
      playingBpm = b.bpm;
      playingFingerprint = structuralFingerprint(projectStudio.text()) ?? playingFingerprint;
      if (b.seq != null) lastSwapSeq = b.seq;
      applyProjectMix();
    } catch (err) {
      reportAudioError(err);                                 // old state keeps playing
    }
  }

  // Re-derive per-layer mix + master while a project plays, in the compacted note-only order
  // (matching how startProject indexed layers). projectStudio.model() gives gain/pan and a
  // master in dB (limitDb), so convert master with 10^(db/20).
  function applyProjectMix(): void {
    if (!playing) return;
    const audible = (name: string): boolean => (audition.solo.size > 0 ? audition.solo.has(name) : !audition.muted.has(name));
    const model = projectStudio.model();
    const note = model.layers.filter((l) => l.kind === "note");
    // Only live-update the mix when the .sb's layer set still lines up with the loaded set.
    // If they differ (e.g. a layer failed to parse at Play time and was dropped, or a layer was
    // added/removed), the compacted indices no longer align — skip; the mix re-syncs on next Play.
    if (note.length === playingLayers.length) {
      note.forEach((l, i) => { const g = dbToGain(l.gain ?? 0) * (audible(l.name) ? 1 : 0); const [pl, pr] = panGains(l.pan ?? 0); engine?.setLayerMix(i, g * pl, g * pr); });
    }
    const clipModel = model.layers.filter((l) => l.kind === "clip");
    if (clipModel.length === clipSlotsByLane.length) {
      // A clip lane owns one slot per planned placement; the lane fader re-derives every slot,
      // stacking the lane gain with each slot's per-placement gain.
      clipModel.forEach((l, i) => {
        const [pl, pr] = panGains(l.pan ?? 0);
        const mute = audible(l.name) ? 1 : 0;
        for (const s of clipSlotsByLane[i]) {
          const g = dbToGain((l.gain ?? 0) + s.placementGain) * mute;
          engine?.setClipMix(s.slot, g * pl, g * pr);
        }
      });
    }
    if (model.master != null) engine?.setMaster(Math.pow(10, model.master / 20));
  }
  // Debounced structural rebuild of the PLAYING project (coalesces bursts). Posts one buildProject
  // stamped with a fresh monotonic seq; the extension re-bakes and the worklet click-guard-swaps.
  function scheduleRebuild(): void {
    if (!playing) return;
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => { if (playing) host.post({ type: "buildProject", docId: playingDocId, seq: ++buildSeq }); }, REBUILD_DEBOUNCE_MS);
  }

  $("#play").addEventListener("click", () => {
    if (kind === "project") { if (docId) host.post({ type: "playProject", docId }); return; }
    if (!lastIr) return;
    const token = ++playToken;
    playing = true;
    playingLayers = []; // song mode: single centered layer, no project routing
    clipSlotsByLane = [];
    void (async () => {
      try {
        const e = await ensureEngine();
        if (token !== playToken) return; // superseded by a Stop or another Play
        e.loadProject([{ ir: lastIr!, gainL: 1, gainR: 1, windows: null }], [], null, null);
        await e.play();
      } catch (err) {
        playing = false;
        engine = undefined;
        enginePromise = undefined; // drop the failed engine so the next Play retries cleanly
        reportAudioError(err);
      }
    })();
  });
  $("#stop").addEventListener("click", () => { playToken++; engine?.stop(); playing = false; playingLayers = []; clipSlotsByLane = []; clearGrid(gridEl); lastStep = undefined; projectPanel.setPlayheadBeat(null); clearTimeout(rebuildTimer); playingDocId = ""; playingFingerprint = ""; lastSwapSeq = 0; $("#step").textContent = "step –"; });
  $("#export-song").addEventListener("click", () => { if (docId) host.post({ type: "exportSong", docId }); });
  $("#export-project").addEventListener("click", () => { if (docId) host.post({ type: "exportProject", docId }); });

  host.onMessage((m: InboundMessage) => {
    if (m.type === "rpcResult") { rpc.resolve(m); return; }
    if (m.type === "fileChanged") { if (kind === "project") projectPanel.fileChanged(m.rel); if (playing) scheduleRebuild(); return; }
    if (m.type === "projectBundle") { if (m.intent === "swap") void swapProjectLive(m); else void startProject(m); return; }
    if (m.type === "ai-status") { if (m.docId === docId) aiPanel.setStatus(m.state, m.message); return; }
    if (m.type === "beatbox-status") { if (m.docId === docId) aiPanel.setStatus(m.state === "ok" ? "ok" : m.state === "error" ? "error" : "busy", m.message); return; }
    if (m.type === "beatbox-countin") { if (m.docId === docId) aiPanel.countIn(m.beatMs, m.beats); return; }
    if (m.type === "text") {
      if (docId && docId !== m.docId) aiPanel.reset(); // new doc → stale AI status
      docId = m.docId;
      if (m.kind !== kind) applyKind(m.kind);
      renderText(m.text);
      if (playing && (playingLayers.length || clipSlotsByLane.length)) {
        const pl = playingLayers.find((l) => l.layerDocId === docId);
        if (pl) {
          const { ir, errors } = parseTrack(m.text);
          // A structural change to a layer's .track can shift the windowed schedule, so re-plan
          // (scheduleRebuild) in addition to the instant per-layer engine update.
          if (ir && !errors.length) { engine?.updateLayer(pl.index, ir); scheduleRebuild(); }
        } else if (kind === "project") {
          applyProjectMix();                                  // instant path, unchanged
          if (docId === playingDocId) {
            const fp = structuralFingerprint(m.text);
            // Null = mid-typing parse error: keep the old fingerprint and wait for valid text.
            if (fp != null && fp !== playingFingerprint) scheduleRebuild();
          }
        }
      }
    }
  });

  applyKind("song");
  host.post({ type: "ready" });
}

export type { StudioHost, InboundMessage, OutboundMessage, DocKind, RpcMethod } from "./host";
