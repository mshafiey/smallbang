import { defineConfig } from "vitest/config";
// In this monorepo, resolve the engine ("smallbang-sound-engine") to its TypeScript source, not its built dist/.
export default defineConfig({ resolve: { conditions: ["smallbang-source"] }, test: { environment: "node" } });
