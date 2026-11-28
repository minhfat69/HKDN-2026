# 📋 BẢNG THEO DÕI & NGHIỆM THU SỬA LỖI (QA TEST TRACKER)

> Chi tiết kỹ thuật về nguyên nhân và giải pháp sửa lỗi được lưu tại [NHAT_KY_HE_THONG_VA_GHI_NHO_SUA_LOI.md](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/docs/NHAT_KY_HE_THONG_VA_GHI_NHO_SUA_LOI.md).

## Đợt 4 — 6 Lỗi Bảo mật API, Thanh toán Tiền mặt & Validate Đặt bàn do nhóm test phát hiện (6/6 ✅)

| Tick | Mã | Hạng mục / Lỗi phát hiện | File đã sửa & Giải pháp | Kết quả |
| :---: | :---: | :--- | :--- | :---: |
| `[x]` | **QA-17** | **BUG-01 (Đặt bàn - Bảo mật)**: Hủy/xác nhận đặt bàn qua API không cần đăng nhập | `backend/src/routes/reservationRoutes.js`, `backend/src/controllers/reservationController.js`: Gắn `verifyToken` & `isHostOrStaffOrAdmin` cho `confirm`/`status`/`check-in`; gắn `verifyToken` + kiểm tra chính chủ hoặc nhân viên cho `cancel` (trả `401`/`403` nếu không hợp lệ). | ✅ **PASS** |
| `[x]` | **QA-18** | **BUG-02 (Đánh giá - Bảo mật & Validate)**: Gửi đánh giá nội dung rỗng (`""`) & Xóa đánh giá không cần quyền Admin | `backend/src/routes/reviewRoutes.js`, `backend/src/controllers/reviewController.js`: Bắt buộc `content` không rỗng (>= 2 ký tự), thêm rate-limit chống spam (`429`), gắn `verifyToken + isAdmin` cho `DELETE /api/reviews/:id` và `isStaffOrAdmin` cho `reply`/`status`. | ✅ **PASS** |
| `[x]` | **QA-19** | **BUG-01 (Thanh toán tiền mặt)**: Khách đưa thiếu tiền vẫn thanh toán thành công | `admin/app.js`, `admin/staff.js`, `backend/src/controllers/orderController.js`: Kiểm tra `cashGiven >= finalPrice` ở cả Frontend & Backend, báo rõ số tiền còn thiếu và giữ nguyên trạng thái `UNPAID`. | ✅ **PASS** |
| `[x]` | **QA-20** | **BUG-02 (Thanh toán tiền mặt)**: Bỏ trống tiền khách đưa vẫn thanh toán thành công | `admin/app.js`, `admin/staff.js`, `backend/src/controllers/orderController.js`: Chặn thanh toán tiền mặt khi bỏ trống hoặc không hợp lệ ở cả Frontend & Backend (trả `400`). | ✅ **PASS** |
| `[x]` | **QA-21** | **BUG-01 (Đặt bàn - Trùng bàn)**: Hai khách đặt cùng khung giờ vẫn bị xếp chung Bàn 1 | `backend/src/controllers/reservationController.js`: Bổ sung trạng thái `PENDING` vào danh sách kiểm tra trùng lịch (`['PENDING', 'CONFIRMED', 'CHECKED_IN']`), tự động xếp bàn trống khác hoặc báo hết bàn. | ✅ **PASS** |
| `[x]` | **QA-22** | **BUG-02 (Đặt bàn - Validate)**: Nhận số khách âm (`-5`), giờ quá khứ (`01/01/2020`), SĐT sai (`"abc"`) | `backend/src/controllers/reservationController.js`: Validate chặt `guestName`, `guestPhone` (regex SĐT), `numberOfGuests` (nguyên 1–50), và `reservationTime` (phải ở tương lai), trả `400` kèm thông báo cụ thể. | ✅ **PASS** |

## Đợt 3 — 4 Hạng mục đã sửa & kiểm thử thành công (4/4 ✅)

