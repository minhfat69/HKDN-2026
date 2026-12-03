# 📋 TÀI LIỆU BÀN GIAO: SỬA 8 LỖI FONT, GIỎ HÀNG, ĐIỂM/THĂNG HẠNG, LỊCH SỬ & PHÂN QUYỀN TỪNG ROLE

> **Dự án**: HKDN-2026 — **FutureSuShi / AppDatMon**  
> **Ngày cập nhật**: 03/12/2026

---

## 1. Danh sách Tài khoản & Mật khẩu Nhân sự + Khách hàng mẫu (Để kiểm thử)

> **Lưu ý**: Toàn bộ tài khoản khởi tạo mặc định trong [backend/src/seeders/adminSeeder.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/seeders/adminSeeder.js) đều dùng mật khẩu **`123`**.

| STT | Vai trò (`role`) | Tên đăng nhập (`username`) | Số điện thoại | Mật khẩu | Trang đăng nhập |
| :-: | :---: | :--- | :--- | :---: | :--- |
| 1 | **`ADMIN`** (Quản trị viên) | `admin` | `0900000000` | `123` | `/admin/index.html` |
| 2 | **`STAFF`** (Thu ngân & Phục vụ POS) | `staff` | `0900000002` | `123` | `/admin/index.html` (hoặc `/admin/staff.html`) |
| 3 | **`HOST`** (Lễ tân Sảnh) | `host` | `0900000001` | `123` | `/admin/index.html` (hoặc `/admin/host.html`) |
| 4 | **`KITCHEN`** (Đầu bếp KDS) | `kitchen` | `0900000003` | `123` | `/admin/index.html` (hoặc `/admin/kitchen.html`) |
| 5 | **`CUSTOMER`** (Thành viên Vàng — 50,000 điểm) | `member` | `0901234567` | `123` | `/customer/login.html` |
| 6 | **`CUSTOMER`** (Khách VIP — 150,000 điểm) | `vip` | `0909999999` | `123` | `/customer/login.html` |

---

## 2. Ma trận Phân quyền & Dashboard riêng theo từng Role (đã cấu hình trong `admin/app.js`)

| Role | Màn hình mặc định khi đăng nhập | Các chức năng được phép trên Dashboard | Các quyền bị giới hạn / Chặn |
| :---: | :--- | :--- | :--- |
| **`ADMIN`** | `Trang tổng quan (overview)` | **Toàn quyền 7 nhóm**: Tổng quan, Quản lý Món & Danh mục (thêm/sửa/xóa), Kho Barcode & Recipe, Sơ đồ Bàn, Đặt bàn, Đơn hàng POS, Bếp KDS, Lịch sử Thanh toán, Ca Thu ngân & Hủy PIN, Voucher, Quản lý Người dùng & Đánh giá (Reply/Ẩn/Xóa), Báo cáo Doanh thu & Lợi nhuận P&L. | Không giới hạn (chỉ chặn tự xóa/tự khóa chính mình). |
| **`STAFF`** (Thu ngân / Phục vụ) | `Quản lý đơn hàng (orders)` | **4 nhóm**: Tổng quan, Phục vụ & Đặt bàn (`tables`, `reservations`, `orders`), Thanh toán & Ca thu ngân (`payments`, `shifts`, `vouchers`), Khách hàng & Đánh giá (`users` chỉ cộng/trừ điểm & xem, `reviews` reply/ẩn). | Không xem Báo cáo lợi nhuận P&L (`stats`), không thêm/sửa/xóa món & danh mục, không xóa đánh giá, không đổi role/khóa tài khoản người dùng. |
| **`HOST`** (Lễ tân Sảnh) | `Đặt bàn trước (reservations)` | **2 nhóm**: Lễ tân & Điều phối bàn (`reservations`: xác nhận/check-in xếp bàn/hủy; `tables`: xem trạng thái bàn), Tra cứu khách hàng (`users`). | Không thao tác Thu ngân/Thanh toán, không vào Kho, không sửa Thực đơn, không xem P&L. |
| **`KITCHEN`** (Đầu bếp KDS) | `Bếp KDS & Chế biến (kitchen)` | **2 nhóm**: Chế biến & Hủy món đột xuất (`kitchen`: chuyển `PREPARING` → `READY`, bấm hủy món đột xuất), Báo hết món & Kho bếp (`products`: báo hết/mở bán, `inventory`: xem tồn kho & công thức). | Không thu tiền/xóa đơn, không vào Quản lý Khách hàng, không xem Báo cáo P&L. |
| **`CUSTOMER`** (Khách hàng) | `/customer/index.html` | Xem Thực đơn, Quét QR gọi món tại bàn / Web Delivery, Áp Voucher đủ điều kiện, Dùng điểm tích lũy của chính mình, Đặt bàn trực tuyến & tự hủy đặt bàn của chính mình, Xem lịch sử Đơn hàng / Đặt bàn / Điểm & Hạng thẻ của riêng mình, Gửi đánh giá, Hỏi đáp Chatbot AI. | **Bị chặn hoàn toàn** khi vào `/admin/index.html` (hiển thị nút quay về `/customer/index.html`), không hủy được đơn đặt bàn của người khác (`403`), không xóa đánh giá (`403`). |

