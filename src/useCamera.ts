import { useCallback, useEffect, useRef, useState } from "react";

type Facing = "environment" | "user"; // camera sau | camera trước

const open = (facing: Facing) => {
  if (!navigator.mediaDevices) throw new Error("trình duyệt chỉ cho dùng camera qua HTTPS hoặc localhost");
  return navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
};
const stopTracks = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());

export function useCamera() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [canFlip, setCanFlip] = useState(false);
  const facing = useRef<Facing>("environment");
  const current = useRef<MediaStream | null>(null);

  const use = useCallback((s: MediaStream | null) => {
    current.current = s;
    setStream(s);
  }, []);

  const start = useCallback(async () => {
    use(await open(facing.current));
    const devices = await navigator.mediaDevices.enumerateDevices();
    setCanFlip(devices.filter((d) => d.kind === "videoinput").length > 1);
  }, [use]);

  const stop = useCallback(() => {
    stopTracks(current.current);
    use(null);
  }, [use]);

  /** Đổi camera trước/sau. Không mở được camera kia thì quay lại camera cũ rồi báo lỗi. */
  const flip = useCallback(async (): Promise<Facing> => {
    const prev = facing.current;
    facing.current = prev === "environment" ? "user" : "environment";
    stopTracks(current.current); // nhiều điện thoại không cho mở 2 camera cùng lúc
    try {
      use(await open(facing.current));
      return facing.current;
    } catch (e) {
      facing.current = prev;
      use(await open(prev).catch(() => null));
      throw e;
    }
  }, [use]);

  useEffect(() => () => stopTracks(current.current), []);

  return { stream, canFlip, start, stop, flip };
}
