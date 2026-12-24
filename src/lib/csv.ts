import type { ReportRow } from "./report";

const HEADER = ["STT", "Đồ vật", "Tên gốc", "Số lượng", "Độ tin cậy TB (%)", "Số khung thấy"];

function cell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // tránh Excel hiểu thành công thức
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function toCsv(rows: ReportRow[]): string {
  const lines = rows.map((r, i) => [i + 1, r.name, r.key, r.count, r.confidence, r.frames]);
  return "\uFEFF" + [HEADER, ...lines].map((l) => l.map(cell).join(",")).join("\r\n"); // BOM để Excel đọc đúng tiếng Việt
}

export function downloadCsv(rows: ReportRow[]): void {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `bao-cao-do-vat-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