---

## 3. Chi tiết 8 Lỗi vừa sửa & Kiểm thử

| STT | Hạng mục lỗi phản ánh | Nguyên nhân gốc rễ | Giải pháp đã áp dụng & File cập nhật | Trạng thái |
| :-: | :--- | :--- | :--- | :---: |
| **1** | **Chatbot bị cắt câu giữa chừng (`**VIP`) & hiển thị dấu `**` thô** | `maxOutputTokens: 480` quá ngắn cho tiếng Việt UTF-8; khung chat dùng `.textContent` nên hiện nguyên ký tự `**` thô. | • [chatbotController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/chatbotController.js): Tăng `maxOutputTokens: 1024`.<br>• [customer/js/app.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/app.js): Thêm `formatChatTextSafe()` escape XSS an toàn và render chữ **in đậm**, bullet `•`, `code` gọn đẹp. | ✅ **FIXED** |
| **2** | **Lỗi phông chữ tiếng Việt (`Đặt bàn`, `Chia sẻ cảm nhận`, `Đội ngũ đầu bếp`, `Vì sao chọn chúng tôi`)** | `customer/css/styles.css` dùng font `"Poppins"` không hỗ trợ bộ dấu tiếng Việt (`ă, â, đ, ê, ô, ơ, ư`), khiến trình duyệt rơi về font Times New Roman (có chân) lệch hẳn với chữ Latin. | • [customer/css/styles.css](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/css/styles.css): Import Google Font **`Be Vietnam Pro`** (chuẩn tiếng Việt) và đặt làm font mặc định toàn bộ trang khách + chatbot. | ✅ **FIXED** |
| **3** | **Giỏ hàng trong Thực đơn bị tràn ra khỏi khung khi zoom hoặc để bình thường** | `.cart-panel` và các thẻ `<select>`/`<input>` bên trong `#guestExtraControls` thiếu `min-width: 0; max-width: 100%; overflow: hidden;`. | • [customer/css/menu.css](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/css/menu.css): Đổi `.menu-layout` sang `minmax(0, 1fr) minmax(320px, 400px)`, khóa `overflow: hidden; min-width: 0; width: 100%` cho `.cart-panel` và mọi input/select bên trong. | ✅ **FIXED** |
| **4** | **Cung cấp mật khẩu nhân viên, mô tả phân quyền & setup Dashboard từng Role** | `admin/app.js` trước đó chặn `HOST` & `KITCHEN`, chưa chia Sidebar riêng cho `STAFF`, `HOST`, `KITCHEN`. | • [admin/app.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/admin/app.js): Thiết lập `ROLE_DASHBOARD_CONFIG` với Sidebar, màn hình mặc định và quyền riêng biệt cho cả 4 role `ADMIN`, `STAFF`, `HOST`, `KITCHEN` (bảng mật khẩu & phân quyền chi tiết ở Mục 1 & 2 bên trên). | ✅ **FIXED** |
| **5** | **Khách có điểm (VD: 46,000 điểm) nhưng Giỏ hàng vẫn hiện `0 điểm` & `MEMBER`** | `authController.login` chưa trả về `points`/`tier` và `menu.js` chỉ đọc `localStorage` cũ mà không gọi `/api/points/me`. | • [authController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/authController.js): Trả thêm `points`, `tier`, `membershipTier`, `totalSpent` khi đăng nhập.<br>• [customer/js/menu.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/menu.js): Tự gọi `/api/points/me` khi mở Thực đơn để cập nhật điểm & hạng thẻ thật mới nhất. | ✅ **FIXED** |
| **6** | **Lịch sử đơn hàng của khách hiện sai (hiện cả đơn người khác & giá toàn `0đ`)** | `setting.js` gọi `/api/orders` (tất cả đơn hệ thống) và đọc sai tên cột `order.total_amount` thay vì `order.finalPrice`. | • [customer/js/setting.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/setting.js): Đổi sang `GET /api/orders/my-orders`, hiển thị đúng `finalPrice ?? totalPrice`, số bàn, danh sách món và trạng thái thanh toán. | ✅ **FIXED** |
| **7** | **Lịch sử đặt bàn của khách hiện sai (hiện lịch người khác & `Chưa cập nhật`)** | `setting.js` gọi `/api/reservations` (tất cả lịch hệ thống) và đọc sai tên cột `booking_time` / `number_of_people`. | • [customer/js/setting.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/setting.js): Đổi sang `GET /api/reservations/my-reservations`, hiển thị đúng `reservationTime` (`vi-VN`), `numberOfGuests` người, số bàn và ghi chú. | ✅ **FIXED** |
| **8** | **Khách đạt 46,000 điểm vẫn bị kẹt hạng `MEMBER`, không được thăng hạng** | `pointController.getMyPoints` trước đó hardcode `rank: "MEMBER"`, `nextRank: "SILVER"`, `nextRankPoints: 500` và không tự cập nhật cột `tier` trong DB. | • [pointController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/pointController.js), [orderController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/orderController.js), [userController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/userController.js), [setting.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/setting.js): Thống nhất ngưỡng thăng hạng (**`MEMBER` < 10k → `SILVER` ≥ 10k (-3%) → `GOLD` ≥ 40k (-5%) → `VIP` ≥ 100k (-10%)**) và tự động thăng hạng + lưu DB ngay khi đủ điểm. | ✅ **FIXED** |


