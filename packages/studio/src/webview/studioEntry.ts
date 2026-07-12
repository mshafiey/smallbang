// Browser entry used by the VS Code webview bundle. Wires mountStudio to the real
// acquireVsCodeApi() transport. The harness does NOT use this file — it calls mountStudio
// directly with a mock host. setState persists the shown docId so a VS Code restart can
// revive the panel on the same file (see the extension's WebviewPanelSerializer).
import { mountStudio } from "./studio";
import type { StudioHost, InboundMessage, OutboundMessage } from "./host";

declare function acquireVsCodeApi(): { postMessage(m: unknown): void; setState(s: unknown): void };
declare global { interface Window { __workletUri: string } }

const api = acquireVsCodeApi();
const host: StudioHost = {
  post: (m: OutboundMessage) => api.postMessage(m),
  onMessage: (cb) => window.addEventListener("message", (e: MessageEvent) => {
    const m = e.data as InboundMessage;
    if (m?.type === "text") api.setState({ docId: m.docId });
    cb(m);
  }),
};

mountStudio(document.getElementById("root")!, host, { workletUri: window.__workletUri });
