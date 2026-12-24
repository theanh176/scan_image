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
| Quét camera | YOLOE-26n, 448 px | 15 MB |
| Ảnh tải lên | YOLOE-11s, 640 px | 46 MB |
| Tùy chọn nhanh hơn, 80 loại | COCO-SSD (Google) | tải từ mạng |
| Nút "Phân tích bằng AI" | OWL-ViT (Hugging Face) | khoảng 155 MB, tải từ mạng |

Ngoài mô hình, trình duyệt còn tải bộ chạy ONNX Runtime (29 MB, nén còn khoảng 7 MB).
Mỗi mô hình chỉ được tải khi dùng tới.

## Cấu trúc

- `src/App.tsx`: trạng thái và các luồng chính
- `src/useCamera.ts`: mở, đóng, đổi camera trước/sau
- `src/components/`: khung hình, kết quả, cài đặt
- `src/lib/`: đếm, báo cáo, CSV, vẽ khung
- `src/workers/`: chạy mô hình ở luồng riêng để giao diện không bị khựng
- `public/models/`: mô hình YOLOE và nhãn Việt/Anh
- `tools/`: xuất lại mô hình, sửa tên tiếng Việt trong `labels.py` (cần Python)

## Giấy phép

Dự án phát hành theo **AGPL-3.0**, xem [LICENSE](LICENSE), vì dùng mô hình YOLOE của [Ultralytics](https://github.com/ultralytics/ultralytics) cùng giấy phép này.

Khi deploy trên Vercel từ GitHub, trang web tự hiện link "Mã nguồn" trỏ về repo. Repo phải để public. Nếu deploy nơi khác, đặt biến môi trường `VITE_VERCEL_GIT_REPO_OWNER` và `VITE_VERCEL_GIT_REPO_SLUG` lúc build.