---

## Phần 4: Cập nhật bổ sung — 4 hạng mục UX Giỏ hàng, Phân quyền Voucher theo hạng, Lộ trình lên hạng & AI Dự báo Kho

| STT | Yêu cầu mới | Chi tiết đã triển khai | Tệp thay đổi | Kết quả kiểm thử |
|---|---|---|---|---|
| **1** | **Chỉnh lại Giỏ hàng gọn đẹp, dễ nhìn, không rối mắt** | Tái cấu trúc hoàn toàn khối `mountGuestOrderControls()`: gom thông tin Thành viên thành 1 thẻ gọn 1 dòng (`⭐ Tên • Hạng (-%)` + `Điểm khả dụng`), bỏ các badge bị gãy dòng, tách rõ từng khối: Hình thức & Bàn → Thành viên & Đổi điểm → Mã giảm giá → Ghi chú → Tóm tắt giá. | [menu.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/menu.js) | ✅ Gọn, cân đối, không tràn/gãy chữ |
| **2** | **Phân quyền Voucher đúng theo Hạng thẻ + Note rõ cho khách** | • **Backend**: Thêm `getVoucherTierRule()` & `isTierEligibleForVoucher()` — **`VIP10`** chỉ dành cho hạng **`VIP`** (≥ 100.000 điểm), **`SUSHI50K`** từ hạng **`SILVER`** trở lên (≥ 10.000 điểm), **`WELCOME20K`** cho **tất cả khách**. Chặn tuyệt đối ở cả `POST /api/ops/discount/preview` và `POST /api/orders`.<br>• **Frontend**: Tự động khóa (`🔒`) các mã chưa đủ hạng trong dropdown, hiển thị bảng note điều kiện hạng ngay dưới ô Voucher (`Đạt hạng` / `Cần VIP` / `Cần SILVER`) và tự gỡ mã nếu không đủ điều kiện. | [operationsController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/operationsController.js), [orderController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/orderController.js), [menu.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/menu.js) | ✅ Test live: Khách `GOLD` áp `VIP10` bị chặn (`400`), áp `SUSHI50K` thành công (`200`) |
| **3** | **Thêm bảng điều kiện điểm & lộ trình lên hạng ở mục Xem tích điểm** | Bổ sung lưới 4 thẻ lộ trình (`MEMBER` 0–9.999đ • `SILVER` ≥ 10.000đ • `GOLD` ≥ 40.000đ • `VIP` ≥ 100.000đ) kèm mức chi tiêu tương ứng, % giảm giá hóa đơn, quyền dùng Voucher riêng và tự highlight hạng hiện tại của khách. | [setting.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/setting.js) | ✅ Hiển thị rõ điều kiện & quyền lợi từng hạng |
| **4** | **Dự báo món ăn bán chạy ngày mai & Nhắc nhở kho bằng AI Gemini (thay công thức cứng +15%)** | • Thêm endpoint `POST /api/chatbot/admin-forecast` (yêu cầu đăng nhập `ADMIN` / `STAFF`) sử dụng **Google Gemini (`gemini-3.5-flash-lite`)** đọc dữ liệu thật từ MySQL: lịch sử bán hàng, tồn món hiện tại, nguyên liệu tồn thấp, lô hàng sắp hết hạn (FEFO ≤ 5 ngày), thứ của ngày mai, lịch đặt bàn ngày mai và **ô nhập bối cảnh thực tế** (thời tiết, tiệc đoàn, cuối tuần...).<br>• Nâng cấp giao diện trong mục **Báo cáo Doanh thu, P&L & Dự báo** của Admin để quản lý nhập bối cảnh và bấm **"Dự báo bằng AI Gemini"** bất cứ lúc nào. | [chatbotController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/chatbotController.js), [chatbotRoutes.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/routes/chatbotRoutes.js), [app.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/admin/app.js) | ✅ Test live `200 OK` (`provider: "gemini"`), tự động phân tích thời tiết mưa + đoàn 15 khách & nhắc kho chuẩn bị chi tiết |
| **Bonus** | **Sửa lỗi MySQL `ER_TOO_MANY_KEYS` khi khởi động lại server nhiều lần** | Chuyển `sequelize.sync({ alter: true })` sang `sequelize.sync()` để tránh Sequelize tạo trùng index `UNIQUE` quá giới hạn 64 keys của MySQL. | [server.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/server.js) | ✅ Server khởi động ổn định trên port `3000` |


