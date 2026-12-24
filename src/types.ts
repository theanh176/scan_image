/** Một đồ vật được nhận ra. bbox = [x, y, rộng, cao] theo điểm ảnh của ảnh gốc. */
export interface Detection {
  key: string; // tên gốc tiếng Anh
  name: string; // tên hiển thị
  score: number;
  bbox: [number, number, number, number];
}

export type ModelKey = "yoloe" | "coco";

export interface AiLabel {
  en: string;
  vi: string;
}
