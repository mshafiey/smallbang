import { describe, it, expect } from "vitest";
import { addRecent } from "./recentFiles";

describe("addRecent", () => {
  it("prepends a new path", () => {
    expect(addRecent(["/a"], "/b")).toEqual(["/b", "/a"]);
  });
  it("dedupes (moves an existing path to the front)", () => {
    expect(addRecent(["/a", "/b", "/c"], "/b")).toEqual(["/b", "/a", "/c"]);
  });
  it("caps the list at 10", () => {
    const ten = Array.from({ length: 10 }, (_, i) => `/f${i}`);
    const out = addRecent(ten, "/new");
    expect(out.length).toBe(10);
    expect(out[0]).toBe("/new");
    expect(out).not.toContain("/f9");
  });
});
