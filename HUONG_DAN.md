# VietGo Ops – web quản lý tài xế mới (thay vietgodriver.vercel.app)

## Có gì
- **Hôm nay**: số tài xế đang chạy, báo nghỉ, chưa điểm danh, đang bị khoá nhận đơn; mở khoá bằng 1 nút; hoạt động Zalo hiện trực tiếp.
- **Điểm danh**: xem theo ngày, lọc, sửa trạng thái, khoá/mở khoá, xuất Excel (CSV).
- **Tài xế**: hồ sơ, mã điểm danh Zalo (4 số đuôi SĐT, cảnh báo trùng), biển số, đồng phục, cọc, lịch sử điểm danh.
- **Đồng phục & cọc**: tổng cọc đã thu, còn nợ, đã hoàn, quỹ còn lại, ai thiếu áo/mũ/thùng.
- **Thu chi**: khoản chi theo tháng.
- **Cài đặt**: tình trạng bot, đổi mật khẩu, tài khoản quản lý (Quản trị / Quản lý).

Dữ liệu dùng chung Firestore cũ (tài xế, chi tiêu, điểm danh giữ nguyên). Đăng nhập lần đầu bằng tài khoản cũ;
mật khẩu mặc định (admin123, nv123...) bị bắt đổi ngay.

## Bot Zalo nối thế nào
Bot (server.ts) gửi điểm danh lên `/api/v2/bot/sync` mỗi 10 giây khi có thay đổi, và nhận lại khoá/mở khoá
quản lý làm trên web. Danh sách tài xế lấy từ `/api/v2/bot/drivers` mỗi 2 phút. Mất mạng thì bot vẫn chạy bình thường
và tự gửi bù khi có mạng. Thêm vào file `.env` của bot:

```
VIETGO_API_BASE=https://vietgodriver.vercel.app
BOT_API_KEY=<giống BOT_API_KEY trên Vercel>
```
Không có 2 dòng này thì bot chạy y như cũ.

## Các bước chuyển (làm theo thứ tự, có sao lưu trước)

Lưu ý: biến FIREBASE_SERVICE_ACCOUNT_JSON phải được bật cho cả Production và Preview trên Vercel.
1. Sao lưu Firestore: điền `FIREBASE_SERVICE_ACCOUNT_JSON` vào `.env` trong thư mục này rồi chạy `npm run sao-luu`.
2. Đặt biến môi trường trên Vercel (xem `.env.example`), triển khai bản **xem trước** (`npx vercel`), đăng nhập thử.
3. Thêm 2 dòng vào `.env` của bot, khởi động lại bot, xem web hiện “Bot Zalo đang kết nối”.
4. Đưa lịch sử điểm danh cũ của bot lên: `npm run nhap-diem-danh-bot -- ../attendance_records.json` (xem trước), rồi thêm `--ghi`.
5. Triển khai chính thức (`npx vercel --prod`).
6. Khoá Firestore: dán `firestore.rules` vào Firebase Console > Firestore > Rules > Publish. Từ lúc này chỉ người đăng nhập mới đọc được dữ liệu.
7. Đổi khoá Firebase web và khoá API cũ đã bị ghi trong mã nguồn cũ.

## Lập trình viên
- `npm run dev` (web, cổng 5173) + `node --import tsx scripts/dev-api.ts` (API, cổng 3001) với Firebase Emulator.
- Kiểm thử: `npx firebase emulators:exec --only firestore,auth --project demo-vietgo "npm test"`.
- `shared/model.ts`: mô hình dữ liệu dùng chung. `api/_lib/core.ts`: nghiệp vụ API.
Sau khi thêm hoặc sửa biến môi trường trên Vercel, phải build lại thì mới có hiệu lực.
14/12/2026: đã bật BOT_API_KEY trên Vercel để bot Zalo đồng bộ qua /api/v2/bot.
