import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { ortWasm } from "./vite.ort-wasm.ts";

// Cho phép mở qua đường hầm Cloudflare để thử camera trên điện thoại
const allowedHosts = [".trycloudflare.com"];

// Cô lập trang để CPU được chạy đa luồng (SharedArrayBuffer). Trên Vercel khai báo trong vercel.json.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  plugins: [react(), ortWasm()],
  worker: { format: "es", plugins: () => [ortWasm()] },
  optimizeDeps: { exclude: ["onnxruntime-web", "@huggingface/transformers"] },
  server: { port: 5173, allowedHosts, headers },
  preview: { port: 4173, allowedHosts, headers },
  build: { target: "es2022", chunkSizeWarningLimit: 2500 },
});
