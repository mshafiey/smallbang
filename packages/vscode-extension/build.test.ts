// packages/vscode-extension/build.test.ts
import { describe, it, expect, beforeAll } from "vitest";
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, "dist", "server.js");

describe("server bundle", () => {
  beforeAll(() => { execSync("node esbuild.mjs", { cwd: dir, stdio: "inherit" }); });
  it("esbuild produces a non-trivial standalone server bundle", () => {
    expect(existsSync(out)).toBe(true);
    const js = readFileSync(out, "utf8");
    expect(js.length).toBeGreaterThan(5000);             // real bundle, not a stub
    expect(js).not.toMatch(/from ["']smallbang["']/);     // smallbang inlined (no bare import left)
    expect(js).not.toMatch(/from ["']vscode-languageserver/); // LSP lib inlined
  });
});
