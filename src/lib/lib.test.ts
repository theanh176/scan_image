import { isHidden, isIosBrowser } from "./install";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Detection } from "../types";
import { toCsv } from "./csv";
import { downloadWithResume } from "./download";
import { countByName, iou, nms } from "./detections";
import { parseLabels } from "./labels";
import { addFrame, emptyReport, reportRows } from "./report";
import { isExpected } from "./selftest";

const det = (key: string, score = 0.9, bbox: Detection["bbox"] = [0, 0, 10, 10]): Detection => ({ key, name: key, score, bbox });

describe("detections", () => {
  it("tính độ chồng lấn", () => {
    expect(iou(det("a"), det("a"))).toBe(1);
    expect(iou(det("a"), det("a", 1, [20, 20, 5, 5]))).toBe(0);
    expect(iou(det("a"), det("a", 1, [5, 0, 10, 10]))).toBeCloseTo(1 / 3);
  });
  it("NMS giữ khung điểm cao và phân biệt cùng loại, khác loại", () => {
    const half: Detection["bbox"] = [0, 0, 10, 6]; // chồng 60%
    expect(nms([det("cốc", 0.5, half), det("cốc", 0.9)], 0.4, 0.8)).toEqual([det("cốc", 0.9)]);
    expect(nms([det("ly", 0.5, half), det("cốc", 0.9)], 0.4, 0.8)).toHaveLength(2);
  });
  it("đếm theo tên, nhiều nhất đứng trước", () => {
    expect(countByName([det("a"), det("b"), det("b")]).map((c) => [c.name, c.count])).toEqual([["b", 2], ["a", 1]]);
  });
});

describe("report", () => {
  it("lấy số nhiều nhất trong một khung, không cộng dồn", () => {
    let r = emptyReport;
    for (const n of [1, 3, 2]) r = addFrame(r, Array.from({ length: n }, () => det("cốc")));
    expect(reportRows(r)[0]).toMatchObject({ count: 3, frames: 3, confidence: 90 });
  });
  it("bỏ đồ vật xuất hiện dưới 3 khung khi quét", () => {
    const r = addFrame(addFrame(emptyReport, [det("cốc")]), [det("cốc")]);
    expect(reportRows(r)).toEqual([]);
    expect(reportRows(r, 1)).toHaveLength(1);
    expect(emptyReport.frames).toBe(0);
  });
});

describe("csv và nhãn", () => {
  it("bọc dấu phẩy, dấu nháy và chặn công thức", () => {
    const row = { count: 1, confidence: 90, frames: 1 };
    const csv = toCsv([{ ...row, name: 'a,"b"', key: "x" }, { ...row, name: "=1+1", key: "y" }]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('1,"a,""b""",x,1,90,1');
    expect(csv).toContain("2,'=1+1,y");
  });
  it("đọc danh sách nhãn, bỏ dòng trống và trùng", () => {
    expect(parseLabels("pen = Bút\n\ncup\npen = Bút bi")).toEqual([{ en: "pen", vi: "Bút bi" }, { en: "cup", vi: "cup" }]);
  });
});

describe("tự kiểm tra GPU", () => {
  const e = { score: 0.736, labels: ["hot air balloon"], box: [0.5, 0.35, 0.6, 0.3] };
  const box = [224, 157, 269, 134];
  it("chấp nhận kết quả đúng, từ chối kết quả đồng loạt 50%", () => {
    expect(isExpected(e, 448, [0.73, 0.4, 0.003], "hot air balloon", box)).toBe(true);
    expect(isExpected(e, 448, [0.5, 0.5, 0.5], "monastery", [20, 20, 30, 30])).toBe(false);
    expect(isExpected(e, 448, [NaN, NaN, NaN], "hot air balloon", box)).toBe(false);
  });
});

describe("tải mô hình", () => {
  afterEach(() => vi.unstubAllGlobals());
  const file = Uint8Array.from({ length: 100 }, (_, i) => i);

  it("kết nối đứng hoặc đứt giữa chừng thì tải tiếp từ chỗ dở", async () => {
    const ranges: (string | undefined)[] = [];
    vi.stubGlobal("fetch", async (_: string, init: { signal: AbortSignal; headers: { Range?: string } }) => {
      const from = Number(init.headers.Range?.match(/\d+/)?.[0] ?? 0);
      const attempt = ranges.push(init.headers.Range);
      const body = new ReadableStream({
        start(c) {
          c.enqueue(file.slice(from, attempt < 3 ? from + 30 : 100));
          if (attempt === 1) init.signal.addEventListener("abort", () => c.error(new Error("abort"))); // đứng im
          else c.close(); // lần 2: đứt sớm, lần 3: đủ
        },
      });
      return new Response(body, { status: from ? 206 : 200 });
    });
    const out = await downloadWithResume("/m.onnx", 100, () => {}, 30);
    expect(out).toEqual(file);
    expect(ranges).toEqual([undefined, "bytes=30-", "bytes=60-"]);
  });

  it("file không tồn tại thì báo lỗi ngay", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
    await expect(downloadWithResume("/m.onnx", 100, () => {})).rejects.toThrow("404");
  });
});

it("dung lượng mô hình khai báo khớp với file thật", async () => {
  const sources = import.meta.glob("../workers/detector.worker.ts", { query: "?raw", import: "default", eager: true });
  const source = Object.values(sources)[0] as string;
  const declared = [...source.matchAll(/file: "([^"]+)",\s*bytes: ([\d_]+)/g)];
  expect(declared).toHaveLength(2);
  const { statSync } = await vi.importActual<{ statSync(p: string): { size: number } }>("node:fs");
  for (const [, file, bytes] of declared) expect(statSync(`public/models/${file}`).size).toBe(Number(bytes.replaceAll("_", "")));
});

it("gợi ý cài app: chỉ hướng dẫn trên iPhone/iPad mở bằng trình duyệt thật", () => {
  const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
  expect(isIosBrowser(safari, 5)).toBe(true);
  expect(isIosBrowser(safari + " Zalo iOS/500", 5)).toBe(false);
  expect(isIosBrowser(mac, 5)).toBe(true); // iPad
  expect(isIosBrowser(mac, 0)).toBe(false);
  const day = 24 * 3600 * 1000;
  expect(isHidden(null, day)).toBe(false);
  expect(isHidden("0", 29 * day)).toBe(true);
  expect(isHidden("0", 31 * day)).toBe(false);
});
