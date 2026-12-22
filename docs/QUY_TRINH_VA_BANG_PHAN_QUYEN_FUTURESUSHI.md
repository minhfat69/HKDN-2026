# QUY TRÌNH VẬN HÀNH & BẢNG PHÂN QUYỀN CHI TIẾT — FUTURESUSHI (HKDN-2026)

> **Mục tiêu:** Chốt toàn bộ luồng nghiệp vụ (End-to-End Flow), vòng đời trạng thái và ma trận phân quyền rạch ròi giữa các vai trò **trước khi tiến hành lập trình lại**.

---

## 1. Sơ đồ Luồng hoạt động tổng thể (End-to-End Flow)

```mermaid
flowchart TD
    %% KHACH HANG
    subgraph KH["1. KHÁCH HÀNG (CUSTOMER)"]
        C1["Xem Thực đơn tĩnh (menu.html)\nChỉ xem món & giá, không gọi món tự do"]
        C2["Đặt bàn trực tuyến (booking.html)\nChọn ngày, giờ, số khách & bàn trống"]
        C3{"Bàn chọn có bị trùng giờ?"}
        C4["Hệ thống báo trùng + gợi ý các bàn trống khác\nKhách tự chọn lại bàn"]
        C5["Tạo lịch đặt bàn: PENDING\n(Có nút Hủy bàn + chọn lý do)"]
        C6["Đến quán & Quét mã QR tại bàn bằng điện thoại\nMở thẳng order.html?qr=TABLE_X"]
        C7["Gọi món trực tiếp cho đúng Bàn #X\nÁp dụng Hạng thẻ / Điểm / Voucher"]
        C8["Yêu cầu thanh toán / Ăn xong"]
    end

    %% LE TAN / PHUC VU
    subgraph LT["2. LỄ TÂN / PHỤC VỤ (HOST)"]
        H1["Nhận lịch đặt bàn mới (PENDING)"]
        H2["Bấm DUYỆT -> CONFIRMED\nBàn chuyển trạng thái: ĐẶT TRƯỚC (BOOKED)"]
        H3["Khách đến -> Bấm NHẬN BÀN (Check-in)\nĐặt bàn: CHECKED_IN | Bàn: ĐANG ĂN (OCCUPIED)"]
        H4["Hỗ trợ GỌI MÓN HỘ tại bàn\n(nếu khách không quét được QR)"]
        H5["Nhận thông báo: BÀN CẦN DỌN (CLEANING)"]
        H6["Dọn dẹp xong -> Bấm ĐÃ DỌN XONG\nBàn trở về TRỐNG (AVAILABLE)"]
    end

    %% BEP KDS
    subgraph BP["3. BẾP (KITCHEN - KDS)"]
        K1["Nhận đơn mới từ bàn (PENDING)"]
        K2["Bấm BẮT ĐẦU NẤU -> PREPARING"]
        K3["Nấu xong -> Bấm HOÀN THÀNH MÓN (READY)\nHoặc báo hết món / hủy món"]
    end

    %% THU NGAN
    subgraph TN["4. THU NGÂN (STAFF / CASHIER)"]
        S1["Nhận thông báo: Món READY / Khách gọi thanh toán"]
        S2["Mở Modal Thu tiền tại chỗ\n(Tiền mặt: bắt buộc nhập tiền khách đưa >= tổng tiền\nhoặc PayOS / Chuyển khoản)"]
        S3["Xác nhận ĐÃ THU TIỀN\nĐơn: COMPLETED + PAID | Cộng +1% điểm tích lũy\nBàn tự chuyển -> CẦN DỌN (CLEANING)"]
        S4["Quản lý Ca thu ngân (Mở/Đóng ca) & Hủy món mã PIN"]
    end

    %% ADMIN
    subgraph AD["5. QUẢN TRỊ VIÊN (ADMIN)"]
        A1["Quản lý Thực đơn, Danh mục, Bàn ăn & In mã QR"]
        A2["Quản lý Kho nguyên liệu (FEFO), Công thức & Voucher"]
        A3["Quản lý Tài khoản & Phân quyền nhân sự"]
        A4["Xem Doanh thu, Lợi nhuận P&L, Dự báo AI Gemini\n& Tiếp nhận Liên hệ / Đánh giá khách hàng"]
    end

    C1 -->|"Muốn đặt trước"| C2
    C1 -->|"Đang ngồi tại bàn"| C6
    C2 --> C3
    C3 -->|"Có (Trùng giờ)"| C4 --> C2
    C3 -->|"Không (Trống)"| C5 --> H1
    H1 --> H2 --> H3
    H3 --> C6
    H3 -->|"Khách không quét được QR"| H4 --> K1
    C6 --> C7 --> K1
    K1 --> K2 --> K3 --> S1
    C8 --> S1
    S1 --> S2 --> S3 --> H5 --> H6
```

