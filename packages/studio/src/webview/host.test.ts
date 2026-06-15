import { describe, it, expect, vi } from "vitest";
import { createHostRpc } from "./host";

describe("createHostRpc", () => {
  it("correlates a response to its request by reqId", async () => {
    const sent: any[] = [];
    const rpc = createHostRpc((m) => sent.push(m));
    const p = rpc.request("readProjectFile", { rel: "a.track" });
    expect(sent).toHaveLength(1);
    const reqId = sent[0].reqId;
    expect(sent[0]).toMatchObject({ type: "rpc", method: "readProjectFile", payload: { rel: "a.track" } });
    rpc.resolve({ type: "rpcResult", reqId, result: "hello" });
    await expect(p).resolves.toBe("hello");
  });

  it("ignores a result with an unknown reqId", async () => {
    const rpc = createHostRpc(() => {});
    expect(() => rpc.resolve({ type: "rpcResult", reqId: "nope", result: 1 })).not.toThrow();
  });
});
