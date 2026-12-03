import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: process.env.MAGICSTORE_OPEN !== "0",
    proxy: {
      "/D/api": { target: "http://127.0.0.1:8787", changeOrigin: false },
      "/__proxy": { target: "http://127.0.0.1:8787", changeOrigin: false },
      "/__collector": { target: "http://127.0.0.1:8787", changeOrigin: false },
    },
  },
});
