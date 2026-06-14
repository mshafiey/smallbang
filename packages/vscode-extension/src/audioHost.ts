import * as vscode from "vscode";
import { randomBytes } from "crypto";

export interface AudioHostCallbacks {
  onHighlight(section: string, posInSection: number, step: number): void;
  onError(message: string): void;
  onClose(): void;
}

// Owns the background webview that plays audio. Created lazily, reused across plays, kept alive
// when hidden. Closing its tab calls onClose (which stops the session).
export class AudioHost {
  private panel: vscode.WebviewPanel | undefined;
  constructor(private readonly ctx: vscode.ExtensionContext, private readonly cb: AudioHostCallbacks) {}

  post(message: unknown): void { this.ensure().webview.postMessage(message); }
  dispose(): void { this.panel?.dispose(); this.panel = undefined; }

  private ensure(): vscode.WebviewPanel {
    if (this.panel) return this.panel;
    const root = vscode.Uri.joinPath(this.ctx.extensionUri, "dist", "webview");
    const panel = vscode.window.createWebviewPanel(
      "smallbangAudio",
      "smallBANG audio",
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [root] },
    );
    const wv = panel.webview;
    const audioUri = wv.asWebviewUri(vscode.Uri.joinPath(root, "audio.js"));
    const workletUri = wv.asWebviewUri(vscode.Uri.joinPath(root, "track-synth.js"));
    wv.html = this.html(wv, audioUri, workletUri);
    wv.onDidReceiveMessage((m) => {
      if (m?.type === "highlight") this.cb.onHighlight(m.section, m.posInSection, m.step);
      else if (m?.type === "error") this.cb.onError(m.message);
    });
    panel.onDidDispose(() => { this.panel = undefined; this.cb.onClose(); });
    this.panel = panel;
    return panel;
  }

  private html(wv: vscode.Webview, audioUri: vscode.Uri, workletUri: vscode.Uri): string {
    const nonce = randomBytes(16).toString("hex");
    const csp = [
      `default-src 'none'`,
      `script-src ${wv.cspSource} 'nonce-${nonce}'`,
      `worker-src ${wv.cspSource} blob:`,
      `connect-src ${wv.cspSource}`,
    ].join("; ");
    return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<script nonce="${nonce}">window.__workletUri=${JSON.stringify(workletUri.toString())};</script>
</head><body><script nonce="${nonce}" src="${audioUri.toString()}"></script></body></html>`;
  }
}
