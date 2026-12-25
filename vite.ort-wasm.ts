import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { constants, gzipSync } from "node:zlib";
import type { Plugin } from "vite";

const FILES: Record<string, string> = {
  "virtual:ort-wasm/cpu": "onnxruntime-web/ort-wasm-simd-threaded.wasm",
  "virtual:ort-wasm/gpu": "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm",
};
const built = new Map<string, { url: string; data: Buffer }>();

function build(id: string) {
  let file = built.get(id);
  if (!file) {
    const wasm = readFileSync(createRequire(import.meta.url).resolve(FILES[id]));
    const data = gzipSync(wasm, { level: constants.Z_BEST_COMPRESSION });
    const hash = createHash("sha256").update(data).digest("hex").slice(0, 8);
    file = { url: `/assets/ort-${id.split("/")[1]}-${hash}.bin`, data }; // đuôi .bin để không máy chủ nào tự giải nén
    built.set(id, file);
  }
  return file;
}

/**
 * Nén sẵn bộ chạy ONNX Runtime thành file tĩnh.
 * Nếu để máy chủ tự nén thì khi mạng đứt không tải tiếp phần đã nén được, và không biết trước dung lượng để hiện tiến độ.
 */
export function ortWasm(): Plugin {
  let serving = false;
  return {
    name: "ort-wasm",
    configResolved: (config) => void (serving = config.command === "serve"),
    resolveId: (id) => (id in FILES ? "\0" + id : undefined),
    load(id) {
      if (!(id.slice(1) in FILES)) return;
      const { url, data } = build(id.slice(1));
      if (!serving) this.emitFile({ type: "asset", fileName: url.slice(1), source: data });
      return `export const url = ${JSON.stringify(url)}; export const bytes = ${data.length};`;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = [...built.values()].find((f) => f.url === req.url);
        if (!file) return next();
        res.setHeader("Content-Type", "application/octet-stream");
        res.end(file.data);
      });
    },
  };
}
