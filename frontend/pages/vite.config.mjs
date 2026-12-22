import { defineConfig } from "vite";

export default defineConfig({
  base: "/idea-journal/",
  build: {
    outDir: "../../build/pages",
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
