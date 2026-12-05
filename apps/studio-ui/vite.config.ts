import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const packagesDir = path.resolve(currentDir, "../../packages");

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@revs/shared-types": path.resolve(packagesDir, "shared-types/src/index.ts"),
      "@revs/core-engine": path.resolve(packagesDir, "core-engine/src/index.ts"),
      "@revs/canvas-compositor": path.resolve(packagesDir, "canvas-compositor/src/index.ts"),
      "@revs/ai-providers": path.resolve(packagesDir, "ai-providers/src/index.ts"),
      "@revs/web-media": path.resolve(packagesDir, "web-media/src/index.ts"),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
});
