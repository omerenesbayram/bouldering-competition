import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    // Same "@/..." shortcut as tsconfig.json, so tests can import "@/api/app".
    alias: { "@": path.resolve(import.meta.dirname) },
  },
  test: {
    include: ["api/**/*.test.ts", "tests/**/*.test.ts"],
  },
});
