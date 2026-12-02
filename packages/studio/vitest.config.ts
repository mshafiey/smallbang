import { defineConfig } from "vitest/config";
// Logic tests run in node (fast); view tests opt into happy-dom via a `// @vitest-environment happy-dom` pragma.
// In this monorepo, resolve the engine ("smallbang-sound-engine") to its TypeScript source, not its built dist/.
export default defineConfig({ resolve: { conditions: ["smallbang-source"] }, test: { environment: "node", setupFiles: ["./vitest.setup.ts"] } });
