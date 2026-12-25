import type { AiLabel, Detection, ModelKey } from "../types";
import { WorkerClient } from "./rpc";

export const MODELS: Record<ModelKey, { label: string; name: string; threshold: number }> = {
  yoloe: { label: "Nhận mọi thứ (YOLOE)", name: "YOLOE", threshold: 40 },
  coco: { label: "80 loại, nhanh hơn (COCO-SSD)", name: "COCO-SSD", threshold: 50 },
};

// CPU khởi động nhanh nên dùng trước. GPU mất vài giây để khởi động nên thử ngầm ở worker khác, nhanh hơn mới chuyển sang.
const cpu = new WorkerClient(
  () => new Worker(new URL("../workers/detector.worker.ts", import.meta.url), { type: "module" }),
);
const gpu = new WorkerClient(() => new Worker(new URL("../workers/gpu.worker.ts", import.meta.url), { type: "module" }));
const ai = new WorkerClient(() => new Worker(new URL("../workers/ai.worker.ts", import.meta.url), { type: "module" }));

const FAST_ENOUGH_MS = 40; // CPU đã nhanh cỡ này thì khỏi thử GPU
const SLOW_MS = 150; // CPU chậm cỡ này thì thử GPU ngay, không chờ lúc rảnh
const IDLE_MS = 4000;
const FASTER_KEY = "faster-device-v1"; // kết quả thử lần trước ("cpu" hoặc "gpu"), đổi tên khi đổi mô hình
let lastDetect = 0;
let running = 0; // số lượt nhận diện đang chạy
let gpuState: "untried" | "trying" | "active" | "off" = "untried";

export function onModelProgress(cb: (text: string) => void): void {
  cpu.onProgress = ai.onProgress = cb;
}

function remember(device: "cpu" | "gpu") {
  try {
    localStorage.setItem(FASTER_KEY, device);
  } catch {
    // không lưu được thì lần sau thử lại
  }
}

function remembered(): string | null {
  try {
    return localStorage.getItem(FASTER_KEY);
  } catch {
    return null;
  }
}

function giveUpGpu() {
  gpuState = "off";
  gpu.stop();
}

function gpuWorthTrying(cpuMs: number): boolean {
  const { gpu: webgpu, connection } = navigator as { gpu?: unknown; connection?: { saveData?: boolean } };
  return gpuState === "untried" && !!webgpu && !connection?.saveData && cpuMs > FAST_ENOUGH_MS && remembered() !== "cpu";
}

async function tryGpu(cpuMs: number) {
  gpuState = "trying";
  // Khởi động GPU làm chậm việc đang quét, nên chờ lúc rảnh, trừ khi CPU quá chậm hoặc đã biết GPU nhanh hơn
  if (cpuMs < SLOW_MS && remembered() !== "gpu") {
    lastDetect = performance.now();
    while (running || performance.now() - lastDetect < IDLE_MS) await new Promise((r) => setTimeout(r, 1000));
  }
  try {
    const gpuMs = await gpu.call<number>("load");
    console.info(`Mỗi khung: CPU ${cpuMs.toFixed(0)} ms, GPU ${gpuMs.toFixed(0)} ms`);
    if (gpuMs > cpuMs * 0.8) {
      remember("cpu");
      return giveUpGpu();
    }
    remember("gpu");
    gpuState = "active";
  } catch (e) {
    console.warn("Không dùng GPU:", e);
    if (/tính sai|không có GPU/.test(String(e))) remember("cpu"); // còn lỗi mạng thì lần sau thử lại
    giveUpGpu();
  }
}

export async function loadModel(model: ModelKey): Promise<void> {
  const ms = await cpu.call<number | null>("load", { model });
  if (ms !== null && gpuWorthTrying(ms)) void tryGpu(ms);
}

/** `still`: ảnh tĩnh dùng mô hình lớn, chính xác hơn; camera dùng mô hình nhỏ, nhanh hơn. */
export async function detect(model: ModelKey, image: ImageBitmap, still: boolean): Promise<Detection[]> {
  running++;
  try {
    // Ảnh tĩnh luôn chạy CPU: riêng khởi động GPU cho mô hình lớn đã lâu hơn cả lượt phân tích
    if (still || model !== "yoloe" || gpuState !== "active") return await cpu.call("detect", { model, image, still }, [image]);
    try {
      return await gpu.call("detect", { image }, [image]);
    } catch (e) {
      console.warn("GPU hỏng giữa chừng, quay về CPU:", e);
      giveUpGpu();
      return []; // bỏ một khung, khung sau chạy CPU
    }
  } finally {
    running--;
    lastDetect = performance.now();
  }
}

export const analyzeWithAi = (image: ImageBitmap, labels: AiLabel[], threshold: number) =>
  ai.call<Detection[]>("analyze", { image, labels, threshold }, [image]);
