import { describe, it, expect, vi } from "vitest";
import { panelBridgeFromRpc } from "./panelBridge";
import { bytesToBase64 } from "./bytes";
import type { HostRpc } from "./host";

describe("panelBridgeFromRpc.readProjectBytes", () => {
  it("decodes the base64 rpc result to bytes", async () => {
    const bytes = new Uint8Array([1, 2, 250]);
    const rpc: HostRpc = { request: vi.fn(async () => bytesToBase64(bytes)) as any, resolve: vi.fn() };
    const out = await panelBridgeFromRpc(rpc).readProjectBytes("v.wav");
    expect(Array.from(out!)).toEqual([1, 2, 250]);
    expect(rpc.request).toHaveBeenCalledWith("readProjectBytes", { rel: "v.wav" });
  });
  it("passes null through", async () => {
    const rpc: HostRpc = { request: vi.fn(async () => null) as any, resolve: vi.fn() };
    expect(await panelBridgeFromRpc(rpc).readProjectBytes("v.wav")).toBeNull();
  });
});
