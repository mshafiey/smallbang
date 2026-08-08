import { visit } from "unist-util-visit";

const BASE = (process.env.SMALLBANG_BASE || "/").replace(/\/?$/, "/");
const REPO = "https://github.com/mshafiey/smallbang";

// Split an href into its path part and an optional #anchor / ?query suffix.
function splitHash(href) {
  const m = href.match(/^([^#?]*)([#?].*)?$/);
  return { path: m[1] || "", rest: m[2] || "" };
}

// Map a *.md path (as written inside the docs) to the matching on-site route.
// Returns null when the href is not a doc link we own (leave untouched).
function mapDocPath(rawPath) {
  // Normalise: strip a leading ./, drop any ../ segments, keep the tail.
  let p = rawPath.replace(/^\.\//, "");
  // The repo-root README (../README.md) → GitHub repo home.
  if (/(^|\/)README\.md$/i.test(p) && /\.\.\//.test(rawPath) && !/learn/.test(rawPath)) {
    return REPO;
  }
  // Collapse leading ../ and docs/ noise so we match on the meaningful tail.
  p = p.replace(/^(\.\.\/)+/, "").replace(/^docs\//, "");

  // language-reference.md  →  reference/
  if (/(^|\/)language-reference\.md$/.test(p)) return `${BASE}reference/`;
  // language-tutorial.md   →  tutorial/
  if (/(^|\/)language-tutorial\.md$/.test(p)) return `${BASE}tutorial/`;
  // engine.md  →  engine/
  if (/(^|\/)engine\.md$/.test(p)) return `${BASE}engine/`;

  // learn/  index, with or without README.md
  if (/(^|\/)learn\/?$/.test(p)) return `${BASE}learn/`;
  if (/(^|\/)learn\/README\.md$/i.test(p)) return `${BASE}learn/`;
  // glossary.md (in learn) → learn/glossary/
  if (/(^|\/)glossary\.md$/.test(p)) return `${BASE}learn/glossary/`;
  // learn/NN-name.md  or bare NN-name.md → learn/NN-name/
  let m = p.match(/(?:^|\/)(\d{2}-[a-z0-9-]+)\.md$/i);
  if (m) return `${BASE}learn/${m[1]}/`;

  // README.md sitting beside a lesson (i.e. learn index) → learn/
  if (/^README\.md$/i.test(p)) return `${BASE}learn/`;

  return null;
}

export default function rehypeRewriteDocLinks() {
  return (tree) => {
    visit(tree, "element", (node) => {
      if (node.tagName !== "a" || !node.properties) return;
      const href = node.properties.href;
      if (typeof href !== "string" || href.length === 0) return;

      // Skip absolute URLs, mail, and pure in-page anchors (keep those working).
      if (/^(https?:|mailto:|#)/.test(href)) return;
      if (!/\.md(\b|#|\?|$)/.test(href) && !/(^|\/)learn\/?(#|\?|$)/.test(href)) return;

      const { path, rest } = splitHash(href);
      const mapped = mapDocPath(path);
      if (mapped == null) return;
      // GitHub repo links shouldn't carry doc anchors.
      node.properties.href = mapped === REPO ? mapped : mapped + rest;
    });
  };
}
