import type { AiLabel } from "../types";

/** Tên tiếng Việt cho 80 loại của COCO-SSD. Nhãn của YOLOE nằm ở public/models/yoloe-labels.json. */
export const COCO_VI: Record<string, string> = {
  person:"Người", bicycle:"Xe đạp", car:"Ô tô", motorcycle:"Xe máy", airplane:"Máy bay", bus:"Xe buýt", train:"Tàu hỏa", truck:"Xe tải", boat:"Thuyền",
  "traffic light":"Đèn giao thông", "fire hydrant":"Trụ cứu hỏa", "stop sign":"Biển dừng", "parking meter":"Đồng hồ đỗ xe", bench:"Ghế dài",
  bird:"Chim", cat:"Mèo", dog:"Chó", horse:"Ngựa", sheep:"Cừu", cow:"Bò", elephant:"Voi", bear:"Gấu", zebra:"Ngựa vằn", giraffe:"Hươu cao cổ",
  backpack:"Ba lô", umbrella:"Ô (dù)", handbag:"Túi xách", tie:"Cà vạt", suitcase:"Va li", frisbee:"Đĩa ném", skis:"Ván trượt tuyết", snowboard:"Ván trượt",
  "sports ball":"Quả bóng", kite:"Diều", "baseball bat":"Gậy bóng chày", "baseball glove":"Găng bóng chày", skateboard:"Ván trượt", surfboard:"Ván lướt sóng",
  "tennis racket":"Vợt tennis", bottle:"Chai / bình nước", "wine glass":"Ly rượu", cup:"Cốc / ly", fork:"Nĩa", knife:"Dao", spoon:"Thìa", bowl:"Bát / tô",
  banana:"Chuối", apple:"Táo", sandwich:"Bánh mì kẹp", orange:"Cam", broccoli:"Bông cải", carrot:"Cà rốt", "hot dog":"Xúc xích", pizza:"Pizza", donut:"Bánh donut", cake:"Bánh ngọt",
  chair:"Ghế", couch:"Sofa", "potted plant":"Chậu cây", bed:"Giường", "dining table":"Bàn", toilet:"Bồn cầu", tv:"Màn hình / TV", laptop:"Laptop",
  mouse:"Chuột máy tính", remote:"Điều khiển", keyboard:"Bàn phím", "cell phone":"Điện thoại", microwave:"Lò vi sóng", oven:"Lò nướng", toaster:"Máy nướng bánh",
  sink:"Bồn rửa", refrigerator:"Tủ lạnh", book:"Sách / vở", clock:"Đồng hồ", vase:"Bình hoa", scissors:"Kéo", "teddy bear":"Gấu bông", "hair drier":"Máy sấy tóc", toothbrush:"Bàn chải đánh răng"
};

export const DEFAULT_AI_LABELS = `pen = Bút
pencil = Bút chì
highlighter = Bút dạ quang
headphones = Tai nghe chụp tai
earbuds = Tai nghe nhét tai
phone charger = Cục sạc
cable = Dây cáp
notebook = Sổ tay
book = Sách
paper = Giấy
sticky note = Giấy note
stapler = Bấm ghim
scissors = Kéo
ruler = Thước kẻ
eraser = Tẩy
calculator = Máy tính bỏ túi
desk lamp = Đèn bàn
computer monitor = Màn hình
laptop = Laptop
keyboard = Bàn phím
computer mouse = Chuột máy tính
mouse pad = Lót chuột
mobile phone = Điện thoại
wallet = Ví
keys = Chìa khóa
glasses = Kính
wristwatch = Đồng hồ đeo tay
cup = Cốc / ly
water bottle = Bình nước
tissue box = Hộp khăn giấy
potted plant = Chậu cây
speaker = Loa
usb flash drive = USB
remote control = Điều khiển
sofa = Ghế sofa
chair = Ghế
table = Bàn
bed = Giường
lamp = Đèn
television = Tivi
refrigerator = Tủ lạnh
microwave = Lò vi sóng
plate = Đĩa
bottle = Chai
backpack = Ba lô
shoe = Giày
person = Người
motorcycle = Xe máy
car = Ô tô
bicycle = Xe đạp`;

/** Đọc danh sách "tên tiếng Anh = tên tiếng Việt", mỗi dòng một đồ vật. */
export function parseLabels(text: string): AiLabel[] {
  const seen = new Map<string, AiLabel>();
  for (const line of text.split("\n")) {
    const [en = "", ...rest] = line.split("=");
    const key = en.trim();
    if (key) seen.set(key, { en: key, vi: rest.join("=").trim() || key });
  }
  return [...seen.values()];
}
