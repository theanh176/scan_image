# Thành phần của bên thứ ba

Mã nguồn dự án phát hành theo AGPL-3.0 (xem [LICENSE](LICENSE)). Các thành phần dưới đây giữ giấy phép riêng.

## Mô hình

| Mô hình | Tác giả | Giấy phép | Cách dùng |
|---|---|---|---|
| [YOLOE](https://github.com/ultralytics/ultralytics) (`yoloe-26n-seg-pf`, `yoloe-11s-seg-pf`) | Ultralytics | AGPL-3.0 | Kèm trong `public/models/`, **đã chỉnh sửa** |
| [COCO-SSD](https://github.com/tensorflow/tfjs-models/tree/master/coco-ssd) (mobilenet_v2) | Google / TensorFlow | Apache-2.0 | Trình duyệt tải khi chọn |
| [OWL-ViT](https://huggingface.co/google/owlvit-base-patch32), bản ONNX [Xenova/owlvit-base-patch32](https://huggingface.co/Xenova/owlvit-base-patch32) | Google | Apache-2.0 | Trình duyệt tải khi bấm nút AI |

Chỉnh sửa đối với YOLOE (12/2026): chuyển sang ONNX, chọn trước vị trí đáng xét rồi mới so tên, bỏ các nhãn không phải đồ vật, lưu trọng số ở dạng 16 bit,
gộp và dịch tên nhãn sang tiếng Việt. Mã để tạo lại nằm trong `tools/`. Trọng số không được huấn luyện lại.

## Thư viện

| Thư viện | Giấy phép |
|---|---|
| React, React DOM (Meta) | MIT |
| ONNX Runtime Web (Microsoft) | MIT |
| Transformers.js (Hugging Face) | Apache-2.0 |
| TensorFlow.js (Google) | Apache-2.0 |

Toàn văn giấy phép nằm trong từng gói ở `node_modules/` sau khi chạy `npm install`.
