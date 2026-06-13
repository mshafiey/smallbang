// packages/language-server/src/index.test.ts
import { describe, it, expect } from "vitest";
import { diagnostics, completions, hover, outline, startServer } from "./index";
describe("index exports", () => {
  it("exposes the analysis core + startServer", () => {
    expect(typeof diagnostics).toBe("function");
    expect(typeof completions).toBe("function");
    expect(typeof hover).toBe("function");
    expect(typeof outline).toBe("function");
    expect(typeof startServer).toBe("function");
  });
});