---

## Phần 5: Tinh chỉnh UX Giỏ hàng, Tỉ lệ tích điểm 1% & Tự động cập nhật Dashboard Admin

| STT | Yêu cầu | Chi tiết đã triển khai | Tệp thay đổi | Trạng thái |
|---|---|---|---|---|
| **1** | **Bỏ khung note điều kiện Voucher dài ngoài giỏ hàng** | Ẩn hoàn toàn khung `#voucherRulesNote` bên dưới ô Voucher cho giỏ hàng gọn mắt. Điều kiện hạng hiển thị trực tiếp trong danh sách chọn (`🔒 VIP10 (-10%) • Chỉ hạng VIP` bị khóa không bấm được) hoặc báo lỗi rõ khi nhập mã thủ công không đủ điều kiện. | [menu.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/menu.js) | ✅ **DONE** |
| **2** | **Giảm tỉ lệ tích điểm xuống mức hợp lý (`1%`)** | Giảm tỉ lệ tích điểm từ `+5%` xuống **`+1%` giá trị hóa đơn** (`1 điểm = 1đ`, VD: đơn `100.000đ` tích `1.000 điểm`), đồng bộ mốc chi tiêu lên hạng (`SILVER` ≥ 1tr, `GOLD` ≥ 4tr, `VIP` ≥ 10tr) trên toàn bộ Backend, Giỏ hàng, Trang Tích điểm và Chatbot AI. | [orderController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/orderController.js), [pointController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/pointController.js), [chatbotController.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/controllers/chatbotController.js), [menu.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/menu.js), [setting.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/customer/js/setting.js) | ✅ **DONE** |
| **3** | **Dashboard Admin tự động cập nhật liên tục (không cần F5)** | Bổ sung cơ chế tự đồng bộ ngầm mỗi **8 giây** (`startAdminAutoRefresh`) cho toàn bộ dữ liệu Dashboard (`reservations`, `orders`, `tables`, `payments`, `reviews`, `stats`...). Tự tạm dừng khi đang mở modal hoặc đang gõ form để không làm mất thao tác, hiển thị trạng thái **🟢 Live** trên topbar và tự bật toast thông báo ngay khi có **đặt bàn mới / đơn hàng mới / đánh giá mới**. | [app.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/admin/app.js) | ✅ **DONE** |
