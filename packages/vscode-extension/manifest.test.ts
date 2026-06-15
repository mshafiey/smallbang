// packages/vscode-extension/manifest.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const dir = path.dirname(fileURLToPath(import.meta.url));
const json = (f: string) => JSON.parse(readFileSync(path.join(dir, f), "utf8"));

describe("extension manifest", () => {
  it("declares the track language + grammar + activation + main", () => {
    const m = json("package.json");
    expect(m.engines.vscode).toBeTruthy();
    expect(m.main).toBe("./dist/extension.js");
    const lang = m.contributes.languages.find((l: any) => l.id === "track");
    expect(lang.extensions).toContain(".track");
    expect(lang.configuration).toBe("./language-configuration.json");
    const g = m.contributes.grammars.find((x: any) => x.language === "track");
    expect(g.scopeName).toBe("source.track");
    expect(g.path).toBe("./syntaxes/track.tmLanguage.json");
    expect(m.activationEvents).toContain("onLanguage:track");
  });
  it("contributes the openStudio command and track-project language", () => {
    const m = json("package.json");
    const ids = m.contributes.commands.map((c: any) => c.command);
    expect(ids).toContain("smallbang-track.openStudio");
    expect(ids).not.toContain("smallbang-track.play");
    const sbLang = m.contributes.languages.find((l: any) => l.id === "track-project");
    expect(sbLang.extensions).toContain(".sb");
    expect(m.activationEvents).toContain("onLanguage:track-project");
  });
  it("language-configuration is valid JSON with comment config", () => {
    const c = json("language-configuration.json");
    expect(c.comments.lineComment).toBe("#");
  });
});
