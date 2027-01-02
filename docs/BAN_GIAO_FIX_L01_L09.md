# BÁO CÁO BÀN GIAO KHẮC PHỤC LỖI HỆ THỐNG (L01 – L09 & AUDIT BỔ SUNG)

**Dự án:** HKDN-2026 – FutureSuShi (AppDatMon)  
**Nhánh Git:** `Lminh`  
**Trạng thái kiểm thử:**
- **Kiểm tra cú pháp JS:** 87/87 tệp (`backend/src`, `admin`, `customer/js`) — **0 lỗi**
- **Unit & Integration Test (`npm test`):** **20/20 suites — 260/260 tests PASS (100%)**
- **Live End-to-End API Test (MySQL thật):** **30/30 kịch bản PASS (0 lỗi, đã dọn sạch dữ liệu test)**

---

## 1. Tổng hợp khắc phục Bảng 4.5 (L01 – L09)

| Mã | Vấn đề gốc | Cách khắc phục đã triển khai | Tệp chính liên quan | Kết quả kiểm thử |
|---|---|---|---|---|
| **L01** | Bếp hủy 1 món không tính lại `vatAmount` & `finalPrice` (VD: đơn 600k hủy món 450k bị tính 198k thay vì 162k). | `cancelOrderItemFromKitchen` tự tính lại `nextTotalPrice`, `nextDiscount`, `nextVatAmount = round(taxable * 8%)`, `nextFinalPrice` (và reset về `0` khi hủy hết món). Đồng thời `payOrder`, `payAllOrdersByTable`, `payosController.createPaymentLink` đều tự động tính lại VAT 8% từ giá trị thực tế hiện hành. | `backend/src/controllers/orderController.js`, `backend/src/controllers/payosController.js` | **PASS** (Unit `WB-ORD-L01` + E2E MySQL: 600k − 450k = 150k, VAT = 12k, tổng = **162.000₫**). |
| **L02** | `POST /api/ops/delivery/order` không cần đăng nhập và đánh dấu `paymentStatus = 'PAID'` + tạo `Payment: SUCCESS` ngay lập tức (lỗ hổng tạo đơn đã trả giả). | Chuyển route sang `verifyToken` (bắt buộc đăng nhập, khách chưa đăng nhập nhận `401`). Tạo đơn giao hàng với `status = 'PENDING'`, `paymentStatus = 'UNPAID'`, `OrderItem.status = 'PENDING_APPROVAL'`, **không** tạo bản ghi `Payment` giả, chỉ chuyển `PAID` khi PayOS Webhook hoặc Thu ngân xác nhận. Thêm API `GET /api/ops/delivery/my-orders/:id/payment-status` và `POST /api/ops/delivery/my-orders/:id/payment-qr` (kiểm tra đúng chủ đơn). | `backend/src/routes/operationsRoutes.js`, `backend/src/controllers/operationsController.js` | **PASS** (Guest → `401`; User đăng nhập → `201` `PENDING`/`UNPAID`, 0 bản ghi `Payment` giả). |
| **L03** | Chức năng Đổi mật khẩu trên trang Cài đặt gọi `PUT /api/auth/change-password` nhưng server trả 404. | Bổ sung route `PUT /api/auth/change-password` (`verifyToken`) và controller `authController.changePassword`: kiểm tra mật khẩu hiện tại bằng `bcrypt.compare`, kiểm tra độ dài mật khẩu mới ≥ 6 ký tự và khác mật khẩu cũ, hash mới và lưu CSDL. | `backend/src/routes/authRoutes.js`, `backend/src/controllers/authController.js` | **PASS** (Unit `WB-AUTH-PW-01..03` + E2E: sai mật khẩu → `400`, đúng → `200` & đăng nhập được bằng mật khẩu mới). |
| **L04** | Danh mục, món ăn, tài khoản chấp nhận dữ liệu không hợp lệ hoặc trả mã `500` khi gặp lỗi validate / khóa ngoại (FK). | Chuẩn hóa validate nghiêm ngặt đầu vào (ID nguyên dương, tên, giá ≥ 0, tồn kho nguyên ≥ 0, email/SĐT regex, whitelist `role`/`status`, kiểm tra `category_id` tồn tại) và chặn xóa bản ghi còn ràng buộc khóa ngoại (trả `400` kèm thông báo tiếng Việt rõ ràng thay vì `500`). | `backend/src/controllers/categoryController.js`, `backend/src/controllers/productController.js`, `backend/src/controllers/userController.js`, `backend/src/controllers/authController.js` | **PASS** (Unit + E2E: 0 phản hồi `500` với dữ liệu lỗi & xóa danh mục đang có món trả `400`). |
| **L05** | Trang Tổng quan Admin có số tăng trưởng cố định (`+15.4%`, `+8.2%`, `+12%`), tỷ lệ khách quay lại cứng (`68%`), biểu đồ CSS tĩnh, ô "Đơn hàng hoàn thành" đếm cả đơn chưa xong & đếm cả nhân viên vào "Khách hàng". | Viết lại `renderOverview()` tính 100% từ dữ liệu thật: chỉ đếm đơn `COMPLETED` (và hiển thị tổng đơn + tỷ lệ hủy), chỉ đếm user vai trò `CUSTOMER`, tính tỷ lệ khách quay lại thật (`>= 2` đơn), tính % tăng trưởng 7 ngày gần nhất so với 7 ngày trước đó, vẽ biểu đồ doanh thu thực tế 7 ngày gần nhất. | `admin/app.js`, `admin/index.html` | **PASS** (Đã kiểm tra hiển thị & cú pháp). |
| **L06** | Jest cấu hình trùng (`package.json` + `jest.config.js`), thiếu `supertest`, nhiều file `whitebox-tests/Table_Point/**` sai đường dẫn `require`, kỳ vọng test lỗi thời nên không chạy được `npm test`. | Xóa block `"jest"` trùng trong `backend/package.json`, thống nhất `backend/jest.config.js`, cài `supertest`, sửa toàn bộ đường dẫn `require` trong 8 file `whitebox-tests/Table_Point/**`, cập nhật các bộ test theo nghiệp vụ hiện hành (VAT 8%, tích điểm 1%, `CASH` kiểm tra `cashGiven`, khung giờ 08:00–21:00, ngày tương lai động), bổ sung `backend/tests/auditFixes.test.js`. | `backend/package.json`, `backend/jest.config.js`, `backend/tests/**`, `backend/whitebox-tests/**`, `backend/bva-tests/**`, `backend/stateTransition-tests/**` | **PASS** (`npm test`: **20/20 suites, 260/260 tests PASS**). |
| **L07** | Giỏ hàng (`carts`/`cart_items`) và lịch sử giao dịch kho (`inventory_transactions`) chưa ghi CSDL; `backend/create_db.sql` lệch schema Sequelize models. | - Thêm `cartController.js` + `cartRoutes.js` (`GET/PUT/DELETE /api/cart`) đồng bộ giỏ hàng vào `carts` & `cart_items` (tự xóa khi đặt đơn thành công).<br>- Thêm `recordInventoryTx()` ghi `InventoryTransaction` (`IN`/`OUT`) khi nhập kho Barcode, xuất kho FEFO theo đơn hàng, điều chỉnh tồn kho & cập nhật lô; thêm API `GET /api/ops/inventory/transactions` và bảng **Lịch sử Giao dịch Kho** trong Admin.<br>- Đồng bộ lại `backend/create_db.sql` khớp 1-1 với toàn bộ Sequelize models (`vouchers.minTier`, `vouchers.isSecret`, `orders.customerPhone`, `order_items.roundNumber` & ENUM trạng thái mới, `inventory_transactions`, bỏ bảng thừa `recipe_items`). | `backend/src/controllers/cartController.js`, `backend/src/routes/cartRoutes.js`, `backend/src/controllers/operationsController.js`, `backend/src/app.js`, `backend/create_db.sql`, `admin/app.js` | **PASS** (Unit + E2E xác nhận ghi/đọc thật bảng `carts`, `cart_items`, `inventory_transactions`). |
| **L08** | Chưa có URL triển khai công khai, chưa có hồ sơ thử PayOS thật, HTTPS LAN dùng chứng chỉ tự ký. | Hỗ trợ biến môi trường `PUBLIC_BASE_URL` trong `/api/system/network-info` và `payosController.js` (trả về URL công khai ưu tiên khi đã deploy/tunnel thay vì IP LAN nội bộ), đồng thời bổ sung quy trình triển khai HTTPS công khai & kiểm thử PayOS thật ở **Mục 3** bên dưới. | `backend/src/app.js`, `backend/src/controllers/payosController.js`, tài liệu này | **PASS** (`/api/system/network-info` đã trả `publicBaseUrl`). |
| **L09** | Giao hàng (`DELIVERY`) mới chỉ có API backend, chưa có giao diện cho khách hàng. | Xây dựng hoàn chỉnh trang **`customer/delivery.html`** + **`customer/js/delivery.js`**: cổng yêu cầu đăng nhập (L02), khôi phục & đồng bộ giỏ hàng qua `/api/cart` (L07), tìm/lọc món, chọn/nhập Voucher (gồm mã bí mật), hiển thị chi tiết Tạm tính / Ưu đãi hạng / VAT 8% / Điểm dự kiến, nhập địa chỉ + SĐT nhận hàng, mở Modal Thanh toán QR (VietQR / PayOS) tự động polling trạng thái thanh toán, mục **Đơn Giao Hàng Của Tôi**; gắn link `Giao hàng` trên Header desktop, thanh nhanh mobile và banner Thực đơn; cập nhật badge `🛵 Giao hàng` đồng bộ trên **Admin**, **Thu ngân (`staff.js`)**, **Bếp KDS (`kitchen.js`)** và **Lịch sử đơn khách (`setting.js`)**. | `customer/delivery.html`, `customer/js/delivery.js`, `customer/header.html`, `customer/menu.html`, `customer/js/setting.js`, `admin/js/views/ordersView.js`, `admin/staff.js`, `admin/kitchen.js` | **PASS** (HTTP `200`, E2E đặt đơn + lấy QR + kiểm tra trạng thái thành công). |