---

## 2. Sơ đồ Tương tác theo trình tự thời gian (Sequence Diagram)

```mermaid
sequenceDiagram
    actor Guest as Khách hàng
    participant Web as Hệ thống Web/API
    actor Host as Lễ tân / Phục vụ (HOST)
    actor Kitchen as Bếp (KITCHEN)
    actor Cashier as Thu ngân (STAFF)

    Guest->>Web: Đặt bàn (chọn giờ, số khách, bàn mong muốn)
    alt Bàn bị trùng giờ
        Web-->>Guest: Báo trùng + Gợi ý danh sách bàn còn trống
        Guest->>Web: Chọn lại bàn trống & xác nhận
    end
    Web->>Host: Thông báo có lịch đặt bàn mới (PENDING)
    Host->>Web: Bấm "Duyệt" (CONFIRMED)
    Web-->>Web: Cập nhật đúng bàn -> BOOKED (Đặt trước)

    Note over Guest,Host: Khách đến quán trong vòng 30 phút tính từ giờ hẹn dùng bữa
    Host->>Web: Bấm "Nhận bàn" (Check-in)
    Web-->>Web: Đặt bàn -> CHECKED_IN, Bàn -> OCCUPIED (Đang ăn)

    alt Khách tự quét QR tại bàn
        Guest->>Web: Quét QR -> Mở thẳng order.html?qr=TABLE_X
        Guest->>Web: Chọn món & Gửi đơn
    else Khách không quét được QR
        Host->>Web: Bấm "Gọi món hộ" cho Bàn #X & Gửi đơn
    end

    Web->>Kitchen: Đẩy đơn mới xuống màn hình Bếp KDS (PENDING)
    Kitchen->>Web: Bắt đầu nấu (PREPARING) -> Nấu xong (READY)
    Web->>Cashier: Thông báo Đơn #X đã chế biến xong (READY)

    Guest->>Cashier: Yêu cầu thanh toán (hoặc Thu ngân chủ động thu tiền)
    Cashier->>Web: Nhập tiền khách đưa (Tiền mặt) hoặc xác nhận PayOS/CK
    Web-->>Web: Đơn -> COMPLETED & PAID | Cộng +1% điểm | Bàn -> CLEANING
    Web->>Host: Thông báo Bàn #X CẦN DỌN (CLEANING)
    Host->>Web: Dọn xong -> Bấm "Đã dọn xong" (AVAILABLE)
```

---

## 3. Vòng đời Trạng thái Bàn & Lịch Đặt Bàn

