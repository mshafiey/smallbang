// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountAi } from "./ai";

function fakeStudio() {
  return {
    grid: () => ({ steps: 16, sections: [{ name: "main", rows: [] }, { name: "drop", rows: [] }] }),
    aiGenerate: vi.fn(),
  } as any;
}
const mount = () => {
  const el = document.createElement("div");
  const hooks = { postPrompt: vi.fn(), pickFile: vi.fn(), record: vi.fn() };
  const panel = mountAi(el, fakeStudio(), hooks);
  panel.render();
  return { el, hooks, panel };
};

describe("mountAi generators", () => {
  it("renders section select (2 sections), style select, 4 generator buttons", () => {
    const { el } = mount();
    expect(el.querySelector(".aisec")).toBeTruthy();
    expect(el.querySelector(".aistyle")).toBeTruthy();
    expect(el.querySelectorAll(".aigen").length).toBe(4);
  });
  it("clicking Bassline calls aiGenerate with kind, selected section and style", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountAi(el, s, { postPrompt: vi.fn(), pickFile: vi.fn(), record: vi.fn() }).render();
    (el.querySelector(".aisec") as HTMLSelectElement).value = "1";
    ([...el.querySelectorAll(".aigen")] as HTMLElement[]).find((b) => b.dataset.kind === "bassline")!.click();
    expect(s.aiGenerate).toHaveBeenCalledWith("bassline", 1, "house");
  });
});

describe("mountAi prompt box", () => {
  it("Go posts the trimmed prompt; empty prompt posts nothing", () => {
    const { el, hooks } = mount();
    (el.querySelector(".aigo") as HTMLElement).click();
    expect(hooks.postPrompt).not.toHaveBeenCalled();
    (el.querySelector(".aiprompt") as HTMLTextAreaElement).value = "  darker beat  ";
    (el.querySelector(".aigo") as HTMLElement).click();
    expect(hooks.postPrompt).toHaveBeenCalledWith("darker beat");
  });
  it("busy status disables Go and shows the message; ok re-enables", () => {
    const { el, panel } = mount();
    panel.setStatus("busy", "Thinking…");
    expect((el.querySelector(".aigo") as HTMLButtonElement).disabled).toBe(true);
    expect(el.querySelector(".aistatus")!.textContent).toBe("Thinking…");
    panel.setStatus("ok", "Applied — Ctrl+Z to undo");
    expect((el.querySelector(".aigo") as HTMLButtonElement).disabled).toBe(false);
  });
  it("busy also disables the generator buttons and ignores their clicks", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    const panel = mountAi(el, s, { postPrompt: vi.fn(), pickFile: vi.fn(), record: vi.fn() });
    panel.render();
    panel.setStatus("busy", "Thinking…");
    const gens = [...el.querySelectorAll(".aigen")] as HTMLButtonElement[];
    expect(gens.every((b) => b.disabled)).toBe(true);
    gens[0].click();
    expect(s.aiGenerate).not.toHaveBeenCalled();
    panel.setStatus("ok", "Applied — Ctrl+Z to undo");
    expect(([...el.querySelectorAll(".aigen")] as HTMLButtonElement[]).every((b) => !b.disabled)).toBe(true);
  });
  it("re-render preserves the typed prompt", () => {
    const { el, panel } = mount();
    (el.querySelector(".aiprompt") as HTMLTextAreaElement).value = "keep me";
    panel.render();
    expect((el.querySelector(".aiprompt") as HTMLTextAreaElement).value).toBe("keep me");
  });
});

describe("mountAi beatbox (file)", () => {
  it("Voice→beat button calls pickFile with the selected section", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    const hooks = { postPrompt: vi.fn(), pickFile: vi.fn(), record: vi.fn() };
    mountAi(el, s, hooks).render();
    (el.querySelector(".aisec") as HTMLSelectElement).value = "1";
    (el.querySelector(".btbfile") as HTMLButtonElement).click();
    expect(hooks.pickFile).toHaveBeenCalledWith(1);
  });
  it("busy disables the Voice→beat button", () => {
    const el = document.createElement("div");
    const panel = mountAi(el, fakeStudio(), { postPrompt: vi.fn(), pickFile: vi.fn(), record: vi.fn() });
    panel.render();
    panel.setStatus("busy", "Analyzing…");
    expect((el.querySelector(".btbfile") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("mountAi beatbox (record)", () => {
  it("Record calls record(section, bars) with the selected section and bars", () => {
    const el = document.createElement("div");
    const hooks = { postPrompt: vi.fn(), pickFile: vi.fn(), record: vi.fn() };
    mountAi(el, fakeStudio(), hooks).render();
    (el.querySelector(".aisec") as HTMLSelectElement).value = "1";
    (el.querySelector(".btbbars") as HTMLSelectElement).value = "2";
    (el.querySelector(".btbrec") as HTMLButtonElement).click();
    expect(hooks.record).toHaveBeenCalledWith(1, 2);
  });
  it("defaults to 1 bar", () => {
    const el = document.createElement("div");
    const hooks = { postPrompt: vi.fn(), pickFile: vi.fn(), record: vi.fn() };
    mountAi(el, fakeStudio(), hooks).render();
    (el.querySelector(".btbrec") as HTMLButtonElement).click();
    expect(hooks.record).toHaveBeenCalledWith(0, 1);
  });
  it("busy disables the Record button and bars selector", () => {
    const el = document.createElement("div");
    const panel = mountAi(el, fakeStudio(), { postPrompt: vi.fn(), pickFile: vi.fn(), record: vi.fn() });
    panel.render();
    panel.setStatus("busy", "Recording… beatbox now");
    expect((el.querySelector(".btbrec") as HTMLButtonElement).disabled).toBe(true);
    expect((el.querySelector(".btbbars") as HTMLSelectElement).disabled).toBe(true);
  });
  it("countIn invokes the injected count-in player with (beatMs, beats)", () => {
    const el = document.createElement("div");
    const play = vi.fn();
    const panel = mountAi(el, fakeStudio(), { postPrompt: vi.fn(), pickFile: vi.fn(), record: vi.fn() }, play);
    panel.render();
    panel.countIn(500, 4);
    expect(play).toHaveBeenCalledWith(500, 4);
  });
});
