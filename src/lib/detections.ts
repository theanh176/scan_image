import type { Detection } from "../types";

type Box = Pick<Detection, "bbox">;

export function iou(a: Box, b: Box): number {
  const [ax, ay, aw, ah] = a.bbox;
  const [bx, by, bw, bh] = b.bbox;
  const w = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
  const h = Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
  const inter = w * h;
  const union = aw * ah + bw * bh - inter;
  return union > 0 ? inter / union : 0;
}

/** Bỏ khung trùng, giữ khung điểm cao hơn. Ngưỡng chồng lấn tách riêng cho cùng loại và khác loại. */
export function nms(dets: Detection[], sameClass: number, otherClass: number): Detection[] {
  const keep: Detection[] = [];
  for (const d of [...dets].sort((a, b) => b.score - a.score)) {
    if (keep.every((k) => iou(k, d) < (k.key === d.key ? sameClass : otherClass))) keep.push(d);
  }
  return keep;
}

export interface NameCount {
  key: string;
  name: string;
  count: number;
}

export function countByName(dets: Detection[]): NameCount[] {
  const m = new Map<string, NameCount>();
  for (const d of dets) {
    const c = m.get(d.name);
    if (c) c.count++;
    else m.set(d.name, { key: d.key, name: d.name, count: 1 });
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}
