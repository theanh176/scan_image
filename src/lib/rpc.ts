/** Gọi hàm trong Web Worker như gọi hàm bất đồng bộ thông thường. */
export type WorkerReply =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string }
  | { progress: string };

export class WorkerClient {
  private worker: Worker | null = null;
  private nextId = 0;
  private pending = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  private create: () => Worker;
  private stopping = false;
  onProgress: (text: string) => void = () => {};

  constructor(create: () => Worker) {
    this.create = create;
  }

  call<T>(type: string, payload: object = {}, transfer: Transferable[] = []): Promise<T> {
    const worker = (this.worker ??= this.start());
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ id, type, ...payload }, transfer);
    });
  }

  /** Đóng worker để trả bộ nhớ, sau khi các lời gọi đang chờ xong. Lần gọi sau sẽ tạo worker mới. */
  stop(): void {
    if (this.pending.size) {
      this.stopping = true;
      return;
    }
    this.stopping = false;
    this.worker?.terminate();
    this.worker = null;
  }

  private start(): Worker {
    this.stopping = false;
    const worker = this.create();
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if ("progress" in data) return this.onProgress(data.progress);
      const p = this.pending.get(data.id);
      this.pending.delete(data.id);
      if (data.ok) p?.resolve(data.result as never);
      else p?.reject(new Error(data.error));
      if (this.stopping) this.stop();
    };
    worker.onerror = (e) => {
      // Worker hỏng hẳn: báo lỗi mọi lời gọi đang chờ, lần gọi sau tạo worker mới
      for (const p of this.pending.values()) p.reject(new Error(e.message || "Worker bị lỗi"));
      this.pending.clear();
      worker.terminate();
      this.worker = null;
    };
    return worker;
  }
}

/** Phía worker: xử lý lần lượt từng yêu cầu, vì một mô hình không chạy được hai lượt cùng lúc. */
export function serve(handlers: Record<string, (msg: never) => Promise<unknown>>): void {
  let queue: Promise<unknown> = Promise.resolve();
  self.onmessage = ({ data }: MessageEvent<{ id: number; type: string }>) => {
    queue = queue.then(async () => {
      let reply: WorkerReply;
      try {
        reply = { id: data.id, ok: true, result: await handlers[data.type](data as never) };
      } catch (e) {
        console.error(e);
        reply = { id: data.id, ok: false, error: e instanceof Error ? e.message : String(e) };
      }
      self.postMessage(reply);
    });
  };
}

export const reportProgress = (progress: string) => self.postMessage({ progress } satisfies WorkerReply);
