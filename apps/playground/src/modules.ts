import type { Resolver } from "smallbang-sound-engine";

// Resolves a module name to a bundled .track served from public/tracks/.
// Returns null when the file is missing or the fetch fails. Note: dev servers
// and SPA hosts serve index.html (text/html, HTTP 200) for unknown paths, so a
// text/html response is treated as "not found" rather than a module's text.
export const fetchModule: Resolver = async (name) => {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}tracks/${encodeURIComponent(name)}.track`);
    if (!res.ok) return null;
    if ((res.headers.get("content-type") || "").includes("text/html")) return null;
    return await res.text();
  } catch {
    return null;
  }
};
