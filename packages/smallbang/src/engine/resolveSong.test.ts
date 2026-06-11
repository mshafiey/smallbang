import { describe, it, expect } from "vitest";
import { resolveSong, type Resolver } from "./resolveSong";

const mk = (map: Record<string, string>): Resolver => async (name) =>
  Object.prototype.hasOwnProperty.call(map, name) ? map[name] : null;

const SONG = (body: string) => `steps 4\n${body}\n[s x1]\nlead A1 . A1 .\n`;

describe("resolveSong", () => {
  it("merges imported instruments under local (local wins)", async () => {
    const resolve = mk({ pal: `inst lead = saw cutoff 999\ninst bass = square` });
    const { ir, errors } = await resolveSong(SONG(`use "pal"\ninst lead = preset pluck`), resolve);
    expect(errors).toEqual([]);
    expect(ir!.instruments.lead.cutoff).toBe(2500); // local pluck wins, not pal's 999
    expect(ir!.instruments.bass.wave).toBe("square"); // from pal
  });

  it("emits an override notice when local shadows an imported name", async () => {
    const resolve = mk({ pal: `inst lead = saw` });
    const { notices } = await resolveSong(SONG(`use "pal"\ninst lead = preset pluck`), resolve);
    expect(notices.some((n) => /lead/.test(n) && /pal/.test(n))).toBe(true);
  });

  it("emits no override notice when there is no overlap", async () => {
    const resolve = mk({ pal: `inst bass = square` });
    const { notices } = await resolveSong(SONG(`use "pal"\ninst lead = preset pluck`), resolve);
    expect(notices).toEqual([]);
  });

  it("lets a later import override an earlier one", async () => {
    const resolve = mk({ a: `inst lead = saw cutoff 100`, b: `inst lead = saw cutoff 200` });
    const { ir } = await resolveSong(SONG(`use "a"\nuse "b"`), resolve);
    expect(ir!.instruments.lead.cutoff).toBe(200);
  });

  it("resolves a nested import", async () => {
    const resolve = mk({ a: `use "b"`, b: `inst bass = square` });
    const { ir, errors } = await resolveSong(SONG(`use "a"`), resolve);
    expect(errors).toEqual([]);
    expect(ir!.instruments.bass.wave).toBe("square");
  });

  it("errors on an unknown module", async () => {
    const { ir, errors } = await resolveSong(SONG(`use "nope"`), mk({}));
    expect(ir).toBeNull();
    expect(errors[0].message).toMatch(/Unknown module "nope"/);
    expect(errors[0].line).toBe(2);
  });

  it("errors on a circular import without looping forever", async () => {
    const resolve = mk({ a: `use "b"\ninst x = saw`, b: `use "a"\ninst y = saw` });
    const { ir, errors } = await resolveSong(SONG(`use "a"`), resolve);
    expect(ir).toBeNull();
    expect(errors.some((e) => /[Cc]ircular/.test(e.message))).toBe(true);
  });

  it("imports instruments from a module whose steps do not divide 16", async () => {
    const resolve = mk({ odd: `steps 3\ninst bass = square` });
    const { ir, errors } = await resolveSong(SONG(`use "odd"`), resolve);
    expect(errors).toEqual([]);
    expect(ir!.instruments.bass.wave).toBe("square");
  });

  it("errors when arrange names a section that exists nowhere", async () => {
    const text = `steps 4\n[a x1]\nlead A1 . A1 .\narrange a zzz\n`;
    const { ir, errors } = await resolveSong(text, mk({}));
    expect(ir).toBeNull();
    expect(errors.some((e) => /unknown section "zzz"/.test(e.message))).toBe(true);
  });

  it("errors with 'Song has no tracks to play' for a section-less file", async () => {
    const { ir, errors } = await resolveSong(`inst lead = saw\n`, mk({}));
    expect(ir).toBeNull();
    expect(errors.length).toBe(1);
    expect(errors[0].message).toBe("Song has no tracks to play");
  });

  it("makes an imported section playable and arrangeable", async () => {
    const resolve = mk({ parts: `steps 4\n[bridge x1]\nkick x.x.\n` });
    const text = `steps 4\nuse "parts"\n[a x1]\nkick x...\narrange a bridge\n`;
    const { ir, errors } = await resolveSong(text, resolve);
    expect(errors).toEqual([]);
    expect(ir!.sections.map((s) => s.name)).toEqual(expect.arrayContaining(["a", "bridge"]));
  });

  it("plays a song whose only section comes from an import", async () => {
    const resolve = mk({ parts: `steps 4\n[bridge x1]\nkick x.x.\n` });
    const { ir, errors } = await resolveSong(`steps 4\nuse "parts"\narrange bridge\n`, resolve);
    expect(errors).toEqual([]);
    expect(ir!.sections.some((s) => s.name === "bridge")).toBe(true);
  });

  it("lets a local section override an imported one with a notice", async () => {
    const resolve = mk({ parts: `steps 4\n[drop x1]\nkick ...x\n` });
    const text = `steps 4\nuse "parts"\n[drop x1]\nkick xx..\narrange drop\n`;
    const { ir, notices } = await resolveSong(text, resolve);
    const drop = ir!.sections.find((s) => s.name === "drop")!;
    expect(drop.tracks[0].steps[0]).toEqual({ type: "hit", velocity: 0.8 });
    expect(notices.some((n) => /section "drop"/.test(n) && /parts/.test(n))).toBe(true);
  });
});
