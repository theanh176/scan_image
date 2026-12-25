/** Bộ chạy ONNX Runtime đã nén gzip, do vite.ort-wasm.ts tạo ra. */
declare module "virtual:ort-wasm/*" {
  export const url: string;
  export const bytes: number;
}
