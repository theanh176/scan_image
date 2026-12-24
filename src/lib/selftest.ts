/**
 * Một số GPU điện thoại chạy WebGPU không báo lỗi nhưng trả kết quả sai (ví dụ hàng trăm khung cùng 50%).
 * Vì vậy trước khi dùng GPU, cho mô hình nhận một hình mẫu đã biết trước đáp án.
 */
export interface Expected {
  score: number;
  labels: string[];
  box: number[]; // [tâm x, tâm y, rộng, cao], tính theo tỉ lệ 0-1
}

/** Hình quả bóng cam có vân đen trên nền xanh nhạt, dạng tensor [3, n, n]. */
export function testPattern(n: number): Float32Array<ArrayBuffer> {
  const x = new Float32Array(3 * n * n);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const u = c / n;
      const v = r / n;
      const ring = (cx: number) => Math.abs(Math.hypot(u - cx, v - 0.5) - 0.22) < 0.01;
      const ball = Math.hypot(u - 0.5, v - 0.5) < 0.3;
      const seam = Math.abs(u - 0.5) < 0.01 || Math.abs(v - 0.5) < 0.01 || ring(0.15) || ring(0.85);
      const rgb = !ball ? [0.55 + 0.3 * v, 0.65 + 0.2 * v, 0.8] : seam ? [0.08, 0.08, 0.08] : [0.9, 0.45, 0.1];
      for (let k = 0; k < 3; k++) x[k * n * n + r * n + c] = rgb[k];
    }
  }
  return x;
}

export function isExpected(e: Expected, size: number, scores: ArrayLike<number>, label: string, box: number[]): boolean {
  return (
    Math.abs(scores[0] - e.score) < 0.05 &&
    scores[scores.length - 1] < 0.1 && // kết quả thật luôn có phần đuôi điểm rất thấp
    e.labels.includes(label) &&
    box.every((b, i) => Math.abs(b / size - e.box[i]) < 0.05)
  );
}
