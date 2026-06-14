import { defineConfig } from "astro/config";
import { fileURLToPath } from "node:url";
import rehypeRewriteDocLinks from "./src/rehype-rewrite-doc-links.mjs";
import sitemap from "@astrojs/sitemap";

// Repo root holds the canonical docs/ — let Vite read markdown from outside src.
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

// Multi-language static site for GitHub Pages — https://fastprompt.github.io/smallbang/
export default defineConfig({
  site: "https://fastprompt.github.io",
  base: "/smallbang/",
  integrations: [sitemap()],
  i18n: {
    defaultLocale: "en",
    locales: ["en", "fa"],
  },
  markdown: {
    rehypePlugins: [rehypeRewriteDocLinks],
  },
  vite: {
    server: {
      fs: {
        // Allow importing the canonical markdown that lives at the repo root.
        allow: [repoRoot],
      },
    },
  },
});
