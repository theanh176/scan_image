import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { drawDetections } from "../lib/draw";
import type { Detection } from "../types";

export interface StageImage {
  url: string;
  width: number;
  height: number;
}

interface Props {
  stream: MediaStream | null;
  image: StageImage | null; // có ảnh thì ảnh che camera
  detections: Detection[];
  videoRef: RefObject<HTMLVideoElement | null>;
  children: ReactNode; // lời nhắc khi chưa có gì để xem
}

export function Stage({ stream, image, detections, videoRef, children }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [videoSize, setVideoSize] = useState({ width: 0, height: 0 });
  const [box, setBox] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setBox({ width: e.contentRect.width, height: e.contentRect.height }));
    ro.observe(stageRef.current!);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const v = videoRef.current!;
    v.srcObject = stream;
    if (stream) v.play().catch(() => {}); // bị ngắt khi đổi camera liên tục, không phải lỗi
    else setVideoSize({ width: 0, height: 0 });
  }, [stream, videoRef]);

  const { width: w, height: h } = image ?? (stream ? videoSize : { width: 0, height: 0 });
  // Camera lấp kín màn hình nếu chỉ phải cắt dưới 25%; cắt nhiều hơn thì giữ nguyên hình để không giấu mất đồ vật.
  const ratio = w && box.width ? w / h / (box.width / box.height) : 0;
  const fill = !image && Math.min(ratio, 1 / ratio) > 0.75;

  useEffect(() => {
    const sx = box.width / w;
    const sy = box.height / h;
    const scale = fill ? Math.max(sx, sy) : Math.min(sx, sy);
    if (canvasRef.current && scale > 0 && Number.isFinite(scale)) drawDetections(canvasRef.current, detections, w, h, scale);
  }, [detections, w, h, box, fill]);

  const onSize = () => {
    const v = videoRef.current!;
    setVideoSize({ width: v.videoWidth, height: v.videoHeight });
  };

  return (
    <div ref={stageRef} className={fill ? "stage fill" : "stage"} style={{ "--ar": w ? `${w} / ${h}` : undefined } as React.CSSProperties}>
      <video ref={videoRef} playsInline muted hidden={!stream || !!image} onLoadedMetadata={onSize} onResize={onSize} />
      {image && <img src={image.url} alt="Ảnh đang phân tích" />}
      <canvas ref={canvasRef} hidden={!w} />
      {!stream && !image && <div className="placeholder">{children}</div>}
    </div>
  );
}
