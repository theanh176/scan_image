import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { InstallBanner } from "./components/InstallBanner";
import { LabelsDialog } from "./components/LabelsDialog";
import { Results } from "./components/Results";
import { SettingsMenu } from "./components/SettingsMenu";
import { Stage, type StageImage } from "./components/Stage";
import { countByName } from "./lib/detections";
import { DEFAULT_AI_LABELS, parseLabels } from "./lib/labels";
import { analyzeWithAi, detect, loadModel, MODELS, onModelProgress } from "./lib/models";
import { addFrame, emptyReport, reportRows } from "./lib/report";
import type { Detection, ModelKey } from "./types";
import { useCamera } from "./useCamera";

/** Ảnh tĩnh đang xem: ảnh tải lên, hoặc khung hình camera chụp lại cho AI. */
interface Still extends StageImage {
  by: "model" | "ai"; // kết quả của AI đã lọc theo ngưỡng riêng
  detections: Detection[];
}

const AI_MAX_SIDE = 1024;
// Vercel tự điền tên repo lúc build. AGPL-3.0 yêu cầu người dùng web lấy được mã nguồn.
const { VITE_VERCEL_GIT_REPO_OWNER: owner, VITE_VERCEL_GIT_REPO_SLUG: slug } = import.meta.env;
const SOURCE_URL = owner && slug ? `https://github.com/${owner}/${slug}` : "";
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const nextFrame = () => new Promise(requestAnimationFrame);

