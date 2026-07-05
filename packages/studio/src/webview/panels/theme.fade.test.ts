// @vitest-environment jsdom
//
// Locks the fade-dot ("`.tl-fh`") hit-target arming contract from Phase 5a Task 4:
// the 9x9 fade dots must show a HOVER visual hint (opacity) on any block, but must only
// become a live pointer-events hit target on the SELECTED block. Before the fix, a single
// combined rule armed `pointer-events:auto` on BOTH `:hover` and `.sel`, so merely hovering
// an unselected block to move/trim it put a live fade hit target over its corners.
//
// Why this file reads theme.css from disk instead of asserting on the mounted timeline DOM:
// jsdom cannot simulate real `:hover` pseudo-class state — `Element.matches(':hover')` is
// always `false` in jsdom (verified experimentally), and there is no CSS engine hook to force
// it. So a `getComputedStyle` assertion made *while hovering* is not obtainable here, and the
// vitest config for this package defaults to `css: false` (see vitest.config.ts), meaning an
// imported `theme.css` isn't even evaluated by a mounted-component test. The only way to lock
// "a :hover selector must never grant pointer-events:auto" is to assert on the CSS source
// text itself. We also add a DOM-cascade check below for the half of the contract jsdom CAN
// resolve (class-selector arming), using the real rules extracted from theme.css so the two
// checks can't drift apart.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const CSS_PATH = join(__dirname, "..", "theme.css");
const css = readFileSync(CSS_PATH, "utf8");

// Minimal CSS rule splitter (no nesting/at-rules in this stylesheet): split on `}`, keep
// only chunks whose selector list mentions `.tl-fh`.
function fadeDotRules(source: string): string[] {
  return source
    .split("}")
    .map((chunk) => chunk + "}")
    .filter((chunk) => {
      const brace = chunk.indexOf("{");
      if (brace < 0) return false;
      return /\.tl-fh\b/.test(chunk.slice(0, brace));
    });
}

const rules = fadeDotRules(css);

describe("fade-dot hit-target arming contract (theme.css source)", () => {
  it("found the fade-dot rules to check (sanity: extraction isn't silently empty)", () => {
    expect(rules.length).toBeGreaterThanOrEqual(2);
  });

  it("no rule whose selector contains :hover grants pointer-events:auto to .tl-fh", () => {
    for (const rule of rules) {
      const brace = rule.indexOf("{");
      const selectorPart = rule.slice(0, brace);
      const body = rule.slice(brace);
      const selectors = selectorPart.split(",");
      const hasHoverSelector = selectors.some((s) => s.includes(":hover"));
      if (hasHoverSelector) {
        expect(body).not.toMatch(/pointer-events\s*:\s*auto/);
      }
    }
  });

  it("the base .tl-fh rule is inert (pointer-events:none) and a .sel rule arms it (pointer-events:auto)", () => {
    const base = rules.find((r) => /^\.tl-fh\{/.test(r.trim()));
    expect(base).toBeDefined();
    expect(base).toMatch(/pointer-events\s*:\s*none/);

    const selRule = rules.find((r) => r.includes(".sel") && r.includes("pointer-events"));
    expect(selRule).toBeDefined();
    expect(selRule).toMatch(/pointer-events\s*:\s*auto/);
  });
});

describe("fade-dot hit-target arming — DOM cascade (jsdom, class-selector half)", () => {
  // jsdom DOES correctly resolve descendant/class selectors via getComputedStyle (verified
  // experimentally), just not :hover state. This locks the selection-based arming end-to-end
  // using the actual rules extracted from theme.css above — it intentionally does not attempt
  // to exercise :hover; the source-text test above carries that half of the contract.
  const style = document.createElement("style");
  style.textContent = rules.join("\n");
  document.head.appendChild(style);

  function fadeDotIn(blockClass: string): HTMLElement {
    const block = document.createElement("div");
    block.className = blockClass;
    const fh = document.createElement("div");
    fh.className = "tl-fh in";
    block.appendChild(fh);
    document.body.appendChild(block);
    return fh;
  }

  it("fade dot in an UNSELECTED, non-hovered block resolves pointer-events:none", () => {
    const fh = fadeDotIn("tl-block");
    expect(getComputedStyle(fh).pointerEvents).toBe("none");
  });

  it("fade dot in the SELECTED block (.tl-block.sel) resolves pointer-events:auto", () => {
    const fh = fadeDotIn("tl-block sel");
    expect(getComputedStyle(fh).pointerEvents).toBe("auto");
  });
});
