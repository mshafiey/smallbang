// packages/studio/src/webview/studio.ts
import "./theme.css";
import { parseTrack, type SongIR } from "smallbang";
import { createStudio } from "../index";
import { createProjectStudio } from "../project/projectStudio";
import { createHostRpc, type StudioHost, type InboundMessage } from "./host";
import { panelBridgeFromRpc } from "./panelBridge";
import { mountGrid } from "./panels/grid";
import { mountPiano } from "./panels/piano";
import { mountInspector } from "./panels/inspector";
import { mountMixer } from "./panels/mixer";
import { mountArrangement } from "./panels/arrangement";
import { mountProjectPanel } from "./panels/projectPanel";
import { highlightGrid, clearGrid } from "./playhead";

// A minimal slice of WorkletEngine, so tests can inject a fake without Web Audio.
export interface StudioEngine {
  load(ir: SongIR): void;
  update(ir: SongIR): void;
  play(): Promise<void>;
  stop(): void;
  now(): number;
  setOnStep(cb: (i: { section: string; posInSection: number; step: number; when: number }) => void): void;
}

export interface MountStudioOptions {
  workletUri: string;
  // Injectable for tests; defaults to the real WorkletEngine.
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
  <button class="ptab" data-tab="inspector">Inspector</button>
  <button class="ptab" data-tab="mixer">Mixer</button>
  <button class="ptab" data-tab="arrangement">Arrangement</button>
</div>
<div id="panels">
  <div class="pane" data-pane="grid" id="p-grid"></div>
  <div class="pane" data-pane="piano" id="p-piano" hidden></div>
  <div class="pane" data-pane="inspector" id="p-inspector" hidden></div>
  <div class="pane" data-pane="mixer" id="p-mixer" hidden></div>
  <div class="pane" data-pane="arrangement" id="p-arrangement" hidden></div>
</div>
<div id="project-panel" hidden></div>`;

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
  const panelRenders: Record<string, () => void> = {
    grid: mountGrid(gridEl, studio).render,
    piano: mountPiano($("#p-piano"), studio).render,
    inspector: mountInspector($("#p-inspector"), studio).render,
    mixer: mountMixer($("#p-mixer"), studio).render,
    arrangement: mountArrangement($("#p-arrangement"), studio).render,
  };
  const projectPanel = mountProjectPanel($("#project-panel"), projectStudio, bridge);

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
    if (k !== "song") { playToken++; engine?.stop(); playing = false; lastStep = undefined; clearGrid(gridEl); }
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

  // --- transport (live single-song playback; mirrors today's extension behaviour: single-file IR) ---
  const makeEngine = opts.makeEngine ?? (async (uri) => {
    const { WorkletEngine } = await import("smallbang/web");
    const eng = await WorkletEngine.create(uri);
    return eng as unknown as StudioEngine;
  });
  let engine: StudioEngine | undefined;
  let enginePromise: Promise<StudioEngine> | undefined;
  let playing = false;
  let playToken = 0;
  let lastIr: SongIR | undefined;
  const ensureEngine = (): Promise<StudioEngine> => (enginePromise ??= makeEngine(opts.workletUri).then((e) => {
    e.setOnStep((i) => {
      lastStep = { section: i.section, posInSection: i.posInSection };
      if (activeTab === "grid") highlightGrid(studio, gridEl, i.section, i.posInSection);
      $("#step").textContent = `${i.section} · step ${i.step + 1}`;
    });
    engine = e; return e;
  }));
  async function reparse(text: string): Promise<void> {
    const { ir, errors } = parseTrack(text);
    if (ir && errors.length === 0) { lastIr = ir; if (playing) engine?.update(ir); }
  }
  function reportAudioError(err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    const badge = $("#badge");
    badge.textContent = `⚠ audio error: ${message}`;
    badge.removeAttribute("hidden");
    host.post({ type: "error", message });
  }
  $("#play").addEventListener("click", () => {
    if (!lastIr) return;
    const token = ++playToken;
    playing = true;
    void (async () => {
      try {
        const e = await ensureEngine();
        if (token !== playToken) return; // superseded by a Stop or another Play
        e.load(lastIr!);
        await e.play();
      } catch (err) {
        playing = false;
        engine = undefined;
        enginePromise = undefined; // drop the failed engine so the next Play retries cleanly
        reportAudioError(err);
      }
    })();
  });
  $("#stop").addEventListener("click", () => { playToken++; engine?.stop(); playing = false; clearGrid(gridEl); lastStep = undefined; });
  $("#export-song").addEventListener("click", () => { if (docId) host.post({ type: "exportSong", docId }); });
  $("#export-project").addEventListener("click", () => { if (docId) host.post({ type: "exportProject", docId }); });

  host.onMessage((m: InboundMessage) => {
    if (m.type === "rpcResult") { rpc.resolve(m); return; }
    if (m.type === "text") {
      docId = m.docId;
      if (m.kind !== kind) applyKind(m.kind);
      renderText(m.text);
    }
  });

  applyKind("song");
  host.post({ type: "ready" });
}

export type { StudioHost, InboundMessage, OutboundMessage, DocKind, RpcMethod } from "./host";
