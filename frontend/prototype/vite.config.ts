import { apiViewer } from "../../api-spec/viewer/plugin";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwind(), apiViewer()],
  base: "/",
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
});
