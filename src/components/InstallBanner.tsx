import { useSyncExternalStore } from "react";
import { hideInstall, install, installMode, subscribe } from "../lib/install";

export function InstallBanner() {
  const mode = useSyncExternalStore(subscribe, installMode);
  if (!mode) return null;
  return (
    <section className="install" aria-label="Cài ứng dụng">
      <img src="/icon.svg" alt="" width="40" height="40" />
      <p>
        <b>Cài app để mở nhanh từ màn hình chính</b>
        {mode === "ios" && <span>Bấm nút Chia sẻ của trình duyệt, rồi chọn "Thêm vào Màn hình chính".</span>}
      </p>
      {mode === "prompt" && <button className="primary" onClick={install}>Cài app</button>}
      <button className="close" onClick={hideInstall} aria-label="Đóng gợi ý cài app">✕</button>
    </section>
  );
}
