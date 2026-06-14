// packages/vscode-extension/src/extension.ts
import * as path from "path";
import * as os from "os";
import * as fs from "fs";
import * as vscode from "vscode";
import { LanguageClient, TransportKind, type ServerOptions, type LanguageClientOptions } from "vscode-languageclient/node";
import { parseTrack, renderSongToWav, buildPlayheadMap, type SectionGeom } from "smallbang";
import { AudioHost } from "./audioHost";
import { applyHighlight, clearHighlight, disposeDecorationTypes } from "./playheadDecorations";

let client: LanguageClient | undefined;
let host: AudioHost | undefined;
let playing = false;
let playingDoc: vscode.TextDocument | undefined;
let playheadMap = new Map<string, SectionGeom>();
let changeSub: vscode.Disposable | undefined;
let statusItem: vscode.StatusBarItem;
let debounceTimer: ReturnType<typeof setTimeout> | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const serverModule = context.asAbsolutePath(path.join("dist", "server.js"));
  const serverOptions: ServerOptions = {
    run: { module: serverModule, transport: TransportKind.ipc },
    debug: { module: serverModule, transport: TransportKind.ipc },
  };
  const clientOptions: LanguageClientOptions = { documentSelector: [{ scheme: "file", language: "track" }] };
  client = new LanguageClient("track", "smallBANG track", serverOptions, clientOptions);
  client.start();

  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  setPlaying(false);

  context.subscriptions.push(
    statusItem,
    vscode.commands.registerCommand("smallbang-track.play", () => play(context)),
    vscode.commands.registerCommand("smallbang-track.stop", stop),
    vscode.commands.registerCommand("smallbang-track.renderAndPlay", renderAndPlay),
  );
}

function setPlaying(v: boolean): void {
  playing = v;
  void vscode.commands.executeCommand("setContext", "smallbang.playing", v);
}

function play(context: vscode.ExtensionContext): void {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== "track") {
    vscode.window.showErrorMessage("smallBANG: open a .track file first.");
    return;
  }
  const doc = editor.document;
  const { ir, errors } = parseTrack(doc.getText());
  if (errors.length > 0 || !ir) {
    const first = errors[0];
    vscode.window.showErrorMessage(first ? `smallBANG: can't play — line ${first.line}: ${first.message}` : "smallBANG: parse failed.");
    return;
  }
  playingDoc = doc;
  playheadMap = buildPlayheadMap(doc.getText());
  host ??= new AudioHost(context, {
    onStarted: () => {
      setPlaying(true);
      statusItem.text = "$(primitive-square) smallBANG playing";
      statusItem.show();
    },
    onStopped: () => {
      for (const ed of vscode.window.visibleTextEditors) clearHighlight(ed);
      setPlaying(false);
      statusItem.hide();
    },
    onHighlight: (section, posInSection, step) => {
      const ed = vscode.window.visibleTextEditors.find((e) => e.document === playingDoc);
      if (ed) applyHighlight(ed, playheadMap, section, posInSection);
      statusItem.text = `$(primitive-square) ${section} · step ${step + 1}`;
    },
    onError: (message) => { vscode.window.showErrorMessage(`smallBANG: ${message}`); stop(); },
    onClose: () => stop(),
  });
  // Create + reveal the panel first, THEN post (post() no-ops without a panel), so the user can
  // press Play there (the in-panel click is the gesture Web Audio needs). Edits stream via onEdit.
  host.reveal();
  host.post({ type: "load", ir, title: path.basename(doc.fileName) });
  changeSub?.dispose();
  changeSub = vscode.workspace.onDidChangeTextDocument(onEdit);
}

function onEdit(e: vscode.TextDocumentChangeEvent): void {
  if (!playingDoc || e.document !== playingDoc) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    if (!playingDoc) return;
    const text = playingDoc.getText();
    const { ir, errors } = parseTrack(text);
    if (errors.length > 0 || !ir) return; // keep the last valid version playing
    playheadMap = buildPlayheadMap(text);
    host?.post({ type: "update", ir });
  }, 180);
}

function stop(): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  changeSub?.dispose();
  changeSub = undefined;
  host?.post({ type: "stop" });
  for (const ed of vscode.window.visibleTextEditors) clearHighlight(ed);
  statusItem.hide();
  setPlaying(false);
  playingDoc = undefined;
}

// Offline render of the active buffer to a WAV, opened in the OS player. Independent of live play.
async function renderAndPlay(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== "track") {
    vscode.window.showErrorMessage("smallBANG: open a .track file first.");
    return;
  }
  const doc = editor.document;
  const { ir, errors } = parseTrack(doc.getText());
  if (errors.length > 0 || !ir) {
    const first = errors[0];
    vscode.window.showErrorMessage(first ? `smallBANG: can't render — line ${first.line}: ${first.message}` : "smallBANG: parse failed.");
    return;
  }
  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "smallBANG: rendering…" },
    async () => {
      const wav = renderSongToWav(ir);
      const outPath = doc.uri.scheme === "file"
        ? doc.uri.fsPath.replace(/\.track$/i, "") + ".wav"
        : path.join(os.tmpdir(), "smallbang-preview.wav");
      await fs.promises.writeFile(outPath, Buffer.from(wav));
      await vscode.env.openExternal(vscode.Uri.file(outPath));
      vscode.window.showInformationMessage(`smallBANG: rendered → ${path.basename(outPath)}`);
    },
  );
}

export function deactivate(): Thenable<void> | undefined {
  host?.dispose();
  disposeDecorationTypes();
  return client?.stop();
}
