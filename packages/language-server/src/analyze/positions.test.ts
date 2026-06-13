import { describe, it, expect } from "vitest";
import { lineAt, tokenAt, classifyContext } from "./positions";

describe("positions", () => {
  it("lineAt returns the 0-based line text", () => {
    expect(lineAt("bpm 120\nkick x", 1)).toBe("kick x");
  });
  it("tokenAt returns the whitespace-token under a column", () => {
    expect(tokenAt("inst lead = saw", 6)).toEqual({ token: "lead", startCol: 5, endCol: 9 });
    expect(tokenAt("inst lead = saw", 0)).toEqual({ token: "inst", startCol: 0, endCol: 4 });
  });
  it("classifyContext detects line-start vs inst-preset vs scale-flavour vs param", () => {
    expect(classifyContext("", 0).kind).toBe("lineStart");
    expect(classifyContext("inst lead = preset ", 19).kind).toBe("preset");
    expect(classifyContext("inst lead = sample ", 19).kind).toBe("sample");
    expect(classifyContext("use kit ", 8).kind).toBe("kit");
    expect(classifyContext("scale C ", 8).kind).toBe("scaleFlavour");
    expect(classifyContext("inst lead = saw ", 16).kind).toBe("param");
    expect(classifyContext("auto lead ", 10).kind).toBe("autoTarget");
  });
});
