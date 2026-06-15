// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from "vitest";
import { mountStudio } from "./studio";
import type { InboundMessage, OutboundMessage } from "./host";

function fakeHost() {
  let cb: (m: InboundMessage) => void = () => {};
  const posted: OutboundMessage[] = [];
  return {
    posted,
    host: {
      post: (m: OutboundMessage) => posted.push(m),
      onMessage: (f: (m: InboundMessage) => void) => { cb = f; },
    },
    send: (m: InboundMessage) => cb(m),
  };
}

const SONG = `bpm 120\nsteps 16\n[a]\nkick x...x...x...x...\narrange a\n`;

function fakeEngine() {
  return { load() {}, update() {}, play: async () => {}, stop() {}, now: () => 0, setOnStep() {} };
}

describe("mountStudio", () => {
  let root: HTMLElement;
  beforeEach(() => { root = document.createElement("div"); document.body.appendChild(root); });

  it("posts ready on mount", () => {
    const f = fakeHost();
    mountStudio(root, f.host, { workletUri: "x.js", makeEngine: async () => fakeEngine() });
    expect(f.posted.some((m) => m.type === "ready")).toBe(true);
  });

  it("renders song panels when a song text arrives and toggling a cell posts an edit", () => {
    const f = fakeHost();
    mountStudio(root, f.host, { workletUri: "x.js", makeEngine: async () => fakeEngine() });
    f.send({ type: "text", docId: "file://s.track", kind: "song", text: SONG });
    const cell = root.querySelector('#p-grid .cells button[data-c]') as HTMLButtonElement;
    expect(cell).toBeTruthy();
    cell.click();
    const edit = f.posted.find((m) => m.type === "edit");
    expect(edit).toMatchObject({ type: "edit", docId: "file://s.track" });
  });

  it("switches to the project view for a project text", () => {
    const f = fakeHost();
    mountStudio(root, f.host, { workletUri: "x.js", makeEngine: async () => fakeEngine() });
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: `project demo\nmaster -1\n` });
    expect((root.querySelector("#project-panel") as HTMLElement).hidden).toBe(false);
    expect((root.querySelector("#panels") as HTMLElement).hidden).toBe(true);
  });
});