---

## 2. Các lỗi bổ sung chủ động phát hiện và khắc phục

Trong quá trình rà soát toàn diện mã nguồn backend, admin và customer, đã phát hiện và xử lý thêm **10 lỗi thực tế**:

1. **Tài khoản bị khóa (`BLOCKED` / `INACTIVE`) vẫn đăng nhập được (`authController.login`)**: Đã chặn đăng nhập và trả `403 Forbidden` kèm thông báo tài khoản đã bị khóa/tạm ngưng.
2. **Lộ chuỗi hash mật khẩu trong phản hồi `PUT /api/users/profile` (`userController.updateProfile`)**: Đã loại bỏ trường `password` khỏi đối tượng trả về.
3. **Lỗ hổng RBAC / gán nhầm `effectiveRole` khi `STAFF` cập nhật khách (`userController.updateUser`)**: Khi `STAFF` gửi kèm trường `role` không được phép, trước đây code dùng `req.body.role` làm `effectiveRole` khiến logic kiểm tra bị sai; đã cố định `effectiveRole` theo `user.role` nếu người gọi không phải `ADMIN`.
4. **Lộ danh bạ khách qua tìm kiếm SĐT gần đúng công khai (`operationsController.lookupMemberByPhone`)**: Chuyển từ `Op.like %phone%` sang khớp chính xác SĐT + kiểm tra định dạng regex (`0`/`+84`), tránh bị dò quét dữ liệu khách hàng.
5. **Rò rỉ Sequelize Transaction khi return sớm (`orderController.js`)**: Bổ sung `await t.rollback()` trước các lệnh `return` sớm trong `createOrder` và `payAllOrdersByTable`.
6. **`payAllOrdersByTable` thiếu cập nhật `OrderItem -> SERVED` và chưa tính lại VAT 8% (`orderController.js`)**: Đã đồng bộ hoàn tất `OrderItem -> SERVED` (dọn sạch KDS) và tính lại VAT 8% chuẩn trước khi lưu `Payment`.
7. **`Payment.amount` trong `payOrder` lấy giá trị cũ nếu model chưa sync**: Đã dùng trực tiếp `requiredAmount` vừa tính lại sau khi áp Voucher & VAT 8%.
8. **Tab lọc Đặt bàn trên Admin (`filter-reservation`) chưa gắn sự kiện click (`admin/app.js`)**: Đã nối đầy đủ click handler và truyền trạng thái lọc vào `renderReservationsGrid`.
9. **Khách hàng xem "Đánh giá của tôi" có thể bị thiếu nếu tổng số đánh giá > 10 (`customer/js/setting.js`)**: Đổi `api("/api/reviews")` thành `api("/api/reviews?page=1&limit=200")`.
10. **Lỗi font tiếng Việt & thư viện CDN chưa ghim phiên bản (`customer/index.html`, `menu.html`, `order.html`)**: Đổi font trang chủ từ `Poppins` sang `Be Vietnam Pro` đồng bộ tiếng Việt, ghim phiên bản `html5-qrcode@2.3.8`, và đồng bộ giỏ hàng trang gọi món tại bàn (`customer/js/menu.js`) lên `/api/cart`.

