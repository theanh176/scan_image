"""Xuất YOLOE prompt-free sang ONNX cho trình duyệt.

    pip install ultralytics onnx onnxruntime onnxslim
    python tools/export_yoloe.py yoloe-26n-seg-pf 448
    python tools/export_yoloe.py yoloe-11s-seg-pf 640

Phần lọc nhãn không phải đồ vật và lấy 300 kết quả tốt nhất được gắn thẳng vào mô hình,
nên trình duyệt không phải đọc đầu ra thô (khoảng 155 MB mỗi khung ở cỡ 640).
Sửa nhãn trong labels.py thì phải xuất lại cả hai mô hình.
"""
import json, sys
from pathlib import Path
import numpy as np, onnx, onnxslim, onnxruntime as ort
from onnx import TensorProto as T, helper as h, numpy_helper as nh
from ultralytics import YOLO
from labels import build

name, size = sys.argv[1], int(sys.argv[2])
out_dir = Path(__file__).resolve().parent.parent / "public" / "models"
out_dir.mkdir(parents=True, exist_ok=True)

yolo = YOLO(f"{name}.pt")
names = {str(k): v for k, v in yolo.names.items()}
raw = yolo.export(format="onnx", imgsz=size, opset=17, simplify=True)
en, vi, mask = build(names)
nc = len(en)

model = onnx.load(raw)
g = model.graph
def const(n, v, dtype=np.int64): g.initializer.append(nh.from_array(np.asarray(v, dtype=dtype), n))
const("pp_0", [0]); const("pp_4", [4]); const("pp_end", [4 + nc]); const("pp_ax1", [1]); const("pp_k", [300])
mask = np.asarray(mask, dtype=np.float32).reshape(1, nc, 1)
const("pp_mask", mask, np.float32)
N = h.make_node
g.node.extend([
    N("Slice", ["output0", "pp_0", "pp_4", "pp_ax1"], ["pp_box"]),
    N("Slice", ["output0", "pp_4", "pp_end", "pp_ax1"], ["pp_raw"]),
    N("Mul", ["pp_raw", "pp_mask"], ["pp_cls"]),
    N("ReduceMax", ["pp_cls"], ["pp_max"], axes=[1], keepdims=0),
    N("ArgMax", ["pp_cls"], ["pp_arg"], axis=1, keepdims=0),
    N("TopK", ["pp_max", "pp_k"], ["scores", "pp_idx"], axis=1),
    N("GatherElements", ["pp_arg", "pp_idx"], ["pp_cid"], axis=1),
    N("Cast", ["pp_cid"], ["classes"], to=T.INT32),
    N("Squeeze", ["pp_idx", "pp_0"], ["pp_i1"]),
    N("Gather", ["pp_box", "pp_i1"], ["boxes"], axis=2),
])
del g.output[:]
g.output.extend([
    h.make_tensor_value_info("boxes", T.FLOAT, [1, 4, 300]),
    h.make_tensor_value_info("scores", T.FLOAT, [1, 300]),
    h.make_tensor_value_info("classes", T.INT32, [1, 300]),
])
model = onnxslim.slim(model)
onnx.checker.check_model(model)
dst = out_dir / f"{name.replace('-seg-pf', '')}-{size}.onnx"
onnx.save(model, dst)

# Kiểm tra: điểm của mô hình đã sửa phải trùng mô hình gốc
x = np.random.default_rng(0).random((1, 3, size, size), dtype=np.float32)
a = ort.InferenceSession(raw).run(["output0"], {"images": x})[0]
b = ort.InferenceSession(str(dst)).run(["scores"], {"images": x})[0][0]
ref = np.sort((a[0, 4:4 + nc] * mask[0]).max(0))[::-1][:300]
assert np.allclose(ref, b, atol=1e-4), "kết quả lệch so với mô hình gốc"

(out_dir / "yoloe-labels.json").write_text(json.dumps({"en": en, "vi": vi}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(dst, round(dst.stat().st_size / 1e6, 1), "MB OK")
