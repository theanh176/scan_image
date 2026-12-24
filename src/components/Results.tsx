import { useState } from "react";
import { downloadCsv } from "../lib/csv";
import type { NameCount } from "../lib/detections";
import type { ReportRow } from "../lib/report";

interface Props {
  rows: ReportRow[];
  live: NameCount[];
  summary: string; // "Từ 1 ảnh" hoặc "12 khung đã quét"; rỗng = chưa quét
  onClear(): void;
}

export function Results({ rows, live, summary, onClear }: Props) {
  const [tab, setTab] = useState<"report" | "live">("report");
  const total = rows.reduce((s, r) => s + r.count, 0);

  return (
    <div className="card">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "report"} onClick={() => setTab("report")}>Báo cáo</button>
        <button role="tab" aria-selected={tab === "live"} onClick={() => setTab("live")}>Trong khung</button>
      </div>

      <div role="tabpanel">
        {tab === "report" ? (
          rows.length ? (
            <>
              <table>
                <thead><tr><th>#</th><th>Đồ vật</th><th className="num">SL</th><th className="num">Tin cậy</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.name}><td>{i + 1}</td><td>{r.name}</td><td className="num">{r.count}</td><td className="num">{r.confidence}%</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="total">Tổng: <b>{rows.length}</b> loại, <b>{total}</b> đồ vật</div>
            </>
          ) : (
            <div className="empty">{summary ? "Chưa ghi nhận đồ vật nào" : "Chưa quét"}</div>
          )
        ) : live.length ? (
          <table>
            <thead><tr><th>Đồ vật</th><th className="num">SL</th></tr></thead>
            <tbody>{live.map((c) => <tr key={c.name}><td>{c.name}</td><td className="num">{c.count}</td></tr>)}</tbody>
          </table>
        ) : (
          <div className="empty">Không có đồ vật nào trong khung</div>
        )}
      </div>

      <div className="bar">
        <small>{summary}</small>
        <button className="small" disabled={!summary} onClick={onClear}>Xóa</button>
        <button className="small" disabled={!rows.length} onClick={() => downloadCsv(rows)}>Xuất CSV</button>
      </div>
      <details className="hint">
        <summary>Cách đếm</summary>
        Số lượng là số nhiều nhất cùng xuất hiện trong một khung hình. Khi quét camera, đồ vật phải có mặt ở ít nhất 3 khung hình mới được ghi nhận, để lọc nhận diện nhầm.
      </details>
    </div>
  );
}