---

## 3. Hướng dẫn triển khai công khai HTTPS & kiểm thử PayOS thật (L08)

Để khắc phục hoàn toàn cảnh báo chứng chỉ tự ký khi truy cập trên điện thoại và nhận Webhook PayOS thật:

### Cách 1: Dùng Cloudflare Tunnel miễn phí (nhanh nhất để demo & test PayOS ngay trên máy cá nhân)
1. Cài `cloudflared` (Windows):
   ```powershell
   winget install --id Cloudflare.cloudflared
   ```
2. Chạy server backend ở cổng `3000`:
   ```powershell
   cd backend
   node server.js
   ```
3. Mở terminal khác và tạo đường hầm HTTPS có chứng chỉ SSL tin cậy tự động:
   ```powershell
   cloudflared tunnel --url http://localhost:3000
   ```
4. Sao chép đường dẫn `https://<ten-ngau-nhien>.trycloudflare.com`, dán vào `backend/.env`:
   ```env
   PUBLIC_BASE_URL=https://<ten-ngau-nhien>.trycloudflare.com
   ```
   Khởi động lại `node server.js`. Từ lúc này `/api/system/network-info`, mã QR bàn và `returnUrl`/`cancelUrl` của PayOS đều dùng URL HTTPS hợp lệ (không bị cảnh báo "Không an toàn", bật camera quét QR trên mọi điện thoại iOS/Android).

