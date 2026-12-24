import * as ort from "onnxruntime-web/webgpu";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import { nms } from "../lib/detections";
import { COCO_VI } from "../lib/labels";
import { reportProgress, serve } from "../lib/rpc";
import type { Detection, ModelKey } from "../types";

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
ort.env.logLevel = "error";

const MIN_SCORE = 0.2; // lọc thô; ngưỡng người dùng chọn được áp ở giao diện

interface Model {
  detect(image: ImageBitmap, still: boolean): Promise<Detection[]>;
}

// ---------- YOLOE (prompt-free) ----------
// Lọc nhãn không phải đồ vật và lấy 300 kết quả tốt nhất nằm sẵn trong file .onnx, xem tools/export_yoloe.py.
const LIVE = { file: "yoloe-26n-448.onnx", size: 448, note: "Đang tải mô hình quét (15 MB, chỉ lần đầu)…" };
const STILL = { file: "yoloe-11s-640.onnx", size: 640, note: "Đang tải mô hình phân tích ảnh (46 MB, chỉ lần đầu)…" };
type Variant = typeof LIVE;

async function loadYoloe(): Promise<Model> {
  const base = import.meta.env.BASE_URL + "models/";
  const res = await fetch(base + "yoloe-labels.json");
  if (!res.ok) throw new Error("Thiếu file models/yoloe-labels.json");
  const labels: { en: string[]; vi: string[] } = await res.json();

  let provider: "webgpu" | "wasm" = (await navigator.gpu?.requestAdapter().catch(() => null)) ? "webgpu" : "wasm";
  const canvas = new OffscreenCanvas(LIVE.size, LIVE.size);
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  const sessions = new Map<Variant, ort.InferenceSession>();

  async function run(session: ort.InferenceSession, size: number, image: ImageBitmap | OffscreenCanvas) {
    const { width: w, height: h } = image;
    const k = Math.min(size / w, size / h);
    const dx = (size - w * k) / 2;
    const dy = (size - h * k) / 2;
    const n = size * size;
    if (canvas.width !== size) canvas.width = canvas.height = size;
    g.fillStyle = "#727272"; // màu đệm mà YOLO dùng lúc huấn luyện
    g.fillRect(0, 0, size, size);
    g.drawImage(image, dx, dy, w * k, h * k);
    const px = g.getImageData(0, 0, size, size).data;
    const x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
      x[i] = px[4 * i] / 255;
      x[n + i] = px[4 * i + 1] / 255;
      x[2 * n + i] = px[4 * i + 2] / 255;
    }
    const out = await session.run({ images: new ort.Tensor("float32", x, [1, 3, size, size]) });
    const b = out.boxes.data as Float32Array;
    const sc = out.scores.data as Float32Array;
    const c = out.classes.data as Int32Array;
    const m = sc.length;
    const dets: Detection[] = [];
    for (let i = 0; i < m && sc[i] >= MIN_SCORE; i++) { // điểm đã xếp giảm dần
      const x1 = Math.max(0, (b[i] - b[2 * m + i] / 2 - dx) / k);
      const y1 = Math.max(0, (b[m + i] - b[3 * m + i] / 2 - dy) / k);
      const x2 = Math.min(w, (b[i] + b[2 * m + i] / 2 - dx) / k);
      const y2 = Math.min(h, (b[m + i] + b[3 * m + i] / 2 - dy) / k);
      const key = labels.en[c[i]];
      if (x2 > x1 && y2 > y1) dets.push({ key, name: labels.vi[c[i]] || key, score: sc[i], bbox: [x1, y1, x2 - x1, y2 - y1] });
    }
    return nms(dets, 0.6, 0.6);
  }

  async function getSession(v: Variant) {
    const ready = sessions.get(v);
    if (ready) return ready;
    reportProgress(v.note);
    const create = () => ort.InferenceSession.create(base + v.file, { executionProviders: [provider] });
    let session: ort.InferenceSession;
    try {
      session = await create();
      await run(session, v.size, new OffscreenCanvas(64, 64)); // chạy nháp để lộ lỗi GPU ngay từ đầu
    } catch (e) {
      if (provider === "wasm") throw e;
      console.warn("WebGPU lỗi, chuyển sang CPU:", e);
      provider = "wasm";
      session = await create();
    }
    sessions.set(v, session);
    return session;
  }

  await getSession(LIVE);
  return {
    async detect(image, still) {
      const v = still ? STILL : LIVE;
      return run(await getSession(v), v.size, image);
    },
  };
}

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

const loaders: Record<ModelKey, () => Promise<Model>> = { yoloe: loadYoloe, coco: loadCoco };
const models: Partial<Record<ModelKey, Model>> = {};
const getModel = async (key: ModelKey) => (models[key] ??= await loaders[key]());

serve({
  load: async ({ model }: { model: ModelKey }) => void (await getModel(model)),
  detect: async ({ model, image, still }: { model: ModelKey; image: ImageBitmap; still: boolean }) => {
    try {
      return await (await getModel(model)).detect(image, still);
    } finally {
      image.close();
    }
  },
});
