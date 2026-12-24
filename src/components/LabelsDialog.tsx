import { useEffect, useRef } from "react";
import { Slider } from "./Slider";

interface Props {
  open: boolean;
  text: string;
  threshold: number;
  onText(v: string): void;
  onThreshold(v: number): void;
  onClose(): void;
}

export function LabelsDialog({ open, text, threshold, onText, onThreshold, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} aria-labelledby="dlgTitle" onClose={onClose}>
      <h2 id="dlgTitle">Danh sách đồ vật AI sẽ tìm</h2>
      <p className="hint">
        Mỗi dòng: <code>tên tiếng Anh = tên tiếng Việt</code>. AI chỉ hiểu tên tiếng Anh, bạn thêm bớt tùy ý. Lần đầu dùng phải tải khoảng 155 MB.
      </p>
      <textarea rows={12} aria-label="Danh sách đồ vật" value={text} onChange={(e) => onText(e.target.value)} />
      <Slider label="Ngưỡng AI" min={5} max={50} value={threshold} onChange={onThreshold} />
      <div className="bar">
        <small />
        <button className="primary" onClick={onClose}>Xong</button>
      </div>
    </dialog>
  );
}