### Cách 2: Triển khai lâu dài (Domain cố định + HTTPS chuẩn)
- Deploy `backend/` (phục vụ luôn `customer/` và `admin/`) lên **Render**, **Railway**, hoặc **VPS (Nginx + Let's Encrypt Certbot)** kết nối MySQL (Aiven / Railway MySQL / VPS MySQL).
- Cấu hình biến môi trường trên server: `PUBLIC_BASE_URL=https://ten-mien-cua-ban.com`, `JWT_SECRET`, `DB_*`, `GEMINI_API_KEY`, `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`.

### Quy trình lập hồ sơ kiểm thử giao dịch PayOS thật
1. Trong `backend/.env`, đổi `QR_PAYMENT_PROVIDER=PAYOS` (hoặc xóa dòng `QR_PAYMENT_PROVIDER=VIETQR`) và cấu hình đúng cặp key PayOS còn hạn.
2. Vào **PayOS Dashboard → Kênh thanh toán → Cấu hình Webhook**, nhập:
   ```text
   https://<PUBLIC_BASE_URL>/api/payos/webhook
   ```
   Bấm **Lưu & Xác thực Webhook** (endpoint `POST /api/payos/webhook` đã sẵn sàng trả `200 OK`).
3. Tạo 1 đơn hàng/giao hàng thử với giá trị tối thiểu **2.000₫** (mức tối thiểu của PayOS), quét mã QR thanh toán thật trên app ngân hàng.
4. Xác minh tự động:
   - Log server nhận `[WEBHOOK TỪ PAYOS]` mã `code: "00"`.
   - Bảng `orders` tự đổi `paymentStatus = 'PAID'`, `status = 'COMPLETED'`, `paymentMethod = 'PAYOS'`.
   - Bảng `payments` ghi bản ghi `transactionCode = 'PAYOS-<orderCode>'`, `status = 'SUCCESS'`.
   - Khách nhận điểm thưởng `+1%`, bàn (nếu ăn tại quán) tự chuyển `CLEANING` và hiển thị thông báo trên màn hình khách.
   - Chụp ảnh màn hình biên lai chuyển khoản + trạng thái đơn trên Admin + log Webhook để lưu vào **Hồ sơ kiểm thử PayOS**.
