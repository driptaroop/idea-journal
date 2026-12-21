import { apiViewer } from "../../api-spec/viewer/plugin";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwind(), apiViewer()],
  base: "/",
  build: {
    // Preserve native light-dark() so a manual theme overrides the system.
    cssTarget: ["chrome123", "firefox120", "safari17.5"],
  },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
});
