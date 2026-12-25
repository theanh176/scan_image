import * as ort from "onnxruntime-web/wasm";
import mjsUrl from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import * as cpuRuntime from "virtual:ort-wasm/cpu";
import * as gpuRuntime from "virtual:ort-wasm/gpu";
import { pruneCache } from "../lib/download";
import { COCO_VI } from "../lib/labels";
import { reportProgress, serve } from "../lib/rpc";
import { loadYoloe, MIN_SCORE, type Model, MODEL_URLS, type Yoloe } from "../lib/yoloe";
import type { ModelKey } from "../types";

ort.env.wasm.wasmPaths = { mjs: mjsUrl }; // file .mjs riêng để chạy đa luồng
ort.env.logLevel = "error";

// ---------- COCO-SSD ----------
async function loadCoco(): Promise<Model> {
  reportProgress("Đang tải mô hình COCO-SSD…");
  const tf = await import("@tensorflow/tfjs");
  const cocoSsd = await import("@tensorflow-models/coco-ssd");
  await tf.ready();
  const model = await cocoSsd.load({ base: "mobilenet_v2" });
  return {
    async detect(image) {
      const input = tf.browser.fromPixels(image);
      try {
        const out = await model.detect(input, 100, MIN_SCORE);
        return out.map((p) => ({ key: p.class, name: COCO_VI[p.class] ?? p.class, score: p.score, bbox: p.bbox }));
      } finally {
        input.dispose();
      }
    },
  };
}

async function loadCpuYoloe(): Promise<Yoloe> {
  const model = await loadYoloe(ort, "wasm", cpuRuntime);
  void pruneCache([...MODEL_URLS, cpuRuntime.url, gpuRuntime.url]).catch(() => {});
  return model;
}

const loaders: Record<ModelKey, () => Promise<Model | Yoloe>> = { yoloe: loadCpuYoloe, coco: loadCoco };
const models: Partial<Record<ModelKey, Model | Yoloe>> = {};
const getModel = async (key: ModelKey) => (models[key] ??= await loaders[key]());

serve({
  /** Trả về thời gian nhận diện mỗi khung (ms), nếu có đo. */
  load: async ({ model }: { model: ModelKey }) => {
    const m = await getModel(model);
    return "msPerFrame" in m ? m.msPerFrame : null;
  },
  detect: async ({ model, image, still }: { model: ModelKey; image: ImageBitmap; still: boolean }) => {
    try {
      return await (await getModel(model)).detect(image, still);
    } finally {
      image.close();
    }
  },
});
