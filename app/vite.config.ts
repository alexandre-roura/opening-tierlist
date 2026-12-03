import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "/opening-tierlist/",
  plugins: [react()],
  server: { fs: { allow: [".."] } },
  css: { modules: { localsConvention: "camelCaseOnly" } },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    exclude: ["e2e/**", "node_modules/**"],
  },
});
