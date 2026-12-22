import { companion } from "../companion";
import { apiViewer } from "../../api-spec/viewer/plugin";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwind(), apiViewer(), companion()],
  publicDir: "../prototype/public",
  build: {
    // Preserve native light-dark() so a manual theme overrides the system.
    cssTarget: ["chrome123", "firefox120", "safari17.5"],
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
          ],
        },
      },
    },
    outDir: "../../backend/cmd/idea-journal/web",
    emptyOutDir: true,
  },
});
