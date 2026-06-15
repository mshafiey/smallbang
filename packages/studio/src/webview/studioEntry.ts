// Browser entry used by the VS Code webview bundle. Wires mountStudio to the real
// acquireVsCodeApi() transport. The harness does NOT use this file — it calls mountStudio
// directly with a mock host.
import { mountStudio } from "./studio";
import type { StudioHost, InboundMessage, OutboundMessage } from "./host";

declare function acquireVsCodeApi(): { postMessage(m: unknown): void };
declare global { interface Window { __workletUri: string } }

const api = acquireVsCodeApi();
const host: StudioHost = {
  post: (m: OutboundMessage) => api.postMessage(m),
  onMessage: (cb) => window.addEventListener("message", (e: MessageEvent) => cb(e.data as InboundMessage)),
};

mountStudio(document.getElementById("root")!, host, { workletUri: window.__workletUri });
