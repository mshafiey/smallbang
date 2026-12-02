import * as vscode from "vscode";
import { randomBytes } from "crypto";
import * as path from "path";
import * as os from "os";
import { parseProject, parseTrack, renderProject, renderSongToWav, encodeWav, type ProjectResolver } from "smallbang-sound-engine";
import { type Edit, bytesToBase64, voiceToRows, deriveGridModel, deriveInspectorModel } from "@track/studio";
import { applyEditToText, safeRel, projectLayerList, projectClipList } from "./studioPanelCore";
import { resolveProjectPacks } from "./projectPacks";
import { callLLM, type AiConfig } from "./ai/providers";
import { runAiEdit } from "./ai/aiPipeline";
import { findFfmpeg, installHint } from "./beatbox/ffmpeg";
import { recordMic, enumerateInputs } from "./beatbox/record";

function docKind(uri: vscode.Uri): "song" | "project" { return uri.path.toLowerCase().endsWith(".sb") ? "project" : "song"; }

const MAX_ASSET_BYTES = 32 * 1024 * 1024;

interface RpcMsg { type: "rpc"; reqId: string; method: string; payload: any }

export class StudioPanel {
  private panel: vscode.WebviewPanel | undefined;
  private current: vscode.TextDocument | undefined;
  private applyChain: Promise<void> = Promise.resolve();
  private pushTimer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;
  private aiBusy = false;
  private beatboxBusy = false;
  private watcher: vscode.FileSystemWatcher | undefined;
  private watchedDir: string | undefined;
  constructor(private readonly ctx: vscode.ExtensionContext) {}

  dispose(): void {
    this.disposed = true; clearTimeout(this.pushTimer); this.panel?.dispose(); this.panel = undefined;
    this.watcher?.dispose(); this.watcher = undefined;
  }

  // Show the panel for `doc` and push its text. Creates the panel on first use.
  show(doc: vscode.TextDocument): void {
    this.current = doc;
    this.ensure().reveal(vscode.ViewColumn.Beside, true);
    this.push();
  }

  // Follow-active: if the panel exists and `doc` is a track/sb, switch to it.
  follow(doc: vscode.TextDocument | undefined): void {
    if (!this.panel || !doc) return;
    if (doc.uri.scheme !== "file") return;
    if (!/\.(track|sb)$/i.test(doc.uri.path)) return; // leave panel on last doc
    this.current = doc;
    this.push();
  }

