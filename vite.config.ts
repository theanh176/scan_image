import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Cho phép mở qua đường hầm Cloudflare để thử camera trên điện thoại
const allowedHosts = [".trycloudflare.com"];

export default defineConfig({
  plugins: [react()],
  worker: { format: "es" },
  optimizeDeps: { exclude: ["onnxruntime-web", "@huggingface/transformers"] },
  server: { port: 5173, allowedHosts },
  preview: { port: 4173, allowedHosts },
  build: { target: "es2022", chunkSizeWarningLimit: 2500 },
});