| Tick | Mã | Hạng mục / Chức năng | Giải pháp đã thực hiện | Kết quả |
| :---: | :---: | :--- | :--- | :---: |
| `[x]` | **QA-13** | **1. Trang Khách khu Thực đơn: Chỉ mở Voucher có sẵn khi đơn đạt yêu cầu, KHÔNG cho khách tự gán Thành viên VIP** | Gỡ bỏ ô tự tìm/chọn nhanh tài khoản VIP người khác khỏi giỏ hàng trang Khách (`customer/js/menu.js`); tự động kiểm tra tổng tiền đơn hàng với `minOrderValue` để mở khóa hoặc khóa (`🔒 thiếu ...đ`) từng Voucher có sẵn. | ✅ **PASS** |
| `[x]` | **QA-14** | **2. Ở Kho Barcode thêm phần trượt Slide để xem Định lượng Công thức Món ăn** | Chuyển 2 bảng Kho Barcode (FEFO) và Định lượng Công thức (Recipe) trong `admin/app.js` thành Slider trượt ngang (`#inventoryHorizontalSlider`) kèm 2 nút bấm chuyển nhanh **⬅️ Slide 1** và **Slide 2 ➡️** mà không cần zoom trình duyệt. | ✅ **PASS** |
| `[x]` | **QA-15** | **3. Quản lý bàn gọi món: Chống chồng đơn & Search gần đúng Tên/SĐT cập nhật các trường xung quanh** | Tự động gộp món và cập nhật thông tin Khách hàng (Vãng lai <-> Thành viên VIP) vào đơn đang mở của bàn tại `orderController.js` (không tạo đơn chồng); hiển thị danh sách gợi ý nổi `#posMemberSuggestList` khi gõ gần đúng Tên/SĐT và tự động điền toàn bộ các trường xung quanh khi click chọn. | ✅ **PASS** |
| `[x]` | **QA-16** | **4. Gộp Kitchen vào Dashboard Admin & Báo hủy món khách đột xuất ngay tại khu vực chế biến** | Tích hợp mục **🔥 Bếp KDS & Chế biến (`kitchen`)** vào Sidebar trang Admin chính (`admin/app.js`), thêm API `PUT /api/orders/:id/items/:itemId/cancel` và nút **"🚫 Hủy món"** trên từng món ăn để Bếp báo hủy món đột xuất, tự động khóa món trên Menu, ghi Log ca thu ngân và tính lại tiền đơn. | ✅ **PASS** |

## Đợt 2 — 7 Hạng mục đã sửa & kiểm thử thành công (7/7 ✅)

| Tick | Mã | Hạng mục / Chức năng | Kết quả |
| :---: | :---: | :--- | :---: |
| `[x]` | **QA-06** | Search khách hàng thành viên tích điểm & sửa lỗi mất focus con trỏ | ✅ **PASS** |
| `[x]` | **QA-07** | Thêm Log vào Ca thu ngân & Hủy đơn (`Shift.note` & Bảng Nhật ký Ca / Void Logs) | ✅ **PASS** |
| `[x]` | **QA-08** | Quản lý bàn đồng bộ đặt bàn (Thành viên vs Khách vãng lai theo SĐT) | ✅ **PASS** |
| `[x]` | **QA-09** | Quản lý kho & Xem số lượng tồn kho ngay trong Dashboard Admin (`overview` & `inventory`) | ✅ **PASS** |
| `[x]` | **QA-10** | Fix lỗi `Cannot PUT /api/reviews/9/reply` khi phản hồi đánh giá | ✅ **PASS** |
| `[x]` | **QA-11** | Chỉnh lại Front UI/UX trang Khách (`customer/`) cho đẹp và đều | ✅ **PASS** |
| `[x]` | **QA-12** | Rà soát toàn bộ chức năng & Tạo file `.md` ghi nhớ hệ thống | ✅ **PASS** |

## Đợt 1 — 5 Hạng mục đã sửa & kiểm thử thành công (5/5 ✅)

| Tick | Mã | Hạng mục / Chức năng | Kết quả |
| :---: | :---: | :--- | :---: |
| `[x]` | **QA-01** | Gộp toàn bộ trang ERP vào trực tiếp Sidebar trang Admin chính (`admin/index.html`) | ✅ **PASS** |
| `[x]` | **QA-02** | Sửa lỗi Lễ tân (Host / Admin / Staff) khi nhấn Check-in bàn cho khách (đã tích chọn bàn) | ✅ **PASS** |
| `[x]` | **QA-03** | Phần Gọi món chọn được Member (tích điểm, giảm giá hạng thẻ) hay Khách vãng lai & áp dụng Voucher | ✅ **PASS** |
| `[x]` | **QA-04** | Thêm chức năng Nhà hàng Reply (Phản hồi) đánh giá của khách hàng | ✅ **PASS** |
| `[x]` | **QA-05** | Chuẩn hóa Front UI/UX đều lại Layout các trang Thực đơn, Đánh giá, Lễ tân | ✅ **PASS** |
