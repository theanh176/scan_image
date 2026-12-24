import type { Detection } from "../types";

const COLOR = "#4f8cff";

/** Vẽ khung lên canvas. `scale` = điểm ảnh hiển thị / điểm ảnh gốc, để chữ luôn đọc được ở mọi cỡ màn hình. */
export function drawDetections(canvas: HTMLCanvasElement, dets: Detection[], w: number, h: number, scale: number): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.width = w; // đặt lại kích thước cũng xóa canvas
  canvas.height = h;
  const font = 13 / scale;
  const pad = 5 / scale;
  ctx.lineWidth = 2 / scale;
  ctx.font = `600 ${font}px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  for (const d of dets) {
    const [x, y, bw, bh] = d.bbox;
    ctx.strokeStyle = COLOR;
    ctx.strokeRect(x, y, bw, bh);
    const text = `${d.name} ${Math.round(d.score * 100)}%`;
    const boxH = font + pad;
    const top = Math.max(0, y - boxH);
    ctx.fillStyle = COLOR;
    ctx.fillRect(x, top, ctx.measureText(text).width + pad * 2, boxH);
    ctx.fillStyle = "#fff";
    ctx.fillText(text, x + pad, top + boxH / 2);
  }
}
