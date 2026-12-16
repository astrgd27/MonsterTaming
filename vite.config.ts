import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// base "./" lets the built game run from any static host path (GitHub Pages, itch.io).
export default defineConfig({
  base: "./",
  plugins: [react()],
  test: {
    globals: true,
    environment: "node",
  },
});
