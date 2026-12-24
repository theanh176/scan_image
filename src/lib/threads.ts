/**
 * Số luồng CPU dùng được. ONNX Runtime mở luồng phụ bằng worker lồng nhau, trình duyệt nào chặn việc đó
 * thì nó treo mãi chứ không báo lỗi, nên phải thử trước.
 */
export async function cpuThreads(): Promise<number> {
  if (!self.crossOriginIsolated) return 1;
  const ok = await new Promise<boolean>((resolve) => {
    let worker: Worker | undefined;
    const done = (v: boolean) => {
      clearTimeout(timer);
      worker?.terminate();
      resolve(v);
    };
    const timer = setTimeout(done, 3000, false);
    try {
      worker = new Worker(new URL("../workers/probe.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = () => done(true);
      worker.onerror = () => done(false);
    } catch {
      done(false);
    }
  });
  return ok ? Math.max(1, Math.min(4, Math.ceil((navigator.hardwareConcurrency || 1) / 2))) : 1;
}
