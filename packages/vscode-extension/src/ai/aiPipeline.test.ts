import { describe, it, expect, vi } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { runAiEdit, SYSTEM_PROMPT } from "./aiPipeline";

const VALID = "bpm 120\nbeats 4\nsteps 4\ninst kick = preset kick808\n[main]\nkick x . x .\n";
const realParse = (t: string) => {
  const { ir, errors } = parseTrack(t, { source: true });
  return { ok: !!ir && errors.length === 0, errors: errors.map((e: any) => e?.message ?? String(e)) };
};

describe("runAiEdit", () => {
  it("happy path returns the model text and sends prompt + file", async () => {
    const call = vi.fn(async () => VALID);
    const out = await runAiEdit("old text", "make it groove", call, realParse);
    expect(out).toBe(VALID);
    expect(call).toHaveBeenCalledTimes(1);
    const [sys, user] = call.mock.calls[0] as unknown as [string, string];
    expect(sys).toBe(SYSTEM_PROMPT);
    expect(user).toContain("make it groove");
    expect(user).toContain("old text");
  });
  it("strips a surrounding markdown fence", async () => {
    const out = await runAiEdit("t", "p", async () => "```track\n" + VALID + "```", realParse);
    expect(realParse(out).ok).toBe(true);
    expect(out).not.toContain("```");
  });
  it("retries once with the parse errors, then succeeds", async () => {
    const call = vi.fn()
      .mockResolvedValueOnce("bpm banana\n")
      .mockResolvedValueOnce(VALID);
    const out = await runAiEdit("t", "p", call, realParse);
    expect(out).toBe(VALID);
    expect(call).toHaveBeenCalledTimes(2);
    expect((call.mock.calls[1] as unknown as [string, string])[1]).toMatch(/failed to parse/i);
  });
  it("throws after two invalid attempts", async () => {
    const call = vi.fn(async () => "not a track file at all [[[");
    await expect(runAiEdit("t", "p", call, realParse)).rejects.toThrow(/did not parse/i);
    expect(call).toHaveBeenCalledTimes(2);
  });
  it("re-encodes to CRLF when the source doc is CRLF", async () => {
    const out = await runAiEdit("a\r\nb", "p", async () => VALID, realParse);
    expect(out).toContain("\r\n");
    expect(out).not.toMatch(/[^\r]\n/);
  });
});

describe("SYSTEM_PROMPT", () => {
  it("carries real engine vocabulary and the output rule", () => {
    expect(SYSTEM_PROMPT).toContain("kick808");     // a real preset from LANGUAGE_CATALOG
    expect(SYSTEM_PROMPT).toMatch(/ONLY the complete/i);
    expect(SYSTEM_PROMPT).toMatch(/no markdown fences/i);
  });
});
