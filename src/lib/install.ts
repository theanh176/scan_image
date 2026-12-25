/** Sự kiện riêng của Chrome/Edge, chưa có trong kiểu DOM chuẩn. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** `prompt`: bấm là cài. `ios`: Safari không cho cài bằng nút, chỉ hướng dẫn được. */
export type InstallMode = "prompt" | "ios" | null;

const KEY = "install-hidden-at";
const HIDE_MS = 30 * 24 * 3600 * 1000; // người dùng đã đóng thì 30 ngày sau mới nhắc lại

/** iPhone/iPad mở bằng trình duyệt thật. Trình duyệt trong Zalo, Facebook... không thêm được vào màn hình chính. */
export function isIosBrowser(ua: string, touchPoints: number): boolean {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1); // iPad tự nhận là máy Mac
  return ios && /Safari\//.test(ua) && !/Zalo|FBAN|FBAV|Instagram|Line\//i.test(ua);
}

export function isHidden(savedAt: string | null, now: number): boolean {
  return !!savedAt && now - Number(savedAt) < HIDE_MS;
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // trình duyệt chặn lưu trữ
  }
}

let event: InstallPromptEvent | null = null;
let hidden = isHidden(read(), Date.now());
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

// Đăng ký ngay khi nạp trang vì sự kiện có thể tới trước khi React vẽ xong
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    event = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    event = null;
    notify();
  });
}

export function subscribe(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}

export function installMode(): InstallMode {
  if (hidden || matchMedia("(display-mode: standalone)").matches) return null;
  if (event) return "prompt";
  return isIosBrowser(navigator.userAgent, navigator.maxTouchPoints) ? "ios" : null;
}

export function hideInstall() {
  hidden = true;
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    // không lưu được thì chỉ ẩn trong lần mở này
  }
  notify();
}

export async function install() {
  const e = event;
  if (!e) return;
  event = null; // mỗi sự kiện chỉ dùng được một lần
  await e.prompt();
  if ((await e.userChoice).outcome === "dismissed") hideInstall();
  notify();
}
