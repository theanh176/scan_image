import { env, pipeline, RawImage, type ZeroShotObjectDetectionPipeline } from "@huggingface/transformers";
import { nms } from "../lib/detections";
import { reportProgress, serve } from "../lib/rpc";
import { cpuThreads } from "../lib/threads";
import type { AiLabel, Detection } from "../types";

// OWL-ViT: tìm đồ vật theo tên bất kỳ. Ghim transformers 3.8.1 vì bản 4.x không mở được mô hình này,
// và chạy CPU (WASM) vì bản WebGPU của mô hình bị lỗi khi khởi tạo.
const MODEL = "Xenova/owlvit-base-patch32";

interface Progress {
  status: string;
  file: string;
  loaded: number;
  total: number;
}
// Kiểu gốc của pipeline() là một union quá lớn, TypeScript không xử lý nổi
const createPipeline = pipeline as unknown as (
  task: "zero-shot-object-detection",
  model: string,
  options: { device: "wasm"; dtype: "q8"; progress_callback(p: Progress): void },
) => Promise<ZeroShotObjectDetectionPipeline>;

let detector: ZeroShotObjectDetectionPipeline | null = null;

async function load() {
  if (detector) return detector;
  reportProgress("Đang tải mô hình AI (chỉ lần đầu)…");
  env.backends.onnx.wasm!.numThreads = await cpuThreads();
  const files = new Map<string, [number, number]>();
  detector = await createPipeline("zero-shot-object-detection", MODEL, {
    device: "wasm",
    dtype: "q8",
    progress_callback: (p) => {
      if (p.status !== "progress" || !p.total) return;
      files.set(p.file, [p.loaded, p.total]);
      let done = 0;
      let total = 0;
      for (const [l, t] of files.values()) {
        done += l;
        total += t;
      }
      reportProgress(`Đang tải mô hình AI (chỉ lần đầu)… ${Math.round(done / 1e6)}/${Math.round(total / 1e6)} MB`);
    },
  });
  return detector;
}

interface RawBox {
  label: string;
  score: number;
  box: { xmin: number; ymin: number; xmax: number; ymax: number };
}

serve({
  analyze: async ({ image, labels, threshold }: { image: ImageBitmap; labels: AiLabel[]; threshold: number }): Promise<Detection[]> => {
    const canvas = new OffscreenCanvas(image.width, image.height);
    const g = canvas.getContext("2d")!;
    g.drawImage(image, 0, 0);
    image.close();
    const { data, width, height } = g.getImageData(0, 0, canvas.width, canvas.height);
    const raw = new RawImage(data, width, height, 4).rgb();
    const run = await load();
    reportProgress("AI đang phân tích ảnh…");
    const out = (await run(raw, labels.map((l) => l.en), { threshold, percentage: false })) as unknown as RawBox[];
    const vi = new Map(labels.map((l) => [l.en, l.vi]));
    const dets = out.map(({ label, score, box }): Detection => ({
      key: label,
      name: vi.get(label) ?? label,
      score,
      bbox: [box.xmin, box.ymin, box.xmax - box.xmin, box.ymax - box.ymin],
    }));
    return nms(dets, 0.4, 0.8);
  },
});
