import type { Detection } from "../types";
import { countByName } from "./detections";

/** Khi quét camera, đồ vật phải có mặt ở ít nhất chừng này khung hình mới được ghi nhận. */
export const MIN_FRAMES = 3;

interface Entry {
  key: string;
  maxCount: number;
  frames: number;
  scoreSum: number;
  scoreN: number;
}

export interface Report {
  frames: number;
  entries: Record<string, Entry>;
}

export interface ReportRow {
  key: string;
  name: string;
  count: number;
  confidence: number; // %
  frames: number;
}

export const emptyReport: Report = { frames: 0, entries: {} };

/** Cộng một khung hình vào báo cáo. Số lượng = số nhiều nhất từng thấy cùng lúc. */
export function addFrame(report: Report, dets: Detection[]): Report {
  const entries = { ...report.entries };
  for (const { key, name, count } of countByName(dets)) {
    const old = entries[name] ?? { key, maxCount: 0, frames: 0, scoreSum: 0, scoreN: 0 };
    const scores = dets.filter((d) => d.name === name).map((d) => d.score);
    entries[name] = {
      key: old.key,
      maxCount: Math.max(old.maxCount, count),
      frames: old.frames + 1,
      scoreSum: old.scoreSum + scores.reduce((a, b) => a + b, 0),
      scoreN: old.scoreN + scores.length,
    };
  }
  return { frames: report.frames + 1, entries };
}

export function reportRows(report: Report, minFrames = MIN_FRAMES): ReportRow[] {
  return Object.entries(report.entries)
    .filter(([, e]) => e.frames >= minFrames)
    .map(([name, e]) => ({
      key: e.key,
      name,
      count: e.maxCount,
      confidence: Math.round((e.scoreSum / e.scoreN) * 100),
      frames: e.frames,
    }))
    .sort((a, b) => b.count - a.count || b.frames - a.frames || b.confidence - a.confidence);
}
