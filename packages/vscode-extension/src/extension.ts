// packages/vscode-extension/src/extension.ts
import * as path from "path";
import * as os from "os";
import * as fs from "fs";
import * as vscode from "vscode";
import { LanguageClient, TransportKind, type ServerOptions, type LanguageClientOptions } from "vscode-languageclient/node";
import { parseTrack, renderSongToWav } from "smallbang";

let client: LanguageClient | undefined;

export function activate(context: vscode.ExtensionContext): void {
  // The bundled, standalone LSP server (esbuild output in this package's dist/).
  const serverModule = context.asAbsolutePath(path.join("dist", "server.js"));
  const serverOptions: ServerOptions = {
    run: { module: serverModule, transport: TransportKind.ipc },
    debug: { module: serverModule, transport: TransportKind.ipc },
  };
  const clientOptions: LanguageClientOptions = {
    documentSelector: [{ scheme: "file", language: "track" }],
  };
  client = new LanguageClient("track", "smallBANG track", serverOptions, clientOptions);
  client.start();

  context.subscriptions.push(
    vscode.commands.registerCommand("smallbang-track.renderAndPlay", renderAndPlay),
  );
}

// Render the active .track buffer to a WAV with the (pure-TS, headless) engine and hand the file
// to the OS default player. Renders the in-memory text, so unsaved edits play too.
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
    vscode.window.showErrorMessage(
      first ? `smallBANG: can't render — line ${first.line}: ${first.message}` : "smallBANG: parse failed.",
    );
    return;
  }

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "smallBANG: rendering…" },
    async () => {
      const wav = renderSongToWav(ir);
      const outPath =
        doc.uri.scheme === "file"
          ? doc.uri.fsPath.replace(/\.track$/i, "") + ".wav"
          : path.join(os.tmpdir(), "smallbang-preview.wav");
      await fs.promises.writeFile(outPath, Buffer.from(wav));
      await vscode.env.openExternal(vscode.Uri.file(outPath));
      vscode.window.showInformationMessage(`smallBANG: rendered → ${path.basename(outPath)}`);
    },
  );
}

export function deactivate(): Thenable<void> | undefined {
  return client?.stop();
}