export function App() {
  const camera = useCamera();
  const { stream } = camera;
  const videoRef = useRef<HTMLVideoElement>(null);

  const [status, setStatus] = useState("Đang tải mô hình nhận diện…");
  const [model, setModel] = useState<ModelKey>("yoloe");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false); // đang phân tích ảnh tĩnh
  const [threshold, setThreshold] = useState(MODELS.yoloe.threshold);
  const [aiText, setAiText] = useState(DEFAULT_AI_LABELS);
  const [aiThreshold, setAiThreshold] = useState(12);
  const [labelsOpen, setLabelsOpen] = useState(false);

  const [still, setStill] = useState<Still | null>(null);
  const [live, setLive] = useState<Detection[]>([]);
  const [scan, setScan] = useState(emptyReport);
  const [scanning, setScanning] = useState(false);
  const [fps, setFps] = useState(0);

  // Ảnh tĩnh che camera. Báo cáo suy ra từ nguồn đang xem nên không bao giờ trộn ảnh với kết quả quét.
  const visible = useMemo(() => {
    const all = still ? still.detections : stream ? live : [];
    return still?.by === "ai" ? all : all.filter((d) => d.score * 100 >= threshold);
  }, [still, stream, live, threshold]);
  const counts = useMemo(() => countByName(visible), [visible]);
  const rows = useMemo(() => (still ? reportRows(addFrame(emptyReport, visible), 1) : reportRows(scan)), [still, visible, scan]);
  const summary = still ? "Từ 1 ảnh" : scan.frames ? `${scan.frames} khung đã quét` : "";

  // Giá trị mới nhất cho vòng lặp camera, để kéo thanh trượt không phải khởi động lại vòng lặp
  const latest = useRef({ threshold, scanning });
  latest.current = { threshold, scanning };

  const imageUrl = still?.url;
  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);

  useEffect(() => {
    onModelProgress(setStatus);
    loadModel("yoloe").then(
      () => { setReady(true); setStatus("Mô hình YOLOE đã sẵn sàng ✓"); },
      (e) => setStatus("Lỗi tải mô hình: " + errorText(e)),
    );
  }, []);

  // Vòng lặp nhận diện trên camera
  const showingStill = !!still;
  useEffect(() => {
    if (!stream || showingStill || !ready) return;
    let alive = true;
    (async () => {
      while (alive) {
        await nextFrame();
        const video = videoRef.current;
        if (!alive || !video || video.readyState < 2 || !video.videoWidth) continue;
        const t0 = performance.now();
        const dets = await detect(model, await createImageBitmap(video), false);
        if (!alive) return;
        setLive(dets);
        setFps(1000 / (performance.now() - t0));
        const { threshold, scanning } = latest.current;
        if (scanning) setScan((s) => addFrame(s, dets.filter((d) => d.score * 100 >= threshold)));
      }
    })().catch((e) => {
      if (!alive) return;
      camera.stop();
      setScanning(false);
      setStatus("Lỗi nhận diện: " + errorText(e));
    });
    return () => { alive = false; };
  }, [stream, showingStill, ready, model, camera.stop]);

  const openCamera = async () => {
    try {
      await camera.start();
      setStill(null);
      setLive([]);
      setStatus("Camera đang bật");
    } catch (e) {
      setStatus("Không mở được camera: " + errorText(e));
    }
  };

  const closeCamera = useCallback(() => {
    camera.stop();
    setScanning(false);
    setStatus("Camera đã tắt");
  }, [camera.stop]);

  useEffect(() => {
    if (!stream) return;
    document.body.classList.add("cam");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && closeCamera();
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("cam");
      document.removeEventListener("keydown", onKey);
    };
  }, [stream, closeCamera]);

  const flipCamera = async () => {
    try {
      const facing = await camera.flip();
      setLive([]);
      setStatus(facing === "user" ? "Đang dùng camera trước" : "Đang dùng camera sau");
    } catch (e) {
      setStatus("Không đổi được camera: " + errorText(e));
    }
  };

  const analyzePhoto = async (blob: Blob, key: ModelKey) => {
    setBusy(true);
    try {
      const image = await createImageBitmap(blob).catch(() => { throw new Error("không đọc được ảnh này"); });
      const base = { url: URL.createObjectURL(blob), width: image.width, height: image.height, by: "model" as const };
      setStill({ ...base, detections: [] });
      setStatus("Đang phân tích ảnh…");
      const detections = await detect(key, image, true);
      setStill({ ...base, detections });
      setStatus("Đã phân tích ảnh");
    } catch (e) {
      setStatus("Lỗi phân tích ảnh: " + errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const changeModel = async (key: ModelKey) => {
    setReady(false);
    try {
      await loadModel(key);
      setModel(key);
      setThreshold(MODELS[key].threshold); // thang điểm của hai mô hình khác nhau
      setScan(emptyReport);
      setLive([]);
      setStatus(`Mô hình ${MODELS[key].name} đã sẵn sàng ✓`);
      if (still?.by === "model") await analyzePhoto(await (await fetch(still.url)).blob(), key);
    } catch (e) {
      setStatus("Lỗi tải mô hình: " + errorText(e));
    } finally {
      setReady(true);
    }
  };

  const runAi = async () => {
    const labels = parseLabels(aiText);
    if (!labels.length) return setStatus("Danh sách đồ vật AI đang trống");
    setBusy(true);
    try {
      const source = still ? await createImageBitmap(await (await fetch(still.url)).blob()) : await createImageBitmap(videoRef.current!);
      const k = Math.min(1, AI_MAX_SIDE / Math.max(source.width, source.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(source.width * k);
      canvas.height = Math.round(source.height * k);
      canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
      source.close();
      const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("không chụp được hình"))), "image/jpeg", 0.92));
      const base = { url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height, by: "ai" as const };
      setScanning(false);
      setStill({ ...base, detections: [] });
      const t0 = performance.now();
      const detections = await analyzeWithAi(await createImageBitmap(canvas), labels, aiThreshold / 100);
      setStill((s) => (s?.url === base.url ? { ...base, detections } : s)); // người dùng có thể đã quay lại camera
      setStatus(`AI tìm thấy ${detections.length} đồ vật trong ${((performance.now() - t0) / 1000).toFixed(1).replace(".", ",")} giây`);
    } catch (e) {
      setStatus("Lỗi phân tích AI: " + errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const backToCamera = () => {
    setStill(null);
    setLive([]);
    setStatus("Camera đang bật");
  };

  const speed = fps ? ` · ${fps.toFixed(1).replace(".", ",")} khung/giây` : "";
  const camStatus = still || !live.length ? status
    : scanning ? `Đang quét, lia chậm · ${scan.frames} khung${speed}`
    : `Bấm "Bắt đầu quét" để đếm${speed}`;

  return (
    <>
      <header>
        <h1>📷 Quét & nhận diện đồ vật</h1>
        <span id="status" role="status">{status}</span>
      </header>
      <InstallBanner />

      <main>
        <section className="viewer">
          <Stage stream={stream} image={still} detections={visible} videoRef={videoRef}>
            Bật camera để quét, hoặc tải một ảnh lên để phân tích.
          </Stage>

          {stream && (
            <div className="topbar">
              <div className="seen">
                <div id="camStatus">{camStatus}</div>
                <div id="chips">{counts.map((c) => <span key={c.name}>{c.name} <b>{c.count}</b></span>)}</div>
              </div>
              <button onClick={closeCamera} aria-label="Đóng camera">✕ Đóng</button>
            </div>
          )}

          <div className="controls">
            {!stream ? (
              <>
                <button className="primary" disabled={!ready || busy} onClick={openCamera}>Bật camera</button>
                <label className="btn" aria-disabled={!ready || busy}>
                  Tải ảnh<span className="long"> lên</span>
                  <input
                    type="file" accept="image/*" hidden disabled={!ready || busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) analyzePhoto(file, model);
                    }}
                  />
                </label>
              </>
            ) : (
              <>
                {camera.canFlip && !still && <button onClick={flipCamera} aria-label="Đổi camera" title="Đổi camera">🔄</button>}
                {still ? (
                  <button className="primary main-action" onClick={backToCamera}>Quay lại camera</button>
                ) : (
                  <button className="primary main-action" disabled={!ready} onClick={() => setScanning(!scanning)}>
                    {scanning ? <><span className="rec" />Dừng quét</> : "Bắt đầu quét"}
                  </button>
                )}
              </>
            )}
            <button className="ai" disabled={busy || !(stream || still)} onClick={runAi} title="Tìm theo danh sách đồ vật bằng OWL-ViT">
              ✨ <span className="long">Phân tích bằng </span>AI
            </button>
            <SettingsMenu
              model={model} busy={!ready || busy} threshold={threshold}
              onModel={changeModel} onThreshold={setThreshold} onEditLabels={() => setLabelsOpen(true)}
            />
          </div>
        </section>

        <aside>
          <Results rows={rows} live={counts} summary={summary} onClear={() => { setStill(null); setScan(emptyReport); }} />
          <p className="license">
            Hình ảnh được xử lý ngay trên máy bạn, không gửi đi đâu.<br />
            Giấy phép AGPL-3.0{SOURCE_URL && <> · <a href={SOURCE_URL} target="_blank" rel="noreferrer">Mã nguồn</a></>}
          </p>
        </aside>
      </main>

      <LabelsDialog
        open={labelsOpen} text={aiText} threshold={aiThreshold}
        onText={setAiText} onThreshold={setAiThreshold} onClose={() => setLabelsOpen(false)}
      />
    </>
  );
}
