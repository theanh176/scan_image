import * as ort from "onnxruntime-web/webgpu";
import mjsUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import { nms } from "../lib/detections";
import { downloadModel } from "../lib/download";
import { COCO_VI } from "../lib/labels";
import { reportProgress, serve } from "../lib/rpc";
import { type Expected, isExpected, testPattern } from "../lib/selftest";
import { cpuThreads } from "../lib/threads";
import type { Detection, ModelKey } from "../types";

ort.env.wasm.wasmPaths = { mjs: mjsUrl, wasm: wasmUrl }; // file .mjs riêng để chạy CPU đa luồng
ort.env.logLevel = "error";

const MIN_SCORE = 0.2; // lọc thô; ngưỡng người dùng chọn được áp ở giao diện

interface Model {
  detect(image: ImageBitmap, still: boolean): Promise<Detection[]>;
}

// ---------- YOLOE (prompt-free) ----------
interface Variant {
  file: string;
  bytes: number; // dung lượng file, phải khớp chính xác
  size: number;
  note: string;
  expected: Expected;
}
// Chọn vị trí có đồ vật, bỏ nhãn không phải đồ vật và xếp hạng nằm sẵn trong file .onnx, xem tools/export_yoloe.py.
const LIVE: Variant = {
  file: "yoloe-26n-448-fast.onnx",
  bytes: 13_075_945,
  size: 448,
  note: "Đang tải mô hình quét",
  expected: { score: 0.736, labels: ["hot air balloon"], box: [0.5, 0.346, 0.592, 0.29] },
};
const STILL: Variant = {
  file: "yoloe-11s-640-fast.onnx",
  bytes: 42_871_917,
  size: 640,
  note: "Đang tải mô hình phân tích ảnh",
  expected: { score: 0.464, labels: ["sundial", "umbrella"], box: [0.501, 0.5, 0.596, 0.595] },
};

const NOT_OBJECT = "-"; // tên cảnh hoặc khái niệm, đánh dấu trong tools/labels_vi.txt

async function loadYoloe(): Promise<Model> {
  const base = import.meta.env.BASE_URL + "models/";
  const res = await fetch(base + "yoloe-labels.json");
  if (!res.ok) throw new Error("Thiếu file models/yoloe-labels.json");
  const labels: { en: string[]; vi: string[] } = await res.json();

  ort.env.wasm.numThreads = await cpuThreads();
  let gpu = !!(await navigator.gpu?.requestAdapter().catch(() => null));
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
      if (x2 > x1 && y2 > y1 && labels.vi[c[i]] !== NOT_OBJECT) dets.push({ key, name: labels.vi[c[i]] || key, score: sc[i], bbox: [x1, y1, x2 - x1, y2 - y1] });
    }
    return nms(dets, 0.6, 0.6);
  }

  async function selfTest(session: ort.InferenceSession, v: Variant) {
    const n = v.size;
    const out = await session.run({ images: new ort.Tensor("float32", testPattern(n), [1, 3, n, n]) });
    const scores = out.scores.data as Float32Array;
    const boxes = out.boxes.data as Float32Array;
    const label = labels.en[(out.classes.data as Int32Array)[0]];
    const box = [0, 1, 2, 3].map((i) => boxes[i * scores.length]);
    if (!isExpected(v.expected, n, scores, label, box)) throw new Error(`GPU tính sai (${label} ${scores[0].toFixed(3)})`);
  }

  /** Thời gian chạy một lượt (ms), bỏ lượt đầu vì còn khởi động. */
  async function speed(session: ort.InferenceSession, v: Variant) {
    const blank = new OffscreenCanvas(v.size, v.size);
    blank.getContext("2d");
    let best = Infinity;
    for (let i = 0; i < 4; i++) {
      const t0 = performance.now();
      await run(session, v.size, blank);
      if (i > 0) best = Math.min(best, performance.now() - t0);
    }
    return best;
  }

  async function getSession(v: Variant) {
    const ready = sessions.get(v);
    if (ready) return ready;
    reportProgress(`${v.note}…`);
    const mb = (n: number) => Math.round(n / 1e6);
    const model = await downloadModel(base + v.file, v.bytes, (loaded) =>
      reportProgress(`${v.note} (chỉ lần đầu)… ${mb(loaded)}/${mb(v.bytes)} MB`),
    );
    reportProgress("Đang khởi động mô hình…");
    const create = (provider: "webgpu" | "wasm") => ort.InferenceSession.create(model, { executionProviders: [provider] });

    let session: ort.InferenceSession | undefined;
    if (gpu) {
      try {
        session = await create("webgpu");
        await selfTest(session, v);
      } catch (e) {
        console.warn("WebGPU lỗi, chuyển sang CPU:", e);
        gpu = false;
        await session?.release().catch(() => {});
        session = undefined;
      }
    }
    // Quét camera cần nhanh: GPU yếu nhiều khi thua CPU, nên đo cả hai rồi giữ cái nhanh hơn
    if (!session) session = await create("wasm");
    else if (v === LIVE) {
      const cpu = await create("wasm");
      const [g, c] = [await speed(session, v), await speed(cpu, v)];
      console.info(`Mỗi khung: GPU ${g.toFixed(0)} ms, CPU ${c.toFixed(0)} ms`);
      const slower = c < g ? session : cpu;
      session = c < g ? cpu : session;
      await slower.release().catch(() => {});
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
