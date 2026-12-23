# 🍿 CinéParty - Rạp Chiếu Phim & Nghe Nhạc Ảo (Watch Together)

Ứng dụng xem video YouTube và nghe nhạc cùng nhau thời gian thực với trải nghiệm **Rạp chiếu phim ảo 3D (Virtual Cinema 3D)** lấy cảm hứng từ Wetube Ciné (`choigivui.com`).

🌐 **Link truy cập trực tiếp trên Web (GitHub Pages)**:  
👉 **[https://vuongmaidesign.github.io/xem-chung/](https://vuongmaidesign.github.io/xem-chung/)**

### Xem chung bằng link GitHub Pages

GitHub Pages chỉ phục vụ giao diện tĩnh. Bản này đồng bộ phòng qua MQTT WebSocket,
không cần chạy Node.js trên máy từng người. Người vào đầu làm chủ phòng; video,
chat, ghế, hàng chờ và bình chọn được xử lý tại chủ phòng rồi gửi cho cả phòng.

1. Mở trang, chờ hiện **Đã kết nối phòng**.
2. Bấm **Sao chép liên kết**, gửi link có cùng `?room=...` cho bạn.
3. Khi bạn vào, cả hai phải thấy **2 đang online**. Gửi video hoặc chat để kiểm tra.
4. Sau khi cập nhật bản sửa, tất cả người xem cần tải lại trang để dùng cùng phiên bản.

Nếu hiện **Chưa kết nối phòng**, các thao tác gửi sẽ báo lỗi và giữ lại nội dung
chưa gửi. Cần cho phép kết nối `wss://broker.emqx.io:8084/mqtt` trên mạng của cả hai
máy. MQTT công cộng không cung cấp phòng riêng có mật khẩu; không dùng để gửi
thông tin nhạy cảm. Dữ liệu phòng chỉ tồn tại trong phiên, không lưu lâu dài.

Chạy `npm test` để kiểm tra đồng bộ phòng và `npm run build` để tạo bản phát hành.
Kiểm tra trình duyệt chạy nền (cần Python Playwright và Chromium):
`python client/test/browserSync.py`. Bài này dùng MQTT thật và giả lập YouTube để
kiểm tra lúc trình phát khởi tạo chậm, không xác nhận phát hình/tiếng YouTube thật.
Để kiểm tra YouTube thật và xác nhận thời gian video tăng, chạy
`python client/test/youtubePlayback.py`; thêm `--live` để kiểm tra bản đã phát hành
trên GitHub Pages. Bài này giữ chính sách tự phát mặc định của trình duyệt.

### Dùng máy chủ Socket.IO riêng (tùy chọn)

Nếu đã triển khai Node.js, có thể dùng một máy chủ chung cho mọi người. Với bản
GitHub Pages, đặt repository variable **VITE_BACKEND_URL** bằng URL HTTPS của máy
chủ và chạy lại workflow. Nếu để trống, GitHub Pages tiếp tục dùng MQTT. Có thể
đặt **VITE_MQTT_URL** để mọi người cùng dùng một broker WSS khác. Những giá trị
`VITE_*` được đưa vào JavaScript công khai, không đặt mật khẩu hay token bí mật.

Chạy qua IP LAN hoặc tên miền của máy chủ Node.js sẽ dùng Socket.IO cùng địa chỉ,
không tự chuyển sang phòng MQTT khác khi mất kết nối. Chế độ Vite dev tự chuyển
tiếp `/socket.io` và `/api` về cổng 4000.

### Nhân vật meme

Mở **Tủ đồ**, chọn Khá Bảnh múa quạt, mèo OIIA, nhóm mèo nhảy hoặc SpongeBob,
rồi bấm **Lưu nhân vật & Vào rạp**. Lựa chọn được lưu trong phiên trình duyệt và
đồng bộ cho mọi người cùng phòng, cả ở ghế lẫn trên sân khấu. Có thể chọn lại
**Nhân vật 3D** để trở về mô hình thường và đổi màu áo.

GIF được đóng gói cùng website. Mỗi mẫu được giải mã một lần, dùng chung khung
hình/texture giữa những người chọn cùng meme; giới hạn cạnh 240 pixel và chỉ cập
nhật texture đang được dùng trong rạp. Nền xanh của Khá Bảnh được loại khi hiển thị.
Nguồn và người đăng được ghi trong [characters/ATTRIBUTION.md](client/public/characters/ATTRIBUTION.md).

Hai lựa chọn **Mèo nhảy 3D** và **SpongeBob 3D** hiện bị vô hiệu hóa và ghi rõ
**Chờ file 3D**, vì chưa có file tải được cấp quyền từ Sketchfab. Chúng không được
gán sang GIF dưới tên 3D. Khi cập nhật, mọi người tải lại trang để cùng dùng bản mới.

Kiểm tra giao diện và đồng bộ nhân vật bằng Python Playwright:
`python client/test/memeSync.py <thư-mục-ảnh-kiểm-tra>`; thêm `--live` để kiểm tra
bản đã phát hành. Bài này chạy hai phiên trình duyệt nền qua MQTT thật, thử đủ
bốn lựa chọn, vào sân khấu, tải lại trang và quay về nhân vật thường.

---

## ✨ Tính Năng Nổi Bật

- 🎬 **Rạp chiếu phim 3D hoàn chỉnh (Three.js WebGL)**: Màn hình chiếu trung tâm, đèn sọc LED tường, loa cây sound tower, quả cầu disco xoay trên trần.
- 🧍 **Khán giả 3D & Thẻ tên (Name Tags)**: Các hàng ghế bậc thang dốc xuống với khán giả 3D nhiều màu áo, gắn thẻ tên biệt danh sau lưng từng ghế.
- 🎤 **Lên bục sân khấu (Stage Performers)**: Bước lên bục biểu diễn trước màn hình với vòng tròn neon phát sáng dưới chân.
- 💬 **Bong bóng thoại 3D (Speech Bubbles)**: Chat trực tiếp nổi bong bóng thoại trên đầu nhân vật trong rạp.
- 📋 **Hàng chờ & Gửi video**: Gửi video YouTube không giới hạn, bình chọn thứ tự chiếu.
- ⚡ **Vote Skip 35%**: Cơ chế bình chọn bỏ qua video khi đủ 35% khán giả tán thành.
- 🔄 **Lặp full bài (Full Replay)**: Khi hết bài và hàng chờ trống, tự động phát lại từ đầu trọn vẹn.

---

## 🛠️ Công Nghệ Sử Dụng

- **Frontend**: React 18, Vite, TailwindCSS, Lucide Icons, Canvas-Confetti, YouTube IFrame API.
- **Backend**: Node.js, Express, Socket.io, Axios (oEmbed YouTube Metadata).

---

## 🚀 Hướng Dẫn Cài Đặt & Chạy Trên Máy (Local)

### 1. Yêu cầu môi trường
- Đã cài đặt [Node.js](https://nodejs.org/) (phiên bản 18+ trở lên).

### 2. Cách chạy nhanh nhất (1 Click)
- Nhấp đúp chuột vào file **`start.bat`** trong thư mục dự án.
- Mở trình duyệt và truy cập: **`http://localhost:4000`**

### 3. Cách chạy bằng dòng lệnh (Terminal)

```bash
# Cài thư viện cho cả server và client trước lần chạy đầu:
npm ci --prefix server
npm ci --prefix client
npm run build

# Chạy toàn bộ ứng dụng (chế độ Production có sẵn giao diện):
npm start

# Hoặc nếu muốn vừa code vừa Live Reload (Chế độ Development):
# Terminal 1: Chạy backend
npm run dev:server

# Terminal 2: Chạy frontend
npm run dev:client
```

---

## 📤 Hướng Dẫn Đẩy Lên GitHub

Mở Command Prompt hoặc PowerShell tại thư mục dự án:

```bash
git init
git add .
git commit -m "feat: initial CinéParty virtual cinema"
git branch -M main
git remote add origin https://github.com/<tai-khoan-cua-ban>/cineparty.git
git push -u origin main
```

---

## ☁️ Hướng Dẫn Deploy Lên Internet Miễn Phí (Để Bạn Bè Vào Cùng)

### Cách đơn giản nhất: Deploy lên **Render.com** (Miễn phí)
1. Đăng ký tài khoản tại [Render.com](https://render.com).
2. Chọn **New Web Service** -> Kết nối với Repo GitHub bạn vừa tạo.
3. Cấu hình:
   - **Environment**: `Node`
   - **Build Command**: `npm ci --prefix server && npm ci --prefix client && npm run build`
   - **Start Command**: `npm start`
4. Bấm **Deploy**. Khi triển khai thành công, dùng đường link public được cấp để gửi cho bạn bè.

---

## 📄 Bản Quyền
Dự án được phân phối dưới giấy phép [MIT License](LICENSE).
Tự do sử dụng, chỉnh sửa và chia sẻ!
