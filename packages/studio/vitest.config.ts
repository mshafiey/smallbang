import { defineConfig } from "vitest/config";
// Logic tests run in node (fast); view tests opt into happy-dom via a `// @vitest-environment happy-dom` pragma.
export default defineConfig({ test: { environment: "node", setupFiles: ["./vitest.setup.ts"] } });
