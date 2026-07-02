// Browser harness: drives @track/studio/webview with a mock host so panel UI can be iterated
// without VS Code. Edits are logged; RPCs answered from in-memory example text.
import { mountStudio } from "@track/studio/webview";
import type { StudioHost, InboundMessage, OutboundMessage } from "@track/studio/webview";

const examples = import.meta.glob("../../../packages/smallbang/examples/*.track", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const entries = Object.entries(examples).map(([p, src]) => [p.split("/").pop()!.replace(/\.track$/, ""), src] as const);

let onMsg: (m: InboundMessage) => void = () => {};
const host: StudioHost = {
  post(m: OutboundMessage) {
    if (m.type === "edit") console.log("[edit]", m.docId, m.edit);
    else if (m.type === "rpc") onMsg({ type: "rpcResult", reqId: m.reqId, result: m.method === "checkPacks" ? [] : null });
    else console.log("[host]", m);
  },
  onMessage(cb) { onMsg = cb; },
};

// A no-op engine: the harness is for visuals, not audio. Every StudioEngine member is present as an
// inert stub so ensureEngine's unconditional wiring (setOnStep/setOnPos) and Play never throw.
mountStudio(document.getElementById("root")!, host, {
  workletUri: "",
  makeEngine: async () => ({
    loadProject() {}, setClipMix() {}, sampleRate: 44100, updateLayer() {}, setLayerMix() {}, setMaster() {},
    play: async () => {}, stop() {}, now: () => 0, setOnStep() {}, setOnPos() {},
  }),
});

const pick = document.getElementById("pick") as HTMLSelectElement;
for (const [name] of entries) { const o = document.createElement("option"); o.value = name; o.textContent = name; pick.appendChild(o); }
function load(name: string): void {
  const src = entries.find(([n]) => n === name)?.[1] ?? "";
  onMsg({ type: "text", docId: `mem://${name}.track`, kind: "song", text: src });
}
pick.addEventListener("change", () => load(pick.value));
if (entries.length) load(entries[0][0]);
