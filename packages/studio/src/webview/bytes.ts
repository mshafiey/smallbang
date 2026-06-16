// Runtime-agnostic base64 <-> bytes. `btoa`/`atob` exist in browsers and in Node >= 16, so this
// one module works on both sides of the VS Code extension -> webview boundary.
//
// Why: that boundary's structured serialization does NOT reliably preserve `Uint8Array`/
// `ArrayBuffer` — a typed array arrives in the webview as a plain object, and `new Uint8Array(obj)`
// is empty, so decoding the clip's WAV fails silently. Carrying the bytes as a base64 string
// survives the boundary intact (clips are the only feature that ships raw binary to the webview).
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000; // chunk the String.fromCharCode spread to avoid call-stack overflow on MB-scale audio
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
