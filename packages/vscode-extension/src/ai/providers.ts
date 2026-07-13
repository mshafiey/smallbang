// BYO-key LLM transport. Two wire formats cover most hosts: "anthropic" (messages API) and
// "openai" (chat completions — OpenAI, OpenRouter, Groq, Ollama, ... via baseUrl). No vscode
// import: fully unit-testable; the key is passed in and never logged.
export interface AiConfig { provider: "anthropic" | "openai"; model: string; baseUrl: string; apiKey: string }

export type FetchLike = (url: string, init: {
  method: string; headers: Record<string, string>; body: string; signal: AbortSignal;
}) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

const TIMEOUT_MS = 60_000;

export async function callLLM(cfg: AiConfig, system: string, user: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike): Promise<string> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const anthropic = cfg.provider === "anthropic";
    const base = (cfg.baseUrl || (anthropic ? "https://api.anthropic.com" : "https://api.openai.com/v1")).replace(/\/+$/, "");
    const url = anthropic ? `${base}/v1/messages` : `${base}/chat/completions`;
    const headers: Record<string, string> = anthropic
      ? { "content-type": "application/json", "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01" }
      : { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` };
    const body = anthropic
      ? JSON.stringify({ model: cfg.model, max_tokens: 4096, system, messages: [{ role: "user", content: user }] })
      : JSON.stringify({ model: cfg.model, messages: [{ role: "system", content: system }, { role: "user", content: user }] });
    const r = await fetchImpl(url, { method: "POST", headers, body, signal: ac.signal });
    const raw = await r.text();
    if (!r.ok) throw new Error(`AI request failed (${r.status}): ${raw.slice(0, 200)}`);
    let j;
    try { j = JSON.parse(raw); } catch { throw new Error("AI response was not valid JSON"); }
    const t = anthropic
      ? (j.content ?? []).find((b: { type?: string; text?: string }) => b.type === "text")?.text
      : j.choices?.[0]?.message?.content;
    if (typeof t !== "string") throw new Error("AI response had no text");
    return t;
  } finally { clearTimeout(timer); }
}
