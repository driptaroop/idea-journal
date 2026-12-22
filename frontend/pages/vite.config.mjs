import { defineConfig } from "vite";
import { companion } from "../companion.ts";

export default defineConfig({
  base: "/idea-journal/",
  plugins: [companion()],
  build: {
    outDir: "../../build/pages",
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
