import type { AiLabel, Detection, ModelKey } from "../types";
import { WorkerClient } from "./rpc";

export const MODELS: Record<ModelKey, { label: string; name: string; threshold: number }> = {
  yoloe: { label: "Nhận mọi thứ (YOLOE)", name: "YOLOE", threshold: 40 },
  coco: { label: "80 loại, nhanh hơn (COCO-SSD)", name: "COCO-SSD", threshold: 50 },
};

const detector = new WorkerClient(
  () => new Worker(new URL("../workers/detector.worker.ts", import.meta.url), { type: "module" }),
);
const ai = new WorkerClient(() => new Worker(new URL("../workers/ai.worker.ts", import.meta.url), { type: "module" }));

export function onModelProgress(cb: (text: string) => void): void {
  detector.onProgress = ai.onProgress = cb;
}

export const loadModel = (model: ModelKey) => detector.call<void>("load", { model });

/** `still`: ảnh tĩnh dùng mô hình lớn, chính xác hơn; camera dùng mô hình nhỏ, nhanh hơn. */
export const detect = (model: ModelKey, image: ImageBitmap, still: boolean) =>
  detector.call<Detection[]>("detect", { model, image, still }, [image]);

export const analyzeWithAi = (image: ImageBitmap, labels: AiLabel[], threshold: number) =>
  ai.call<Detection[]>("analyze", { image, labels, threshold }, [image]);
