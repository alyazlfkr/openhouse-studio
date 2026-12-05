import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@revs/shared-types": path.resolve(rootDir, "packages/shared-types/src/index.ts"),
      "@revs/core-engine": path.resolve(rootDir, "packages/core-engine/src/index.ts"),
      "@revs/canvas-compositor": path.resolve(rootDir, "packages/canvas-compositor/src/index.ts"),
      "@revs/ai-providers": path.resolve(rootDir, "packages/ai-providers/src/index.ts"),
      "@revs/web-media": path.resolve(rootDir, "packages/web-media/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    include: [
      "packages/*/tests/**/*.test.ts",
      "apps/*/tests/**/*.test.ts",
      "apps/*/tests/**/*.test.tsx",
    ],
  },
});
