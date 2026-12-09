import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    allowedHosts: ["academic-360.nguyentronghieu.io.vn"],
    port: 8811,
    strictPort: true,
    proxy: {
      "/api": "http://localhost:8812",
      "/health": "http://localhost:8812",
    },
  },
});
