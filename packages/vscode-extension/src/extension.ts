// packages/vscode-extension/src/extension.ts
import * as path from "path";
import * as vscode from "vscode";
import { existsSync } from "fs";
import { LanguageClient, TransportKind, type ServerOptions, type LanguageClientOptions } from "vscode-languageclient/node";
import { SONG_STARTERS } from "@track/studio";
import { StudioPanel } from "./studioPanel";
import { validateSongName } from "./newSongCore";

let client: LanguageClient | undefined;
let studio: StudioPanel | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const serverModule = context.asAbsolutePath(path.join("dist", "server.js"));
  const serverOptions: ServerOptions = {
    run: { module: serverModule, transport: TransportKind.ipc },
    debug: { module: serverModule, transport: TransportKind.ipc },
  };
  // LSP is for .track songs only — do NOT attach it to .sb project files.
  const clientOptions: LanguageClientOptions = { documentSelector: [{ scheme: "file", language: "track" }] };
  client = new LanguageClient("track", "smallBANG track", serverOptions, clientOptions);
  client.start();

  studio = new StudioPanel(context);

  const openStudio = (uri?: vscode.Uri): void => {
    const target = uri instanceof vscode.Uri ? uri : vscode.window.activeTextEditor?.document.uri;
    if (!target || !/\.(track|sb)$/i.test(target.path)) {
      vscode.window.showErrorMessage("smallBANG: open a .track or .sb file first.");
      return;
    }
    const open = vscode.workspace.textDocuments.find((d) => d.uri.toString() === target.toString());
    if (open) studio!.show(open);
    else void vscode.workspace.openTextDocument(target).then((d) => studio!.show(d));
  };

  const newSong = async (): Promise<void> => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) { vscode.window.showErrorMessage("smallBANG: open a folder first."); return; }
    const name = await vscode.window.showInputBox({
      prompt: "New song file name (creates <name>.track)",
      validateInput: (v) => validateSongName(v, (f) => existsSync(path.join(folder.uri.fsPath, f))),
    });
    if (!name) return;
    const pick = await vscode.window.showQuickPick(
      SONG_STARTERS.map((s) => ({ label: s.label, detail: s.detail, body: s.body })),
      { placeHolder: "Starter template" });
    if (!pick) return;
    const uri = vscode.Uri.joinPath(folder.uri, `${name}.track`);
    await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(pick.body));
    const doc = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(doc, { preview: false });
    studio!.show(doc);
  };

  const setAiKey = async (): Promise<void> => {
    const provider = vscode.workspace.getConfiguration("smallbang.ai").get<string>("provider", "anthropic");
    const key = await vscode.window.showInputBox({
      prompt: `API key for "${provider}" (stored in VS Code secret storage; leave empty to clear)`,
      password: true, ignoreFocusOut: true,
    });
    if (key === undefined) return; // Esc = cancel
    const slot = `smallbang.ai.apiKey.${provider}`;
    if (key === "") { await context.secrets.delete(slot); vscode.window.showInformationMessage(`smallBANG: cleared the ${provider} API key.`); }
    else { await context.secrets.store(slot, key); vscode.window.showInformationMessage(`smallBANG: stored the ${provider} API key.`); }
  };

  context.subscriptions.push(
    vscode.commands.registerCommand("smallbang-track.openStudio", openStudio),
    vscode.commands.registerCommand("smallbang-track.newSong", () => void newSong()),
    vscode.commands.registerCommand("smallbang-track.setAiKey", () => void setAiKey()),
    vscode.window.onDidChangeActiveTextEditor((ed) => studio!.follow(ed?.document)),
    vscode.workspace.onDidChangeTextDocument((e) => studio!.onDocChange(e)),
    vscode.window.registerWebviewPanelSerializer("smallbangStudio", {
      deserializeWebviewPanel: (panel, state) => studio!.adopt(panel, state),
    }),
    { dispose: () => studio!.dispose() },
  );
}

export function deactivate(): Thenable<void> | undefined {
  studio?.dispose();
  return client?.stop();
}
