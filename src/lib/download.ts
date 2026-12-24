const CACHE = "models-v1";
const STALL_MS = 5000; // quá lâu không nhận thêm dữ liệu thì bỏ kết nối, nối lại từ chỗ dở
const MAX_FAILS = 6; // số lần hỏng liên tiếp mà không nhận thêm được byte nào

/**
 * Tải file lớn, chịu được mạng chập chờn, rồi lưu trên máy cho lần sau.
 * Bản lưu nhận theo tên file, nên khi thay mô hình phải đổi tên file.
 */
export async function downloadModel(url: string, onProgress: (loaded: number, total: number) => void): Promise<Uint8Array> {
  const cache = await caches.open(CACHE).catch(() => null); // chế độ ẩn danh có thể không cho lưu
  const hit = await cache?.match(url).catch(() => undefined);
  if (hit) return new Uint8Array(await hit.arrayBuffer());

  const data = await downloadWithResume(url, onProgress);
  await cache?.put(url, new Response(data as Uint8Array<ArrayBuffer>)).catch(() => {}); // hết dung lượng thì thôi
  return data;
}

export async function downloadWithResume(
  url: string,
  onProgress: (loaded: number, total: number) => void,
  stallMs = STALL_MS,
): Promise<Uint8Array> {
  let chunks: Uint8Array[] = [];
  let loaded = 0;
  let total = 0;
  for (let fails = 0; ; ) {
    const before = loaded;
    const abort = new AbortController();
    let timer = setTimeout(() => abort.abort(), stallMs * 2);
    try {
      const res = await fetch(url, { signal: abort.signal, headers: loaded ? { Range: `bytes=${loaded}-` } : {} });
      if (!res.ok || !res.body) throw new HttpError(res.status);
      if (res.status !== 206) {
        chunks = []; // máy chủ gửi lại từ đầu
        loaded = 0;
        total = res.headers.has("content-encoding") ? 0 : Number(res.headers.get("content-length")) || 0;
      }
      const reader = res.body.getReader();
      for (;;) {
        clearTimeout(timer);
        timer = setTimeout(() => abort.abort(), stallMs);
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        onProgress(loaded, total);
      }
      if (total && loaded < total) throw new Error("kết nối bị ngắt");
      break;
    } catch (e) {
      if (e instanceof HttpError && e.status < 500) throw e;
      fails = loaded > before ? 1 : fails + 1;
      if (fails >= MAX_FAILS) throw new Error("mạng yếu, không tải được mô hình. Hãy tải lại trang");
      await new Promise((r) => setTimeout(r, 300 * fails));
    } finally {
      clearTimeout(timer);
    }
  }
  const out = new Uint8Array(loaded);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

class HttpError extends Error {
  status: number;
  constructor(status: number) {
    super(`không tải được mô hình (HTTP ${status})`);
    this.status = status;
  }
}