  onDocChange(e: vscode.TextDocumentChangeEvent): void {
    if (!this.panel || !this.current || e.document !== this.current) return;
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => this.push(), 180);
  }

  private push(): void {
    if (!this.panel || !this.current) return;
    const uri = this.current.uri;
    this.panel.title = `smallBANG · ${path.basename(uri.fsPath)}`;
    this.panel.webview.postMessage({
      type: "text", docId: uri.toString(), kind: docKind(uri),
      text: this.current.getText(),
    });
    this.ensureWatcher();
  }

  // Watch the current project's folder for asset changes; the webview invalidates its caches.
  private ensureWatcher(): void {
    if (!this.panel || !this.current) return;
    const dir = path.dirname(this.current.uri.fsPath);
    if (this.watchedDir === dir) return;
    this.watcher?.dispose();
    this.watchedDir = dir;
    this.watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(dir, "**/*.{wav,track}"));
    const post = (uri: vscode.Uri): void => {
      const rel = safeRel(path.relative(dir, uri.fsPath));
      if (rel != null) this.panel?.webview.postMessage({ type: "fileChanged", rel });
    };
    this.watcher.onDidChange(post);
    this.watcher.onDidCreate(post);
    this.watcher.onDidDelete(post);
  }

  private baseDir(): string {
    if (!this.current) throw new Error("no active document");
    return path.dirname(this.current.uri.fsPath);
  }
  private fileUriIn(baseDir: string, rel: string): vscode.Uri | null {
    const r = safeRel(rel); if (r == null) return null;
    return vscode.Uri.file(path.join(baseDir, r));
  }
  private async readTextIn(baseDir: string, rel: string): Promise<string | null> {
    const uri = this.fileUriIn(baseDir, rel); if (!uri) return null;
    try { return Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8"); } catch { return null; }
  }
  private async readBytesIn(baseDir: string, rel: string): Promise<Uint8Array> {
    const uri = this.fileUriIn(baseDir, rel); if (!uri) throw new Error(`bad path: ${rel}`);
    return vscode.workspace.fs.readFile(uri);
  }

  private async onMessage(m: any): Promise<void> {
    if (m?.type === "ready") { this.push(); return; }
    if (m?.type === "error") { vscode.window.showErrorMessage(`smallBANG audio: ${m.message}`); return; }
    if (m?.type === "edit") return this.applyEdit(m.docId, m.edit);
    if (m?.type === "ai-prompt") return this.onAiPrompt(m);
    if (m?.type === "beatbox-file") return this.onBeatboxFile(m);
    if (m?.type === "beatbox-record") return this.onBeatboxRecord(m);
    if (m?.type === "exportSong") return this.exportSong();
    if (m?.type === "exportProject") return this.exportProject();
    if (m?.type === "playProject") return this.playProject();
    if (m?.type === "buildProject") return this.playProject("swap", m.docId, m.seq);
    if (m?.type === "rpc") return this.onRpc(m);
  }

  private applyEdit(docId: string, edit: Edit): Promise<void> {
    this.applyChain = this.applyChain.then(() => this.doApplyEdit(docId, edit)).catch(() => {});
    return this.applyChain;
  }
  private async doApplyEdit(docId: string, edit: Edit): Promise<void> {
    if (this.disposed || !this.current || this.current.uri.toString() !== docId) { this.push(); return; } // stale → resync
    const next = applyEditToText(this.current.getText(), edit);
    const we = new vscode.WorkspaceEdit();
    const full = new vscode.Range(this.current.positionAt(0), this.current.positionAt(this.current.getText().length));
    we.replace(this.current.uri, full, next);
    await vscode.workspace.applyEdit(we); // change event → onDocChange → push
  }

  private postAiStatus(docId: string, state: "busy" | "ok" | "error", message: string): void {
    this.panel?.webview.postMessage({ type: "ai-status", docId, state, message });
  }

  // Whole-song LLM edit. One prompt in flight per panel. Per the spec, if the doc changed while
  // the model was thinking the result still applies (the user asked for a whole-song rewrite;
  // one Ctrl+Z restores the pre-apply text INCLUDING those newer edits) — but the status message
  // says so. Only a doc switch/dispose aborts the apply: the target is gone.
  private async onAiPrompt(m: { docId: string; prompt: string }): Promise<void> {
    if (this.aiBusy) return;
    if (!this.current || this.current.uri.toString() !== m.docId) {
      this.postAiStatus(m.docId, "error", "Studio switched files — try again."); return;
    }
    const conf = vscode.workspace.getConfiguration("smallbang.ai");
    const provider = conf.get<string>("provider", "anthropic") as AiConfig["provider"];
    const cfg: AiConfig = {
      provider,
      model: conf.get<string>("model", "claude-sonnet-5"),
      baseUrl: conf.get<string>("baseUrl", ""),
      apiKey: (await this.ctx.secrets.get(`smallbang.ai.apiKey.${provider}`)) ?? "",
    };
    if (!cfg.apiKey) {
      this.postAiStatus(m.docId, "error", `No API key for ${provider} — run "smallBANG: Set AI API Key".`); return;
    }
    this.aiBusy = true;
    this.postAiStatus(m.docId, "busy", "Thinking…");
    const before = this.current.getText();
    try {
      const result = await runAiEdit(before, m.prompt,
        (system, user) => callLLM(cfg, system, user),
        (t) => {
          const { ir, errors } = parseTrack(t, { source: true });
          return { ok: !!ir && errors.length === 0, errors: errors.map((e) => (e as { message?: string })?.message ?? String(e)) };
        });
      if (this.disposed || !this.current || this.current.uri.toString() !== m.docId)
        throw new Error("Studio switched files while the AI was working — nothing applied.");
      const changed = this.current.getText() !== before;
      await this.applyEdit(m.docId, { replaceAll: result });
      this.postAiStatus(m.docId, "ok", changed
        ? "Applied over your newer edits — Ctrl+Z restores them"
        : "Applied — Ctrl+Z to undo");
    } catch (e) {
      this.postAiStatus(m.docId, "error", e instanceof Error ? e.message : String(e));
    } finally { this.aiBusy = false; }
  }

  private postBeatboxStatus(docId: string, state: "setup" | "recording" | "analyzing" | "ok" | "error", message: string): void {
    this.panel?.webview.postMessage({ type: "beatbox-status", docId, state, message });
  }

  // Phase-1 voice-to-rhythm: pick a WAV, turn it into kick/snare/hat rows in the target section
  // as ONE ReplaceAll (one undo). Same host->apply path the mic recorder will reuse.
  private async onBeatboxFile(m: { docId: string; sectionIdx: number }): Promise<void> {
    if (this.beatboxBusy) return;
    if (!this.current || this.current.uri.toString() !== m.docId) {
      this.postBeatboxStatus(m.docId, "error", "Studio switched files — try again."); return;
    }
    // Go busy BEFORE the picker so the button is disabled for the whole operation (the dialog can
    // sit open a long time); a cancel resets to idle so the button re-enables.
    this.beatboxBusy = true;
    this.postBeatboxStatus(m.docId, "analyzing", "Choose a WAV file…");
    try {
      const picks = await vscode.window.showOpenDialog({ canSelectMany: false, openLabel: "Voice → beat", filters: { "WAV audio": ["wav"] } });
      if (!picks || !picks[0]) { this.postBeatboxStatus(m.docId, "ok", ""); return; }
      this.postBeatboxStatus(m.docId, "analyzing", "Analyzing…");
      const bytes = await vscode.workspace.fs.readFile(picks[0]);
      // bars 0 → auto-derive the bar count from the WAV length; no count-in in the file path, so
      // only correct sub-step jitter ("nearest") rather than forcing the first hit to the downbeat.
      await this.applyBeatboxWav(m.docId, bytes, m.sectionIdx, 0, 0, "nearest");
    } catch (e) {
      this.postBeatboxStatus(m.docId, "error", e instanceof Error ? e.message : String(e));
    } finally { this.beatboxBusy = false; }
  }

  // Shared analyse+apply for both the WAV-file and mic-record paths. Re-validates the active doc
  // (a ReplaceAll ignores live text, so it must never land on another doc), runs the Phase-1
  // voiceToRows core, applies as ONE ReplaceAll, and posts the final status.
  private async applyBeatboxWav(docId: string, wav: Uint8Array, sectionIdx: number, bars: number, startSec: number, align: "downbeat" | "nearest"): Promise<void> {
    if (!this.current || this.current.uri.toString() !== docId)
      throw new Error("Studio switched files — nothing applied.");
    const text = this.current.getText();
    const { ir, errors } = parseTrack(text, { source: true });
    if (!ir || errors.length) throw new Error("song has parse errors — fix them first");
    const grid = deriveGridModel(ir, text);
    const inspector = deriveInspectorModel(ir);
    const sensitivity = vscode.workspace.getConfiguration("smallbang.beatbox").get<number>("sensitivity", 0.5);
    const result = voiceToRows(text, wav, grid, inspector,
      { bpm: ir.bpm, beats: ir.beats, steps: ir.steps, bars, sectionIdx, startSec, sensitivity, align });
    if (!result.ok) {
      const why =
        result.reason === "no-section" ? "This song has no section to write into — add a [section] first."
        : result.reason === "no-anchor" ? "That section has no rows to attach to — add a line to it, then try again."
        : "No clear hits found — record louder, with a short gap between each hit.";
      this.postBeatboxStatus(docId, "error", why); return;
    }
    await this.applyEdit(docId, result.edit);
    this.postBeatboxStatus(docId, "ok", "Beat from your voice — Ctrl+Z to undo");
  }

  // Mic path: detect ffmpeg (never download — guide the user to install if missing), record exactly
  // count-in + bars locked to the song BPM, discard the count-in via startSec, then analyse+apply.
  private async onBeatboxRecord(m: { docId: string; sectionIdx: number; bars: number }): Promise<void> {
    if (this.beatboxBusy) return;
    if (!this.current || this.current.uri.toString() !== m.docId) {
      this.postBeatboxStatus(m.docId, "error", "Studio switched files — try again."); return;
    }
    this.beatboxBusy = true;
    this.postBeatboxStatus(m.docId, "setup", "Setting up recorder…");
    try {
      const cfg = vscode.workspace.getConfiguration("smallbang.beatbox");
      const ff = await findFfmpeg({ ffmpegPath: cfg.get<string>("ffmpegPath", "") });
      if (!ff) {
        const hint = installHint();
        this.postBeatboxStatus(m.docId, "error", hint.message);
        void vscode.window.showErrorMessage(hint.message, "Open install page").then((pick) => {
          if (pick) void vscode.env.openExternal(vscode.Uri.parse(hint.url));
        });
        return;
      }
      if (!this.current || this.current.uri.toString() !== m.docId)
        throw new Error("Studio switched files — nothing recorded.");
      const { ir, errors } = parseTrack(this.current.getText(), { source: true });
      if (!ir || errors.length) throw new Error("song has parse errors — fix them first");
      const countInBeats = cfg.get<number>("countInBeats", 0) || ir.beats;
      const seconds = ((countInBeats + m.bars * ir.beats) * 60) / ir.bpm;
      const beatMs = 60000 / ir.bpm;
      const startSec = (countInBeats * 60) / ir.bpm;
      // Resolve the mic device. dshow (Windows) has no "default" alias, so pick the first enumerated
      // audio device when none is configured; avfoundation/alsa accept "default" and skip this.
      let device = cfg.get<string>("inputDevice", "").trim();
      if (process.platform === "win32" && !device) {
        const found = await enumerateInputs(ff);
        if (!found.length)
          throw new Error("No microphone found for recording. Run `ffmpeg -list_devices true -f dshow -i dummy` in a terminal to see device names, then set `smallbang.beatbox.inputDevice`.");
        device = found[0];
      }
      // Co-start capture and the webview count-in clicks; the count-in window is discarded by startSec
      // so ffmpeg spawn latency never anchors quantization.
      this.postBeatboxStatus(m.docId, "recording", "Recording… beatbox now");
      this.panel?.webview.postMessage({ type: "beatbox-countin", docId: m.docId, beatMs, beats: countInBeats });
      const wav = await recordMic(ff, { seconds, device: device || undefined });
      // Optional tuning aid: dump the exact recorded WAV so classification can be diagnosed offline.
      if (cfg.get<boolean>("saveDebugWav", false)) {
        const p = path.join(os.tmpdir(), "smallbang-beatbox-last.wav");
        try {
          await vscode.workspace.fs.writeFile(vscode.Uri.file(p), wav);
          void vscode.window.showInformationMessage(`smallBANG: saved your recording for tuning → ${p}`);
        } catch { /* best-effort; never block the beat on the debug dump */ }
      }
      this.postBeatboxStatus(m.docId, "analyzing", "Analyzing…");
      // The count-in cues the user to start on beat 1, so align the first hit to the downbeat —
      // this cancels reaction time + ffmpeg spawn latency that would otherwise shift the beat late.
      await this.applyBeatboxWav(m.docId, wav, m.sectionIdx, m.bars, startSec, "downbeat");
    } catch (e) {
      this.postBeatboxStatus(m.docId, "error", e instanceof Error ? e.message : String(e));
    } finally { this.beatboxBusy = false; }
  }

  private async onRpc(m: RpcMsg): Promise<void> {
    let result: unknown = null;
    try {
      if (m.payload == null) throw new Error("rpc payload missing");
      if (m.method === "readProjectFile") { if (this.current) result = await this.readTextIn(this.baseDir(), m.payload.rel); }
      else if (m.method === "readProjectBytes") {
        if (this.current) {
          try {
            const uri = this.fileUriIn(this.baseDir(), m.payload.rel);
            if (!uri) { result = null; }
            else {
              const stat = await vscode.workspace.fs.stat(uri); // reject oversized files without reading them
              result = stat.size > MAX_ASSET_BYTES ? null : bytesToBase64(await vscode.workspace.fs.readFile(uri));
            }
          } catch { result = null; } // missing file is an expected lane state, not an error toast
        }
      }
      else if (m.method === "checkPacks") {
        if (this.current && docKind(this.current.uri) === "project") {
          const baseDir = this.baseDir();
          const { status } = await resolveProjectPacks(m.payload.text, (r) => this.readTextIn(baseDir, r), (r) => this.readBytesIn(baseDir, r), 44100);
          result = status;
        } else result = [];
      } else if (m.method === "pickLayerFile") {
        result = await this.pickLayerFile(m.payload.kind);
      }
    } catch (e) {
      vscode.window.showErrorMessage(`smallBANG: ${e instanceof Error ? e.message : String(e)}`);
    }
    this.panel?.webview.postMessage({ type: "rpcResult", reqId: m.reqId, result });
  }

  private async pickLayerFile(kind: "note" | "clip"): Promise<{ name: string; rel: string } | null> {
    if (!this.current) return null;
    const baseDir = this.baseDir();
    const ext = kind === "note" ? "track" : "wav";
    const r = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { [ext]: [ext] } });
    if (!r || !r[0]) return null;
    const rel = safeRel(path.relative(baseDir, r[0].fsPath));
    if (rel == null) { vscode.window.showErrorMessage("smallBANG: the file must live inside the project folder."); return null; }
    const name = path.basename(rel).replace(/\.(track|wav)$/i, "").replace(/[^A-Za-z0-9_]/g, "_");
    return { name, rel };
  }

  private async playProject(intent: "play" | "swap" = "play", forDocId?: string, seq?: number): Promise<void> {
    if (!this.current) return;
    // A swap rebuild is only valid against the doc that is actually playing; if the panel has
    // followed the user to another file, drop the request — the webview re-requests on the next
    // change once the project doc is current again.
    if (forDocId && this.current.uri.toString() !== forDocId) return;
    const text = this.current.getText();
    const { spec, errors } = parseProject(text);
    // A swap must never be built from partially-broken text (spec present but errors non-empty):
    // the webview's structural fingerprint treats that text as invalid, so a bundle from it would
    // swap in a state the user never confirmed. Explicit Play keeps its lenient pre-existing path.
    if (!spec || (intent === "swap" && errors.length)) {
      // Mid-typing invalid text is normal for a background rebuild — stay silent and keep playing
      // the old state (spec §6). Only an explicit Play deserves the error toast.
      if (intent === "play") vscode.window.showErrorMessage("smallBANG: fix project errors before playing.");
      return;
    }
    const ceilingDb = spec.master?.limitDb ?? -1;
    const master = Math.pow(10, ceilingDb / 20);
    const baseDir = this.baseDir();
    const infos = projectLayerList(text);
    const layers: any[] = [];
    for (const info of infos) {
      const placements = spec.layers[info.index]?.placements ?? [{ atBeat: 0 }];
      if (info.kind !== "note") {
        layers.push({ index: info.index, name: info.name, layerDocId: "", trackText: "", gain: info.gain, pan: info.pan, kind: info.kind, placements });
        continue;
      }
      const trackText = await this.readTextIn(baseDir, info.file);
      if (trackText == null) continue;
      const layerDocId = (this.fileUriIn(baseDir, info.file) ?? this.current.uri).toString();
      layers.push({ index: info.index, name: info.name, layerDocId, trackText, gain: info.gain, pan: info.pan, kind: info.kind, placements });
    }
    const clips: any[] = [];
    for (const ci of projectClipList(text)) {
      let wav: Uint8Array;
      try { wav = await this.readBytesIn(baseDir, ci.file); } catch { continue; } // unreadable → skip
      const layerDocId = (this.fileUriIn(baseDir, ci.file) ?? this.current.uri).toString();
      clips.push({ index: ci.index, name: ci.name, layerDocId, wav: bytesToBase64(wav),
        gain: ci.gain, pan: ci.pan, placements: ci.placements });
    }
    this.panel?.webview.postMessage({ type: "projectBundle", docId: this.current.uri.toString(), master, bpm: spec.bpm, layers, clips, intent, seq });
  }

  private async exportSong(): Promise<void> {
    if (!this.current) return;
    const { ir, errors } = parseTrack(this.current.getText());
    if (!ir || errors.length) { vscode.window.showErrorMessage("smallBANG: fix parse errors before exporting."); return; }
    const def = this.current.uri.fsPath.replace(/\.track$/i, "") + ".wav";
    const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(def), filters: { wav: ["wav"] } });
    if (!target) return;
    await vscode.workspace.fs.writeFile(target, renderSongToWav(ir));
    vscode.window.showInformationMessage(`smallBANG: exported → ${path.basename(target.fsPath)}`);
  }

  private async exportProject(): Promise<void> {
    if (!this.current) return;
    const baseDir = this.baseDir();
    const text = this.current.getText();
    const { spec, errors } = parseProject(text);
    if (!spec || errors.length) { vscode.window.showErrorMessage("smallBANG: fix project errors before exporting."); return; }
    const def = this.current.uri.fsPath.replace(/\.sb$/i, "") + ".wav";
    const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(def), filters: { wav: ["wav"] } });
    if (!target) return;
    const resolve: ProjectResolver = async (rel) => {
      if (rel.toLowerCase().endsWith(".track")) {
        const t = await this.readTextIn(baseDir, rel);
        if (t == null) throw new Error(`bad path: ${rel}`);
        return t;
      }
      if (rel.toLowerCase().endsWith(".wav")) return this.readBytesIn(baseDir, rel);
      throw new Error(`Unsupported clip format (only .wav): ${rel}`);
    };
    const { packs } = await resolveProjectPacks(text, (r) => this.readTextIn(baseDir, r), (r) => this.readBytesIn(baseDir, r), 44100);
    const [L, R] = await renderProject(spec, resolve, { packs });
    const wav = new Uint8Array(encodeWav([L, R], 44100));
    await vscode.workspace.fs.writeFile(target, wav);
    vscode.window.showInformationMessage(`smallBANG: exported → ${path.basename(target.fsPath)}`);
  }

  // Install html + handlers on a panel (created OR deserialized) and make it the singleton.
  private wire(panel: vscode.WebviewPanel): vscode.WebviewPanel {
    const root = vscode.Uri.joinPath(this.ctx.extensionUri, "dist", "webview");
    panel.webview.options = { enableScripts: true, localResourceRoots: [root] };
    const wv = panel.webview;
    // Version query defeats the webview service-worker cache: without it an extension update can
    // serve a stale resource next to a fresh one (old CSS + new JS) until every window restarts.
    const ver = encodeURIComponent(String(this.ctx.extension.packageJSON.version ?? "0"));
    const bust = (u: vscode.Uri): vscode.Uri => wv.asWebviewUri(u).with({ query: `v=${ver}` });
    const studioUri = bust(vscode.Uri.joinPath(root, "studio.js"));
    const cssUri = bust(vscode.Uri.joinPath(root, "studio.css"));
    const workletUri = bust(vscode.Uri.joinPath(root, "track-synth.js"));
    wv.html = this.html(wv, studioUri, cssUri, workletUri);
    wv.onDidReceiveMessage((m) => { void this.onMessage(m).catch((e) => vscode.window.showErrorMessage(`smallBANG: ${e instanceof Error ? e.message : String(e)}`)); });
    panel.onDidDispose(() => {
      if (this.panel !== panel) return; // a stale deserialized panel we declined to adopt
      this.panel = undefined;
      this.watcher?.dispose(); this.watcher = undefined; this.watchedDir = undefined;
    });
    this.panel = panel;
    return panel;
  }

  private ensure(): vscode.WebviewPanel {
    if (this.panel) return this.panel;
    return this.wire(vscode.window.createWebviewPanel("smallbangStudio", "smallBANG Studio",
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.joinPath(this.ctx.extensionUri, "dist", "webview")] }));
  }

  // Revive a panel VS Code restored after a restart: re-point it at the doc the webview
  // remembered (setState in studioEntry). A panel we can't revive is disposed — a dead empty
  // pane is worse than no pane.
  async adopt(panel: vscode.WebviewPanel, state: unknown): Promise<void> {
    if (this.panel) { panel.dispose(); return; } // singleton already live
    const docId = (state as { docId?: string } | undefined)?.docId;
    if (!docId) { panel.dispose(); return; }
    let doc: vscode.TextDocument;
    try { doc = await vscode.workspace.openTextDocument(vscode.Uri.parse(docId)); }
    catch { panel.dispose(); return; }
    this.wire(panel);
    this.current = doc;
    this.push();
  }

  private html(wv: vscode.Webview, studio: vscode.Uri, css: vscode.Uri, worklet: vscode.Uri): string {
    const nonce = randomBytes(16).toString("hex");
    const csp = [
      // style-src must be 'unsafe-inline' WITHOUT a nonce: the timeline positions every block and
      // lane via style="" attributes, and the mere presence of a nonce/hash makes browsers ignore
      // 'unsafe-inline' entirely — blocking all inline style attributes and collapsing the layout.
      `default-src 'none'`, `style-src ${wv.cspSource} 'unsafe-inline'`,
      // blob: is needed by both directives: the AudioWorklet module is loaded from a blob: URL
      // (see WorkletEngine.addWorkletModule) and browsers govern worklet module loads under
      // script-src in some versions and worker-src in others. connect-src allows fetching the
      // worklet resource to build that blob.
      `script-src ${wv.cspSource} 'nonce-${nonce}' blob:`, `worker-src ${wv.cspSource} blob:`, `connect-src ${wv.cspSource}`,
    ].join("; ");
    return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="${css.toString()}">
<script nonce="${nonce}">window.__workletUri=${JSON.stringify(worklet.toString())};</script>
</head><body><div id="root"></div>
<script nonce="${nonce}" src="${studio.toString()}"></script>
</body></html>`;
  }
}
