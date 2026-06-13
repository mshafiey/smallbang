// packages/vscode-extension/grammar.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const dir = path.dirname(fileURLToPath(import.meta.url));
const g = JSON.parse(readFileSync(path.join(dir, "syntaxes", "track.tmLanguage.json"), "utf8"));

describe("track.tmLanguage.json", () => {
  it("is a valid TextMate grammar for source.track with patterns", () => {
    expect(g.scopeName).toBe("source.track");
    expect(Array.isArray(g.patterns)).toBe(true);
    expect(g.patterns.length).toBeGreaterThan(0);
  });
  it("every pattern has a valid match/begin regex (no syntax errors)", () => {
    const repo = g.repository ?? {};
    const all = [...g.patterns, ...Object.values(repo)] as any[];
    for (const p of all) {
      if (p.match) expect(() => new RegExp(p.match)).not.toThrow();
      if (p.begin) expect(() => new RegExp(p.begin)).not.toThrow();
      if (p.end) expect(() => new RegExp(p.end)).not.toThrow();
    }
  });
  it("matches comments and keywords (spot-check a pattern exists)", () => {
    const src = JSON.stringify(g);
    expect(src).toMatch(/comment/);
    expect(src).toMatch(/keyword/);
    expect(src).toMatch(/bpm|inst|tempo/);
  });
});
