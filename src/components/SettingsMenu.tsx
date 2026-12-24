import { useEffect, useRef, useState } from "react";
import { MODELS } from "../lib/models";
import type { ModelKey } from "../types";
import { Slider } from "./Slider";

interface Props {
  model: ModelKey;
  busy: boolean;
  threshold: number;
  onModel(m: ModelKey): void;
  onThreshold(v: number): void;
  onEditLabels(): void;
}

export function SettingsMenu({ model, busy, threshold, onModel, onThreshold, onEditLabels }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation(); // Esc đầu tiên chỉ đóng menu, không đóng camera
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div className="menu" ref={ref}>
      <button aria-label="Cài đặt" title="Cài đặt" aria-expanded={open} onClick={() => setOpen(!open)}>
        ⚙<span className="long idle-only"> Cài đặt</span>
      </button>
      {open && (
        <div className="panel">
          <label className="field">
            <span>Mô hình quét</span>
            <select value={model} disabled={busy} onChange={(e) => onModel(e.target.value as ModelKey)}>
              {Object.entries(MODELS).map(([k, m]) => (
                <option key={k} value={k}>{m.label}</option>
              ))}
            </select>
          </label>
          <Slider label="Độ tin cậy tối thiểu" min={20} max={90} value={threshold} onChange={onThreshold} />
          <button onClick={() => { setOpen(false); onEditLabels(); }}>Danh sách đồ vật AI sẽ tìm…</button>
        </div>
      )}
    </div>
  );
}
