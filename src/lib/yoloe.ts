import type * as Ort from "onnxruntime-web";
import type { Detection } from "../types";
import { nms } from "./detections";
import { downloadCached } from "./download";
import { reportProgress } from "./rpc";
import { type Expected, isExpected, testPattern } from "./selftest";
import { cpuThreads } from "./threads";

export const MIN_SCORE = 0.2; // lọc thô; ngưỡng người dùng chọn được áp ở giao diện

export interface Model {
  detect(image: ImageBitmap, still: boolean): Promise<Detection[]>;
}
export interface Yoloe extends Model {
  msPerFrame: number;
}

interface Variant {
  file: string;
  bytes: number; // dung lượng file, phải khớp chính xác
  size: number;
  note: string;
  expected: Expected;
}
// Chọn vị trí có đồ vật, bỏ nhãn không phải đồ vật và xếp hạng nằm sẵn trong file .onnx, xem tools/export_yoloe.py.
const LIVE: Variant = {
  file: "yoloe-26n-448-fp16.onnx",
  bytes: 6_678_139,
  size: 448,
  note: "Đang tải mô hình quét",
  expected: { score: 0.736, labels: ["hot air balloon"], box: [0.5, 0.346, 0.592, 0.29] },
};
const STILL: Variant = {
  file: "yoloe-11s-640-fp16.onnx",
  bytes: 21_569_175,
  size: 640,
  note: "Đang tải mô hình phân tích ảnh",
  expected: { score: 0.464, labels: ["sundial", "umbrella"], box: [0.501, 0.5, 0.596, 0.595] },
};

const NOT_OBJECT = "-"; // tên cảnh hoặc khái niệm, đánh dấu trong tools/labels_vi.txt

const gunzip = (data: Uint8Array) =>
  new Response(new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();

/** `ort` truyền từ ngoài vào vì bản chạy CPU và bản chạy GPU là hai gói riêng, bản CPU nhẹ hơn nhiều. */
export async function loadYoloe(ort: typeof Ort, device: "wasm" | "webgpu", runtime: { url: string; bytes: number }): Promise<Yoloe> {
  const base = import.meta.env.BASE_URL + "models/";
  const getLabels = async (): Promise<{ en: string[]; vi: string[] }> => {
    const res = await fetch(base + "yoloe-labels.json");
    if (!res.ok) throw new Error("Thiếu file models/yoloe-labels.json");
    return res.json();
  };

  /** Tải các file cùng lúc, báo tiến độ gộp. */
  const download = (note: string, files: { url: string; bytes: number }[]) => {
    reportProgress(`${note}…`);
    const done = files.map(() => 0);
    const mb = (n: number) => Math.round(n / 1e6);
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    return Promise.all(files.map((f, i) => downloadCached(f.url, f.bytes, (loaded) => {
      done[i] = loaded;
      reportProgress(`${note} (chỉ lần đầu)… ${mb(done.reduce((a, b) => a + b, 0))}/${mb(total)} MB`);
    })));
  };

  // Mọi thứ cần cho lần mở đầu đều tải cùng lúc
  const [labels, threads, [liveModel, ortGzip]] = await Promise.all([
    getLabels(),
    cpuThreads(),
    download(LIVE.note, [{ url: base + LIVE.file, bytes: LIVE.bytes }, runtime]),
  ]);
  ort.env.wasm.wasmBinary = await gunzip(ortGzip);
  ort.env.wasm.numThreads = threads;
  const canvas = new OffscreenCanvas(LIVE.size, LIVE.size);
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  const sessions = new Map<Variant, Ort.InferenceSession>();

  async function run(session: Ort.InferenceSession, size: number, image: ImageBitmap | OffscreenCanvas) {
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

  async function selfTest(session: Ort.InferenceSession, v: Variant) {
    const n = v.size;
    const out = await session.run({ images: new ort.Tensor("float32", testPattern(n), [1, 3, n, n]) });
    const scores = out.scores.data as Float32Array;
    const boxes = out.boxes.data as Float32Array;
    const label = labels.en[(out.classes.data as Int32Array)[0]];
    const box = [0, 1, 2, 3].map((i) => boxes[i * scores.length]);
    if (!isExpected(v.expected, n, scores, label, box)) throw new Error(`GPU tính sai (${label} ${scores[0].toFixed(3)})`);
  }

  /** Thời gian chạy một lượt (ms), bỏ lượt đầu vì còn khởi động. */
  async function speed(session: Ort.InferenceSession, v: Variant) {
    const blank = new OffscreenCanvas(v.size, v.size);
    blank.getContext("2d");
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      await run(session, v.size, blank);
      if (i > 0) best = Math.min(best, performance.now() - t0);
    }
    return best;
  }

  async function getSession(v: Variant, downloaded?: Uint8Array) {
    const ready = sessions.get(v);
    if (ready) return ready;
    const model = downloaded ?? (await download(v.note, [{ url: base + v.file, bytes: v.bytes }]))[0];
    reportProgress("Đang khởi động mô hình…");
    const session = await ort.InferenceSession.create(model, { executionProviders: [device] });
    if (device === "webgpu") await selfTest(session, v);
    sessions.set(v, session);
    return session;
  }

  const live = await getSession(LIVE, liveModel);
  return {
    msPerFrame: await speed(live, LIVE),
    async detect(image, still) {
      const v = still ? STILL : LIVE;
      return run(await getSession(v), v.size, image);
    },
  };
}

/** Các file mô hình đang dùng, để dọn bản lưu cũ. */
export const MODEL_URLS = [LIVE, STILL].map((v) => import.meta.env.BASE_URL + "models/" + v.file);