### 3.1. Vòng đời 4 trạng thái Bàn ăn (`restaurant_tables.status`)

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE: Trống (Sẵn sàng đón khách)
    AVAILABLE --> BOOKED: Lễ tân bấm DUYỆT lịch đặt bàn
    BOOKED --> AVAILABLE: Khách / Lễ tân HỦY đặt bàn hoặc quá hạn 30 phút
    BOOKED --> OCCUPIED: Lễ tân bấm NHẬN BÀN (Check-in)
    AVAILABLE --> OCCUPIED: Khách vãng lai vào ngồi & Lễ tân xếp bàn
    OCCUPIED --> CLEANING: Thu ngân xác nhận THANH TOÁN xong
    CLEANING --> AVAILABLE: Lễ tân/Phục vụ dọn xong -> bấm ĐÃ DỌN XONG
```

### 3.2. Phân tách rạch ròi nút "Duyệt" và nút "Nhận bàn"

| Trạng thái Đặt bàn | Nút thao tác khả dụng | Hệ quả khi bấm | Trạng thái Bàn tương ứng |
|---|---|---|---|
| `PENDING` (Chờ duyệt) | **Duyệt** \| **Hủy** *(Ẩn nút Nhận bàn)* | Chuyển đặt bàn sang `CONFIRMED` | Chuyển đúng bàn khách chọn sang **`BOOKED` (Đặt trước)** |
| `CONFIRMED` (Đã duyệt) | **Nhận bàn (Check-in)** \| **Hủy** | Chuyển đặt bàn sang `CHECKED_IN` | Chuyển đúng bàn đó sang **`OCCUPIED` (Đang ăn)** |
| `CHECKED_IN` (Đang ngồi) | **Gọi món hộ** *(tại bàn)* | Không cho đổi bàn tùy tiện; kết thúc khi thanh toán xong | **`OCCUPIED` (Đang ăn)** → **`CLEANING` (Cần dọn)** sau khi thanh toán |
| `CANCELLED` / `EXPIRED` | Chỉ xem lịch sử + lý do hủy | Giải phóng bàn nếu bàn đang `BOOKED` cho lịch này | Trở về **`AVAILABLE` (Trống)** |

> **Quy tắc bất di bất dịch:**
> - **KHÔNG** cho phép Admin/Lễ tân tự ý đổi sang bàn khác khi bấm Duyệt hoặc Nhận bàn mà chưa có sự đồng ý của khách.
> - **Thời gian giữ bàn:** *"FutureSuShi giữ bàn trong vòng **30 phút tính từ giờ hẹn đến dùng bữa** mà bạn đã chọn (không tính từ lúc thao tác đặt trên website)."*
> - **Hủy đặt bàn:** Khách có nút **Hủy bàn** kèm chọn/nhập lý do hủy trong lịch sử đặt bàn; nếu còn **dưới 30 phút** trước giờ hẹn ăn, hiển thị nút **Gọi Hotline liên hệ hủy trực tiếp**.

---

## 4. Bảng Phân Quyền Chi Tiết (RBAC Matrix)

Mỗi vai trò có **cổng làm việc riêng**, **quyền hạn rạch ròi**, và **kênh nhận thông báo riêng biệt** (không dồn thông báo vận hành vào Trang Tổng quan Doanh thu của Admin).

| Nhóm chức năng / Quyền hạn | Khách hàng (`CUSTOMER`) | Lễ tân & Phục vụ (`HOST`) | Bếp KDS (`KITCHEN`) | Thu ngân (`STAFF`) | Quản trị (`ADMIN`) |
|---|:---:|:---:|:---:|:---:|:---:|
| **Cổng truy cập chính** | `/customer/*` | `/admin/host.html` | `/admin/kitchen.html` | `/admin/staff.html` | `/admin/index.html` |
| **Xem Thực đơn tĩnh (`menu.html`)** | ✅ Xem món & giá | ✅ | ✅ | ✅ | ✅ |
| **Đặt bàn trực tuyến + Chọn bàn trống + Hủy bàn có lý do** | ✅ (Chỉ đơn của mình) | ✅ Hỗ trợ khách walk-in / hàng chờ | ❌ | ❌ | 👁️ Chỉ xem |
| **Duyệt đặt bàn (`CONFIRMED`) & Nhận bàn (`CHECKED_IN`)** | ❌ | ✅ **Chuyên trách** | ❌ | ❌ | ❌ *(Không làm thay Lễ tân)* |
| **Quét QR gọi món tại bàn (`order.html?qr=...`)** | ✅ Đúng bàn đang ngồi | ✅ | ❌ | ❌ | ❌ |
| **Gọi món hộ khách tại bàn (khi khách không quét được QR)** | ❌ | ✅ **Bổ sung mới** | ❌ | ✅ (POS bổ sung món nếu cần) | ❌ |
| **Xác nhận dọn bàn (`CLEANING` → `AVAILABLE`)** | ❌ | ✅ **Chuyên trách** | ❌ | ❌ | ❌ |
| **Nhận đơn bếp, chuyển `PREPARING` → `READY`** | ❌ | ❌ | ✅ **Chuyên trách** | ❌ | ❌ |
| **Báo hết món khẩn cấp / Hủy món bếp có lý do** | ❌ | ❌ | ✅ **Chuyên trách** | ❌ | ✅ |
| **Nhận thông báo: Món đã nấu xong (`READY`) & Yêu cầu thanh toán** | 👁️ Trạng thái đơn của mình | ❌ | ❌ | ✅ **Chuyên trách** | ❌ *(Đã gỡ khỏi Tổng quan Admin)* |
| **Nhận thông báo: Bàn cần dọn (`CLEANING`) & Đặt bàn mới** | ❌ | ✅ **Chuyên trách** | ❌ | ❌ | ❌ *(Đã gỡ khỏi Tổng quan Admin)* |
| **Thu tiền (Tiền mặt bắt buộc nhập tiền khách đưa / PayOS / CK)** | ❌ | ❌ | ❌ | ✅ **Chuyên trách** | ❌ *(Chỉ xem Lịch sử thanh toán)* |
| **Mở/Đóng ca thu ngân & Hủy món bằng mã PIN Quản lý** | ❌ | ❌ | ❌ | ✅ **Chuyên trách** | 👁️ Xem đối soát & Cấp PIN |
| **Tích điểm / Tra cứu thành viên tại quầy** | 👁️ Xem điểm & hạng của mình | 👁️ Tra cứu hạng | ❌ | ✅ Cộng điểm hóa đơn | ✅ Quản lý toàn bộ |
| **Quản lý Thực đơn, Danh mục, Bàn ăn & In mã QR bàn** | ❌ | 👁️ Xem sơ đồ & QR | 👁️ Bật/tắt hết món | ❌ | ✅ **Chuyên trách** |
| **Quản lý Kho (Barcode, FEFO), Định lượng Recipe, Voucher** | ❌ | ❌ | 👁️ Xem cảnh báo kho bếp | 👁️ Xem mã Voucher | ✅ **Chuyên trách** |
| **Quản lý Tài khoản & Phân quyền nhân sự (Sửa không bắt buộc mật khẩu)** | 👁️ Sửa hồ sơ cá nhân | ❌ | ❌ | ❌ | ✅ **Chuyên trách** |
| **Báo cáo Doanh thu, P&L, AI Dự báo Gemini, Đánh giá & Liên hệ** | ✅ Gửi đánh giá & liên hệ | ❌ | ❌ | ❌ | ✅ **Chuyên trách** |

> **Nguyên tắc chống chồng chéo:**
> - **Admin** chỉ quản trị cấu hình, nhân sự, kho, thực đơn, tài chính P&L & AI dự báo — **KHÔNG** hiển thị cảnh báo thu tiền hay nút dọn bàn làm rối trang Tổng quan doanh thu.
> - **Thu ngân (`STAFF`)** chuyên trách thu tiền, nhận thông báo bếp nấu xong (`READY`) & yêu cầu thanh toán, quản lý ca thu ngân — **KHÔNG** làm phần duyệt đặt bàn của Lễ tân.
> - **Lễ tân / Phục vụ (`HOST`)** chuyên trách đặt bàn, duyệt/nhận bàn, gọi món hộ cho bàn đang ngồi, nhận thông báo bàn cần dọn (`CLEANING`) và xác nhận dọn xong.
> - **Bếp (`KITCHEN`)** chuyên trách chế biến món (`PREPARING` → `READY`) và báo hết nguyên liệu/món ăn.

---

## 5. Tổng hợp toàn bộ Tài khoản Test hiện có trong Database (`appdatmon`)

> **Nguồn đối chiếu:** Bảng `users` thực tế trong MySQL & [adminSeeder.js](file:///c:/Users/Admin/Desktop/HKDN/HKDN2026/backend/src/seeders/adminSeeder.js).

| ID | Vai trò (`role`) | Cổng đăng nhập | Tài khoản (`username`) | Email | SĐT | Mật khẩu | Hạng / Điểm | Trạng thái |
|---:|---|---|---|---|---|---|---|---|
| 1 | **`ADMIN`** (Quản trị) | `/admin/index.html` | `admin` | `admin@example.com` | `0900000000` | `123` | `MEMBER` / 0đ | `ACTIVE` |
| 5 | **`HOST`** (Lễ tân / Phục vụ) | `/admin/index.html` → tự chuyển `/admin/host.html` | `host` | `host@futuresushi.com` | `0900000001` | `123` | `MEMBER` / 0đ | `ACTIVE` |
| 6 | **`STAFF`** (Thu ngân) | `/admin/index.html` → tự chuyển `/admin/staff.html` | `staff` | `staff@futuresushi.com` | `0900000002` | `123` | `MEMBER` / 0đ | `ACTIVE` |
| 7 | **`KITCHEN`** (Bếp KDS) | `/admin/index.html` → tự chuyển `/admin/kitchen.html` | `kitchen` | `kitchen@futuresushi.com` | `0900000003` | `123` | `MEMBER` / 0đ | `ACTIVE` |
| 8 | **`CUSTOMER`** (Hạng Vàng) | `/customer/login.html` | `member` | `member@futuresushi.com` | `0901234567` | `123` | `GOLD` / 63.250đ | `ACTIVE` |
| 9 | **`CUSTOMER`** (Hạng VIP) | `/customer/login.html` | `vip` | `vip@futuresushi.com` | `0909999999` | `123` | `VIP` / 150.000đ | `ACTIVE` |
| 2 | **`CUSTOMER`** (Khách Demo 1) | `/customer/login.html` | `customer1` | `customer1@example.com` | `0911111111` | `123456` *(hoặc `123`)* | `MEMBER` / 0đ | `ACTIVE` |
| 3 | **`CUSTOMER`** (Khách Demo 2) | `/customer/login.html` | `customer2` | `customer2@example.com` | `0922222222` | `123456` *(hoặc `123`)* | `MEMBER` / 0đ | `ACTIVE` |
| 4 | **`CUSTOMER`** (Tài khoản test) | `/customer/login.html` | `test1` | `test1@gmail.com` | `01` | *(Do bạn tự đăng ký)* | `SILVER` / 36.000đ | `ACTIVE` |
| 10 | **`CUSTOMER`** (Tài khoản test) | `/customer/login.html` | `minh` | `minh@gmail.com` | `012` | *(Do bạn tự đăng ký)* | `GOLD` / 46.000đ | `ACTIVE` |

> **Lưu ý kiểm thử LAN trên điện thoại:** Máy chủ hiện có địa chỉ IP mạng Wi-Fi nội bộ là **`192.168.100.170`**. Sau khi cấu hình `0.0.0.0:3000`, điện thoại cùng Wi-Fi có thể truy cập trực tiếp `http://192.168.100.170:3000/customer/` và quét mã QR tại bàn mở thẳng `http://192.168.100.170:3000/customer/order.html?qr=TABLE_1`.
