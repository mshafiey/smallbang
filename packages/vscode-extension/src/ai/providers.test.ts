import { describe, it, expect, vi } from "vitest";
import { callLLM, type AiConfig } from "./providers";

const capture = (responseBody: unknown, ok = true, status = 200) => {
  const calls: { url: string; init: any }[] = [];
  const fetchImpl = async (url: string, init: any) => {
    calls.push({ url, init });
    return { ok, status, text: async () => JSON.stringify(responseBody) };
  };
  return { calls, fetchImpl };
};
const cfg = (over: Partial<AiConfig> = {}): AiConfig =>
  ({ provider: "anthropic", model: "claude-sonnet-5", baseUrl: "", apiKey: "sk-test", ...over });

describe("callLLM anthropic", () => {
  it("shapes the request and extracts the text block", async () => {
    const { calls, fetchImpl } = capture({ content: [{ type: "text", text: "OUT" }] });
    const out = await callLLM(cfg(), "SYS", "USER", fetchImpl as any);
    expect(out).toBe("OUT");
    expect(calls[0].url).toBe("https://api.anthropic.com/v1/messages");
    expect(calls[0].init.headers["x-api-key"]).toBe("sk-test");
    expect(calls[0].init.headers["anthropic-version"]).toBe("2023-06-01");
    const body = JSON.parse(calls[0].init.body);
    expect(body).toMatchObject({ model: "claude-sonnet-5", system: "SYS", messages: [{ role: "user", content: "USER" }] });
  });
  it("honours a custom baseUrl", async () => {
    const { calls, fetchImpl } = capture({ content: [{ type: "text", text: "x" }] });
    await callLLM(cfg({ baseUrl: "http://127.0.0.1:9999" }), "s", "u", fetchImpl as any);
    expect(calls[0].url).toBe("http://127.0.0.1:9999/v1/messages");
  });
});

describe("callLLM openai-compatible", () => {
  it("shapes the request and extracts choices[0].message.content", async () => {
    const { calls, fetchImpl } = capture({ choices: [{ message: { content: "OUT" } }] });
    const out = await callLLM(cfg({ provider: "openai", model: "gpt-x" }), "SYS", "USER", fetchImpl as any);
    expect(out).toBe("OUT");
    expect(calls[0].url).toBe("https://api.openai.com/v1/chat/completions");
    expect(calls[0].init.headers.authorization).toBe("Bearer sk-test");
    const body = JSON.parse(calls[0].init.body);
    expect(body.messages).toEqual([{ role: "system", content: "SYS" }, { role: "user", content: "USER" }]);
  });
});

describe("callLLM errors", () => {
  it("non-2xx throws with status, without echoing the key", async () => {
    const { fetchImpl } = capture({ error: "nope" }, false, 401);
    await expect(callLLM(cfg(), "s", "u", fetchImpl as any)).rejects.toThrow(/401/);
    await expect(callLLM(cfg(), "s", "u", fetchImpl as any)).rejects.not.toThrow(/sk-test/);
  });
  it("missing text in the response throws", async () => {
    const { fetchImpl } = capture({ content: [] });
    await expect(callLLM(cfg(), "s", "u", fetchImpl as any)).rejects.toThrow(/no text/i);
  });
  it("openai empty choices / null content throws no-text", async () => {
    for (const body of [{ choices: [] }, { choices: [{ message: { content: null } }] }]) {
      const { fetchImpl } = capture(body);
      await expect(callLLM(cfg({ provider: "openai" }), "s", "u", fetchImpl as any)).rejects.toThrow(/no text/i);
    }
  });
  it("a 2xx non-JSON body throws a friendly error, not a raw SyntaxError", async () => {
    const fetchImpl = async () => ({ ok: true, status: 200, text: async () => "<html>oops</html>" });
    await expect(callLLM(cfg(), "s", "u", fetchImpl as any)).rejects.toThrow(/not valid JSON/i);
  });
  it("a trailing slash on baseUrl does not produce a double slash", async () => {
    const { calls, fetchImpl } = capture({ choices: [{ message: { content: "x" } }] });
    await callLLM(cfg({ provider: "openai", baseUrl: "https://openrouter.ai/api/v1/" }), "s", "u", fetchImpl as any);
    expect(calls[0].url).toBe("https://openrouter.ai/api/v1/chat/completions");
  });
  it("aborts a hung request after the 60s timeout", async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = (_url: string, init: any) =>
        new Promise((_res, rej) => init.signal.addEventListener("abort", () => rej(new Error("request aborted"))));
      const p = callLLM(cfg(), "s", "u", fetchImpl as any);
      const assertion = expect(p).rejects.toThrow(/aborted/);
      await vi.advanceTimersByTimeAsync(60_000);
      await assertion;
    } finally { vi.useRealTimers(); }
  });
});
