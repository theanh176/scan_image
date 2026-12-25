"""Xuất YOLOE prompt-free sang ONNX cho trình duyệt.

    pip install ultralytics onnx onnxruntime onnxslim
    python tools/export_yoloe.py yoloe-26n-seg-pf 448
    python tools/export_yoloe.py yoloe-11s-seg-pf 640

Phần chọn vị trí có đồ vật, bỏ nhãn không phải đồ vật và xếp hạng được gắn thẳng vào mô hình,
nên trình duyệt chỉ nhận về vài trăm kết quả đã chọn.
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

kept = np.flatnonzero(mask).astype(np.int64)  # bỏ hẳn các nhãn không phải đồ vật khỏi mô hình

model = onnx.shape_inference.infer_shapes(onnx.load(raw))
g = model.graph
shape = {v.name: [d.dim_value for d in v.type.tensor_type.shape.dim] for v in g.value_info}
producer = {o: n for n in g.node for o in n.output}
head = yolo.model.model[-1]
N = h.make_node

def const(n, v, dtype=np.int64):
    g.initializer.append(nh.from_array(np.asarray(v, dtype=dtype), n))
    return n

def cls_feature(i):
    """Tensor đặc trưng [1, C, h, w] đi vào lớp so tên của tầng i."""
    node = next(n for n in g.node if f"/lrpc.{i}/vocab/" in n.name or any(f"/lrpc.{i}/vocab/" in o for o in n.output))
    name = node.input[0]
    while len(shape.get(name, [])) != 4:
        name = producer[name].input[0]
    return name

def cluster(x, k, steps=12):
    """K-means đơn giản: gom các tên gần nghĩa thành k nhóm, trả về tâm nhóm."""
    centers = x[np.random.default_rng(0).choice(len(x), k, replace=False)]
    for _ in range(steps):
        near = ((x**2).sum(1)[:, None] - 2 * x @ centers.T + (centers**2).sum(1)).argmin(1)
        centers = np.stack([x[near == j].mean(0) if (near == j).any() else centers[j] for j in range(k)])
    return centers

# Mô hình gốc so cả 4.585 tên ở mọi vị trí, chiếm gần 90% thời gian. Ở đây chọn trước PICK vị trí đáng xét ở mỗi tầng
# bằng một phép tính rẻ, rồi chỉ so đủ tên ở đó. Phép tính rẻ là bộ lọc "có đồ vật không" (pf) của YOLOE; riêng bản 26
# để lớp này chưa huấn luyện (512 kênh, bỏ sót hơn nửa số đồ vật) nên thay bằng so với 256 nhóm tên.
PICK = [640, 400]
total = 0
scores, classes, index, offset = [], [], [], 0
for i in range(3):
    lrpc = head.lrpc[i]
    feat = cls_feature(i)
    c, fh, fw = shape[feat][1:]
    n = fh * fw
    k = min(PICK[i], n) if lrpc.enabled else n  # tầng không bật bộ lọc thì xét mọi vị trí, như mô hình gốc
    total += k
    p = f"pp{i}_"
    w = lrpc.vocab.weight.detach().float().numpy().reshape(nc, c)[kept]
    b = lrpc.vocab.bias.detach().float().numpy()[kept]
    const(p + "w", w.T, np.float32)
    const(p + "b", b, np.float32)
    const(p + "flat1", [1, n]); const(p + "flatc", [c, n]); const(p + "k", [k]); const(p + "off", offset)
    if lrpc.enabled:
        if lrpc.pf.weight.shape[0] == 1:
            fw_, fb_ = lrpc.pf.weight.detach().float().numpy(), lrpc.pf.bias.detach().float().numpy()
        else:
            groups = cluster(np.c_[w, b], 256)
            fw_, fb_ = groups[:, :-1].reshape(256, c, 1, 1), groups[:, -1]
        const(p + "pfw", fw_, np.float32)
        const(p + "pfb", fb_, np.float32)
        g.node.extend([
            N("Conv", [feat, p + "pfw", p + "pfb"], [p + "pfa"]),
            N("ReduceMax", [p + "pfa"], [p + "pf"], axes=[1], keepdims=1),
            N("Reshape", [p + "pf", p + "flat1"], [p + "pf1"]),
            N("TopK", [p + "pf1", p + "k"], [p + "pfs", p + "i2"], axis=1),
            N("Reshape", [p + "i2", p + "k"], [p + "i"]),
        ])
    else:
        const(p + "i", np.arange(n))
    g.node.extend([
        N("Reshape", [feat, p + "flatc"], [p + "fc"]),
        N("Gather", [p + "fc", p + "i"], [p + "fk"], axis=1),
        N("Transpose", [p + "fk"], [p + "ft"], perm=[1, 0]),
        N("MatMul", [p + "ft", p + "w"], [p + "m"]),
        N("Add", [p + "m", p + "b"], [p + "logit"]),
        N("ReduceMax", [p + "logit"], [p + "s"], axes=[1], keepdims=0),
        N("ArgMax", [p + "logit"], [p + "c"], axis=1, keepdims=0),
        N("Add", [p + "i", p + "off"], [p + "at"]),
    ])
    scores.append(p + "s"); classes.append(p + "c"); index.append(p + "at"); offset += n
const("pp_kept", kept); const("pp_total", [total]); const("pp_row", [1, total])
const("pp_0", [0]); const("pp_4", [4]); const("pp_ax1", [1])
g.node.extend([
    N("Concat", scores, ["pp_s"], axis=0),
    N("Concat", classes, ["pp_c"], axis=0),
    N("Concat", index, ["pp_at"], axis=0),
    N("TopK", ["pp_s", "pp_total"], ["pp_top", "pp_order"], axis=0),
    N("Sigmoid", ["pp_top"], ["pp_prob"]),
    N("Reshape", ["pp_prob", "pp_row"], ["scores"]),
    N("Gather", ["pp_c", "pp_order"], ["pp_c1"], axis=0),
    N("Gather", ["pp_kept", "pp_c1"], ["pp_c2"], axis=0),
    N("Reshape", ["pp_c2", "pp_row"], ["pp_c3"]),
    N("Cast", ["pp_c3"], ["classes"], to=T.INT32),
    N("Gather", ["pp_at", "pp_order"], ["pp_at1"], axis=0),
    N("Slice", ["output0", "pp_0", "pp_4", "pp_ax1"], ["pp_box"]),
    N("Gather", ["pp_box", "pp_at1"], ["boxes"], axis=2),
])
# Cắt khung ngay trước khi ghép với điểm, để phần chấm điểm cũ không còn ai dùng và bị loại bỏ
box = producer["output0"].input[0]
next(n for n in g.node if list(n.output) == ["pp_box"]).CopyFrom(N("Identity", [box], ["pp_box"]))
del g.output[:]
g.output.extend([
    h.make_tensor_value_info("boxes", T.FLOAT, [1, 4, total]),
    h.make_tensor_value_info("scores", T.FLOAT, [1, total]),
    h.make_tensor_value_info("classes", T.INT32, [1, total]),
])
model = onnxslim.slim(model)

# Lưu trọng số ở dạng 16 bit để file nhẹ một nửa. ONNX Runtime đổi lại 32 bit lúc khởi động nên tốc độ chạy không đổi.
casts = []
for init in list(model.graph.initializer):
    if init.data_type == T.FLOAT and np.prod(init.dims) >= 256:
        half = nh.from_array(nh.to_array(init).astype(np.float16), init.name + "_half")
        assert np.isfinite(nh.to_array(half)).all(), "trọng số vượt quá tầm của 16 bit"
        model.graph.initializer.remove(init)
        model.graph.initializer.append(half)
        casts.append(N("Cast", [half.name], [init.name], to=T.FLOAT))
nodes = casts + list(model.graph.node)
del model.graph.node[:]
model.graph.node.extend(nodes)
onnx.checker.check_model(model)
dst = out_dir / f"{name.replace('-seg-pf', '')}-{size}-fp16.onnx"
onnx.save(model, dst)

# Kiểm tra: ở những vị trí được chọn, điểm và tên phải trùng mô hình gốc
x = np.random.default_rng(0).random((1, 3, size, size), dtype=np.float32)
a = ort.InferenceSession(raw).run(["output0"], {"images": x})[0][0]
boxes, sc, cl = ort.InferenceSession(str(dst)).run(["boxes", "scores", "classes"], {"images": x})
for j in range(total):
    at = np.abs(a[:4] - boxes[0, :, j:j + 1]).sum(0).argmin()
    assert abs(a[4 + kept, at].max() - sc[0, j]) < 0.02 and abs(a[4 + cl[0, j], at] - sc[0, j]) < 0.02, "lệch so với mô hình gốc"

(out_dir / "yoloe-labels.json").write_text(json.dumps({"en": en, "vi": vi}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(dst, round(dst.stat().st_size / 1e6, 1), "MB OK")
