import * as vscode from "vscode";
import { randomBytes } from "crypto";

export interface AudioHostCallbacks {
  onStarted(): void;
  onStopped(): void;
  onHighlight(section: string, posInSection: number, step: number): void;
  onError(message: string): void;
  onClose(): void;
}

// Owns the small "smallBANG audio" webview panel: it renders a Play/Stop transport (the click is
// the user gesture Web Audio needs) and hosts the engine. Created lazily, reused across plays,
// kept alive when hidden. Closing its tab calls onClose.
export class AudioHost {
  private panel: vscode.WebviewPanel | undefined;
  constructor(private readonly ctx: vscode.ExtensionContext, private readonly cb: AudioHostCallbacks) {}

  // Send to the panel only if it exists. Must NOT create one — otherwise stop()/onClose, which
  // post a "stop", would resurrect a panel the moment the user closed it.
  post(message: unknown): void { this.panel?.webview.postMessage(message); }
  reveal(): void { this.ensure().reveal(vscode.ViewColumn.Beside, true); }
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
      else if (m?.type === "started") this.cb.onStarted();
      else if (m?.type === "stopped") this.cb.onStopped();
      else if (m?.type === "error") this.cb.onError(m.message);
      else if (m?.type === "requestClose") this.dispose(); // onDidDispose → onClose → stop()
    });
    panel.onDidDispose(() => { this.panel = undefined; this.cb.onClose(); });
    this.panel = panel;
    return panel;
  }

  private html(wv: vscode.Webview, audioUri: vscode.Uri, workletUri: vscode.Uri): string {
    const nonce = randomBytes(16).toString("hex");
    const csp = [
      `default-src 'none'`,
      `style-src 'nonce-${nonce}'`,
      `script-src ${wv.cspSource} 'nonce-${nonce}'`,
      `worker-src ${wv.cspSource} blob:`,
      `connect-src ${wv.cspSource}`,
    ].join("; ");
    return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style nonce="${nonce}">
  body { font-family: var(--vscode-font-family); color: var(--vscode-foreground);
         background: var(--vscode-editor-background); margin: 0; padding: 20px; text-align: center; }
  .title { font-size: 13px; opacity: .8; margin-bottom: 16px; word-break: break-all; }
  .btn { font-size: 18px; padding: 12px 30px; border: none; border-radius: 8px; cursor: pointer;
         background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  .btn:hover { background: var(--vscode-button-hoverBackground); }
  .status { margin-top: 16px; font-size: 12px; opacity: .75; }
  .close { display: block; margin: 22px auto 0; font-size: 12px; padding: 7px 16px;
           background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  .close:hover { background: var(--vscode-button-secondaryHoverBackground); }
  .hint { margin-top: 20px; font-size: 11px; opacity: .5; line-height: 1.5; }
</style>
<script nonce="${nonce}">window.__workletUri=${JSON.stringify(workletUri.toString())};</script>
</head><body>
  <div class="title" id="title">smallBANG</div>
  <button class="btn" id="toggle">▶ Play</button>
  <div class="status" id="status">Press Play to start audio</div>
  <button class="btn close" id="close">✕ Close panel</button>
  <div class="hint">Keep this panel open while playing.<br>Editing the .track file changes the sound live.</div>
  <script nonce="${nonce}" src="${audioUri.toString()}"></script>
</body></html>`;
  }
}
