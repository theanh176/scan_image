# Quét & nhận diện đồ vật

Web app mở camera (hoặc nhận ảnh tải lên), cho biết có những đồ vật nào và bao nhiêu cái.
Mọi mô hình chạy ngay trong trình duyệt: không cần máy chủ AI, không cần token, hình ảnh không rời khỏi máy.

## Chạy

```
npm install
npm run dev       # http://localhost:5173
npm test          # kiểm thử phần đếm, báo cáo, CSV
npm run build     # tạo thư mục dist/ để đưa lên hosting tĩnh
npm run preview   # xem thử bản build ở http://localhost:4173
```

Camera chỉ hoạt động qua HTTPS hoặc `localhost`.

## Mô hình

| Việc | Mô hình | Tải lần đầu |
|---|---|---|
| Quét camera | YOLOE-26n, 448 px | 7 MB |
| Ảnh tải lên | YOLOE-11s, 640 px | 22 MB |
| Tùy chọn nhanh hơn, 80 loại | COCO-SSD (Google) | tải từ mạng |
| Nút "Phân tích bằng AI" | OWL-ViT (Hugging Face) | khoảng 155 MB, tải từ mạng |

Ngoài mô hình, trình duyệt còn tải bộ chạy ONNX Runtime cho CPU (nén còn 4 MB). Bản cho GPU (7 MB) tải ngầm sau, nếu máy có GPU.
Lần đầu mở trang cần tải khoảng 11 MB, các lần sau lấy từ bộ nhớ của máy.
Mỗi mô hình chỉ được tải khi dùng tới.

## Quyền và riêng tư

- Chỉ xin quyền **camera**, và chỉ khi người dùng bấm "Bật camera". Không dùng micro hay vị trí (khai báo trong `vercel.json`).
- Hình ảnh không được tải lên hay lưu lại ở đâu. Trang chỉ tải mô hình về.

## GPU và CPU

Khởi động GPU (WebGPU) mất vài giây, nên app chạy CPU trước để quét được ngay, rồi thử GPU ngầm lúc rảnh (`src/lib/models.ts`).
GPU nhanh hơn thì chuyển việc quét camera sang GPU, kết quả thử được nhớ cho lần sau. Ảnh tải lên luôn chạy CPU.
Một số GPU điện thoại trả kết quả sai mà không báo lỗi, nên phải nhận đúng một hình mẫu (`src/lib/selftest.ts`) mới được dùng.
CPU chạy đa luồng nhờ hai header `Cross-Origin-*` trong `vercel.json`.
Mô hình được lưu trên máy người dùng theo tên file, nên xuất lại mô hình thì phải đổi tên file, sửa dung lượng `bytes` và cập nhật đáp án mẫu `expected` trong `src/lib/yoloe.ts`, và đổi `FASTER_KEY` trong `src/lib/models.ts`.

## Tốc độ mô hình

YOLOE gốc chấm điểm 4.585 tên ở mọi vị trí trong ảnh, chiếm gần 90% thời gian. `tools/export_yoloe.py` chọn trước vài trăm
vị trí đáng xét rồi mới chấm điểm, nên nhanh hơn 3-7 lần. Trên 18 ảnh thử, kết quả trùng hoàn toàn với mô hình gốc.

## Cấu trúc

- `src/App.tsx`: trạng thái và các luồng chính
- `src/useCamera.ts`: mở, đóng, đổi camera trước/sau
- `src/components/`: khung hình, kết quả, cài đặt
- `src/lib/`: đếm, báo cáo, CSV, vẽ khung
- `src/workers/`: chạy mô hình ở luồng riêng để giao diện không bị khựng
- `public/models/`: mô hình YOLOE và nhãn Việt/Anh
- `public/og.png`: ảnh hiện khi gửi link, vẽ từ `tools/og.html`. Đổi tên miền thì sửa các địa chỉ trong `index.html`
- `public/manifest.webmanifest`, `src/lib/install.ts`: cài trang như app
- `tools/`: xuất lại mô hình, sửa tên tiếng Việt trong `labels_vi.txt` rồi chạy `python tools/labels.py` (cần Python)

## Giấy phép

Dự án phát hành theo **AGPL-3.0**, xem [LICENSE](LICENSE), vì dùng mô hình YOLOE của [Ultralytics](https://github.com/ultralytics/ultralytics) cùng giấy phép này. Mô hình và thư viện khác: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Khi deploy trên Vercel từ GitHub, trang web tự hiện link "Mã nguồn" trỏ về repo. Repo phải để public. Nếu deploy nơi khác, đặt biến môi trường `VITE_VERCEL_GIT_REPO_OWNER` và `VITE_VERCEL_GIT_REPO_SLUG` lúc build.
