import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// base "./" lets the built game run from any static host path (GitHub Pages, itch.io).
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        // Game content (about 700 kB of JSON), Zod and React get their own long-lived chunks, so a
        // code change doesn't re-download the content, chunks load in parallel and none passes 400 kB.
        codeSplitting: {
          groups: [
            { name: "react", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 3 },
            { name: "zod", test: /[\\/]node_modules[\\/]zod[\\/]/, priority: 3 },
            { name: "species", test: /[\\/]src[\\/]content[\\/]species[\\/]/, priority: 2 },
            { name: "content", test: /[\\/]src[\\/]content[\\/].*\.json$/, priority: 1 },
          ],
        },
      },
    },
  },
  test: {
    globals: true,
    environment: "node",
  },
});
