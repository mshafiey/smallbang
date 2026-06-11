import { defineConfig } from "astro/config";

// Multi-language static site for GitHub Pages — https://fastprompt.github.io/sound-engine/
export default defineConfig({
  site: "https://fastprompt.github.io",
  base: "/sound-engine/",
  i18n: {
    defaultLocale: "en",
    locales: ["en", "fa"],
  },
});
