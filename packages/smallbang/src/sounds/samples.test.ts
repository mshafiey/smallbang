import { describe, it, expect } from "vitest";
import { SAMPLES } from "./samples";

describe("sample registry", () => {
  it("maps the four drum samples to /samples/ urls", () => {
    expect(Object.keys(SAMPLES)).toEqual(
      expect.arrayContaining(["808kick", "808snare", "808hat", "808clap"]),
    );
  });
  it("every url is under /samples/", () => {
    for (const [name, url] of Object.entries(SAMPLES)) {
      expect(url, name).toMatch(/^\/samples\/.+\.wav$/);
    }
  });
});
