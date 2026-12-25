// YOLOE chạy GPU. Khởi động mất vài giây nên chỉ nạp ngầm sau khi bản CPU đã dùng được, xem lib/models.ts.
import * as ort from "onnxruntime-web/webgpu";
import mjsUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url";
import * as runtime from "virtual:ort-wasm/gpu";
import { serve } from "../lib/rpc";
import { loadYoloe, type Yoloe } from "../lib/yoloe";

ort.env.wasm.wasmPaths = { mjs: mjsUrl };
ort.env.logLevel = "error";

let model: Yoloe | undefined;
const get = async () => (model ??= await loadYoloe(ort, "webgpu", runtime));

serve({
  load: async () => {
    if (!(await navigator.gpu?.requestAdapter())) throw new Error("máy không có GPU dùng được");
    return (await get()).msPerFrame;
  },
  detect: async ({ image }: { image: ImageBitmap }) => {
    try {
      return await (await get()).detect(image, false);
    } finally {
      image.close();
    }
  },
});
