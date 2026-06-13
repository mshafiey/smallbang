// packages/vscode-extension/src/extension.ts
import * as path from "path";
import { type ExtensionContext } from "vscode";
import { LanguageClient, TransportKind, type ServerOptions, type LanguageClientOptions } from "vscode-languageclient/node";

let client: LanguageClient | undefined;

export function activate(context: ExtensionContext): void {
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
}

export function deactivate(): Thenable<void> | undefined {
  return client?.stop();
}
