import { readFileSync } from "node:fs";
import { apiViewer } from "../../api-spec/viewer/plugin";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    apiViewer(),
    {
      name: "agent-skill",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "skills/idea-journal-research/SKILL.md",
          source: readFileSync(
            new URL("../../skills/idea-journal-research/SKILL.md", import.meta.url),
          ),
        });
      },
    },
  ],
  publicDir: "../prototype/public",
  build: {
    rollupOptions: {
      output: {
        manualChunks: { react: ["react", "react-dom", "react-dom/client"] },
      },
    },
    outDir: "../../backend/cmd/idea-journal/web",
    emptyOutDir: true,
  },
});
