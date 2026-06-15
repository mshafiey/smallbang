// packages/vscode-extension/src/extension.ts
import * as path from "path";
import * as vscode from "vscode";
import { LanguageClient, TransportKind, type ServerOptions, type LanguageClientOptions } from "vscode-languageclient/node";
import { StudioPanel } from "./studioPanel";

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

  context.subscriptions.push(
    vscode.commands.registerCommand("smallbang-track.openStudio", openStudio),
    vscode.window.onDidChangeActiveTextEditor((ed) => studio!.follow(ed?.document)),
    vscode.workspace.onDidChangeTextDocument((e) => studio!.onDocChange(e)),
    { dispose: () => studio!.dispose() },
  );
}

export function deactivate(): Thenable<void> | undefined {
  studio?.dispose();
  return client?.stop();
}
