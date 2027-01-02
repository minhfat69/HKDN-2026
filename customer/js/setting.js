/*==================================================
                    SETTING PAGE
==================================================*/

document.addEventListener("DOMContentLoaded", () => {

    updateHeader();

    const items =
        document.querySelectorAll(
            ".setting-item[data-section]"
        );

    const activateSettingItem = (item) => {
        items.forEach(el => {
            el.classList.remove("active");
            el.setAttribute("aria-pressed", "false");
        });
        item.classList.add("active");
        item.setAttribute("aria-pressed", "true");

        const section = item.dataset.section;
        openSettingSection(section);

        setTimeout(() => {
            const settingContent = document.getElementById("settingContent");
            if (settingContent) {
                settingContent.scrollIntoView({ behavior: "smooth", block: "start" });
            }
        }, 100);
    };

    items.forEach(item => {
        // MP-13: Hỗ trợ focus & kích hoạt bằng bàn phím (Tab, Enter, Space)
        item.setAttribute("role", "button");
        item.setAttribute("tabindex", "0");
        item.setAttribute("aria-pressed", "false");

        item.addEventListener("click", () => activateSettingItem(item));
        item.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                activateSettingItem(item);
            }
        });
    });

    // Tự động mở sẵn mục Thông tin tài khoản (hoặc mục theo hash #points / #orders / #bookings) để khách xem ngay trên mobile
    const hashSection = (window.location.hash || "").replace("#", "").trim();
    const initialSection = hashSection || "account";
    const defaultItem = document.querySelector(`.setting-item[data-section="${initialSection}"]`)
        || document.querySelector('.setting-item[data-section="account"]');
    if (defaultItem) {
        items.forEach(el => {
            el.classList.remove("active");
            el.setAttribute("aria-pressed", "false");
        });
        defaultItem.classList.add("active");
        defaultItem.setAttribute("aria-pressed", "true");
        openSettingSection(defaultItem.dataset.section);
        if (hashSection) {
            setTimeout(() => {
                document.getElementById("settingContent")?.scrollIntoView({ behavior: "smooth", block: "start" });
            }, 220);
        }
    }


    /*================ LOGOUT ================*/

    const logoutBtn =
        document.getElementById("settingLogout");

    if (logoutBtn) {
        logoutBtn.setAttribute("role", "button");
        logoutBtn.setAttribute("tabindex", "0");

        const triggerLogout = () => {
            if (typeof logout === "function") {
                logout();
            }
        };

        logoutBtn.addEventListener("click", triggerLogout);
        logoutBtn.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                triggerLogout();
            }
        });
    }

});


/*==================================================
                    AUTH CHECK
==================================================*/

function checkSettingLogin() {

    if (
        typeof isLogin === "function" &&
        isLogin()
    ) {

        return true;

    }

    showToast(
        "Vui lòng đăng nhập trước."
    );

    setTimeout(() => {

        window.location.href =
            "login.html";

    }, 700);

    return false;
}


/*==================================================
                    OPEN SECTION
==================================================*/

async function openSettingSection(section) {

    if (!checkSettingLogin()) {
        return;
    }

    const content =
        document.getElementById(
            "settingContent"
        );

    if (!content) {
        return;
    }


    switch (section) {

        case "account":

            renderAccount(content);

            break;


        case "orders":

            await renderOrders(content);

            break;


        case "bookings":

            await renderBookings(content);

            break;


        case "reviews":

            await renderReviews(content);

            break;

        case "points":

             renderPoints(content);
     
        break;


        case "password":

            renderChangePassword(content);

            break;

    }

}


/*==================================================
            ACCOUNT INFORMATION
==================================================*/

function renderAccount(content) {

    const user = getCurrentUser();

    if (!user) {

        content.innerHTML = `

            <div class="setting-panel">

                <div class="setting-empty">

                    <i class="fa-solid fa-user-slash"></i>

                    Không tìm thấy thông tin tài khoản.

                </div>

            </div>

        `;

        return;
    }


    content.innerHTML = `

        <div class="setting-panel">

            <div class="setting-panel-title">


                <h2>
                    Thông tin tài khoản
                </h2>

            </div>


            <form
                id="accountForm"
                class="setting-form">

                <div>

                    <label>Họ và tên</label>

                    <input
                        id="accountFullName"
                        type="text"
                        value="${escapeSettingHtml(user.fullName || '')}"
                        placeholder="Nhập họ và tên">

                </div>


                <div>

                    <label>Tên đăng nhập</label>

                    <input
                        id="accountUsername"
                        type="text"
                        value="${escapeSettingHtml(user.username || '')}"
                        placeholder="Tên đăng nhập">

                </div>


                <div>

                    <label>Email</label>

                    <input
                        id="accountEmail"
                        type="email"
                        value="${escapeSettingHtml(user.email || '')}"
                        placeholder="Nhập email">

                </div>


                <div>

                    <label>Số điện thoại</label>

                    <input
                        id="accountPhone"
                        type="text"
                        value="${escapeSettingHtml(user.phone || '')}"
                        placeholder="Nhập số điện thoại">

                </div>


                <button
                    type="submit"
                    class="btn btn-primary">

                    <i class="fa-solid fa-floppy-disk"></i>

                    Lưu thay đổi

                </button>

            </form>

        </div>

    `;


    document
        .getElementById("accountForm")
        .addEventListener(
            "submit",
            updateAccount
        );

}


function escapeSettingHtml(value) {

    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

}

/*==================================================
                    ORDERS
==================================================*/

async function renderOrders(content) {

    content.innerHTML = `

        <div class="setting-panel">

            <div class="setting-panel-title">

                <i class="fa-solid fa-receipt"></i>

                <h2>
                    Lịch sử đơn hàng
                </h2>

            </div>

            <div class="setting-loading">

                <i class="fa-solid fa-spinner fa-spin"></i>

                Đang tải đơn hàng...

            </div>

        </div>

    `;


    try {

        // Bug 6: Chỉ lấy đơn hàng CỦA CHÍNH KHÁCH ĐANG ĐĂNG NHẬP (/api/orders/my-orders)
        const orders =
            await api("/api/orders/my-orders");


        if (
            !orders ||
            orders.length === 0
        ) {

            content.innerHTML = `

                <div class="setting-panel">

                    <div class="setting-empty">

                        <i class="fa-solid fa-receipt"></i>

                        <p>
                            Bạn chưa có đơn hàng nào.
                        </p>

                    </div>

                </div>

            `;

            return;
        }

        const statusLabels = {
            PENDING: "Chờ xác nhận",
            CONFIRMED: "Đã xác nhận",
            PREPARING: "Bếp đang nấu",
            READY: "Sẵn sàng phục vụ",
            COMPLETED: "Hoàn thành",
            CANCELLED: "Đã hủy"
        };

        content.innerHTML = `

            <div class="setting-panel">

                <div class="setting-panel-title">

                    <i class="fa-solid fa-receipt"></i>

                    <h2>
                        Lịch sử đơn hàng (${orders.length})
                    </h2>

                </div>


                ${orders.map(order => {
                    const price = Number(order.finalPrice ?? order.totalPrice ?? order.total_amount ?? order.total ?? 0);
                    const createdVal = order.created_at || order.createdAt;
                    const itemsList = (order.OrderItems || [])
                        .map(i => `${escapeSettingHtml(i.Product?.name || `Món #${i.product_id}`)} x${i.quantity}`)
                        .join(", ");
                    const stKey = String(order.status || "PENDING").toUpperCase();
                    const payText = String(order.paymentStatus || "").toUpperCase() === "PAID" ? "Đã thanh toán" : "Chưa thanh toán";
                    const isDelivery = String(order.orderType || "").toUpperCase() === "DELIVERY";
                    const locationBadge = isDelivery
                        ? `• 🛵 Giao hàng`
                        : (order.RestaurantTable?.tableNumber ? `• Bàn #${order.RestaurantTable.tableNumber}` : "");

                    return `
                    <div class="history-item">

                        <div class="history-top">

                            <span class="history-title">
                                Đơn hàng #${order.id} ${locationBadge}
                            </span>

                            <span class="history-date">

                                ${createdVal ? new Date(createdVal).toLocaleString("vi-VN") : ""}

                            </span>

                        </div>


                        <div class="history-info">

                            Trạng thái: <strong>${statusLabels[stKey] || stKey}</strong> • ${payText}
                            ${isDelivery && order.deliveryAddress ? `<br>📍 Giao đến: ${escapeSettingHtml(order.deliveryAddress)}` : ""}
                            ${itemsList ? `<br>Món đã gọi: ${itemsList}` : ""}
                            ${isDelivery && payText !== "Đã thanh toán" && stKey !== "CANCELLED" ? `<br><a href="delivery.html" style="color:#facc15; text-decoration:underline; font-weight:600;">→ Mở trang Giao hàng để thanh toán QR</a>` : ""}

                        </div>


                        <div class="history-price">

                            ${price.toLocaleString("vi-VN")}đ

                        </div>

                    </div>
                `;
                }).join("")}

            </div>

        `;

    }
    catch (error) {

        console.error(error);

        content.innerHTML = `

            <div class="setting-panel">

                <div class="setting-empty">

                    Không thể tải lịch sử đơn hàng.

                </div>

            </div>

        `;

    }

}


/*==================================================
                    BOOKINGS
==================================================*/

async function renderBookings(content) {

    content.innerHTML = `

        <div class="setting-panel">

            <div class="setting-panel-title">

                <i class="fa-solid fa-calendar-check"></i>

                <h2>
                    Lịch sử đặt bàn
                </h2>

            </div>

            <div class="setting-loading">

                <i class="fa-solid fa-spinner fa-spin"></i>

                Đang tải lịch sử...

            </div>

        </div>

    `;


    try {

        // Bug 7: Chỉ lấy lịch đặt bàn CỦA CHÍNH KHÁCH ĐANG ĐĂNG NHẬP (/api/reservations/my-reservations)
        const bookings =
            await api("/api/reservations/my-reservations");


        if (
            !bookings ||
            bookings.length === 0
        ) {

            content.innerHTML = `

                <div class="setting-panel">

                    <div class="setting-empty">

                        <i class="fa-solid fa-calendar-xmark"></i>

                        <p>
                            Bạn chưa có lịch đặt bàn.
                        </p>

                    </div>

                </div>

            `;

            return;
        }

        const resStatusLabels = {
            PENDING: "Chờ xác nhận",
            CONFIRMED: "Đã xác nhận",
            CHECKED_IN: "Đã nhận bàn",
            COMPLETED: "Hoàn thành",
            CANCELLED: "Đã hủy",
            EXPIRED: "Hết hạn"
        };

        content.innerHTML = `

            <div class="setting-panel">

                <div class="setting-panel-title">

                    <i class="fa-solid fa-calendar-check"></i>

                    <h2>
                        Lịch sử đặt bàn (${bookings.length})
                    </h2>

                </div>


                ${bookings.map(booking => {
                    const resTimeVal = booking.reservationTime || booking.booking_time || booking.reservation_time;
                    const resTimeText = resTimeVal ? new Date(resTimeVal).toLocaleString("vi-VN") : "Chưa cập nhật";
                    const guestsVal = booking.numberOfGuests ?? booking.number_of_people ?? booking.guests ?? "Chưa cập nhật";
                    const createdVal = booking.created_at || booking.createdAt;
                    const stKey = String(booking.status || "PENDING").toUpperCase();
                    const tableNum = booking.table?.tableNumber || booking.Table?.tableNumber || booking.table_id;

                    return `
                    <div class="history-item">

                        <div class="history-top">

                            <span class="history-title">
                                Đặt bàn #${booking.id} ${tableNum ? `• Bàn #${tableNum}` : ""}
                            </span>

                            <span class="history-date">
                                ${createdVal ? new Date(createdVal).toLocaleString("vi-VN") : ""}
                            </span>

                        </div>


                        <div class="history-info">

                            Thời gian đến: <strong>${resTimeText}</strong>
                            <br>
                            Số khách: <strong>${guestsVal} người</strong>
                            <br>
                            Trạng thái: <strong>${resStatusLabels[stKey] || stKey}</strong>
                            ${booking.note ? `<br>Ghi chú: ${escapeSettingHtml(booking.note)}` : ""}
                            ${stKey === "CHECKED_IN" && tableNum ? `
                                <div style="margin-top:10px;">
                                    <a href="order.html?qr=TABLE_${encodeURIComponent(tableNum)}&resId=${booking.id}" class="btn btn-primary" style="display:inline-flex; align-items:center; gap:6px; text-decoration:none; background:linear-gradient(135deg,#16a34a,#15803d); font-weight:700; padding:8px 14px; border-radius:8px; color:#fff;">
                                        🍽️ Gọi món ngay (Bàn #${tableNum})
                                    </a>
                                </div>
                            ` : ""}
                            ${stKey === "COMPLETED" ? `
                                <div style="margin-top:8px; font-size:12px; color:#94a3b8;">
                                    🔒 Đã thanh toán & hoàn tất — quyền gọi món từ xa vào bàn cũ đã được khóa.
                                </div>
                            ` : ""}

                        </div>

                    </div>
                `;
                }).join("")}

            </div>

        `;

    }
    catch (error) {

        console.error(error);

        content.innerHTML = `

            <div class="setting-panel">

                <div class="setting-empty">

                    Không thể tải lịch sử đặt bàn.

                </div>

            </div>

        `;

    }

}


/*==================================================
                    REVIEWS
==================================================*/

async function renderReviews(content) {

    content.innerHTML = `

        <div class="setting-panel">

            <div class="setting-panel-title">

                <i class="fa-solid fa-star"></i>

                <h2>
                    Đánh giá của tôi
                </h2>

            </div>

            <div class="setting-loading">

                <i class="fa-solid fa-spinner fa-spin"></i>

                Đang tải đánh giá...

            </div>

        </div>

    `;


    try {

        const user =
            getCurrentUser();


        if (!user) {

            content.innerHTML = `

                <div class="setting-panel">

                    <div class="setting-empty">

                        <i class="fa-solid fa-user-lock"></i>

                        <h3>
                            Vui lòng đăng nhập
                        </h3>

                        <p>
                            Bạn cần đăng nhập để xem đánh giá.
                        </p>

                    </div>

                </div>

            `;

            return;
        }


        /*================ API CŨ ================*/

        const data =
            await api("/api/reviews?page=1&limit=200");


        const reviews =
            data.reviews || [];


        /*================ LỌC THEO USER ================*/

        const myReviews =
            reviews.filter(review => {

                return String(review.user_id)
                    === String(user.id);

            });


        /*================ KHÔNG CÓ REVIEW ================*/

        if (myReviews.length === 0) {

            content.innerHTML = `

                <div class="setting-panel">

                    <div class="setting-empty">

                        <i class="fa-regular fa-star"></i>

                        <h3>
                            Chưa có đánh giá
                        </h3>

                        <p>
                            Bạn chưa gửi đánh giá nào.
                        </p>

                    </div>

                </div>

            `;

            return;
        }


        /*================ HIỂN THỊ REVIEW ================*/

        content.innerHTML = `

            <div class="setting-panel">

                <div class="setting-panel-title">

                    <i class="fa-solid fa-star"></i>

                    <h2>
                        Đánh giá của tôi
                    </h2>

                </div>


                <div class="my-reviews-list">

                    ${myReviews.map(review => {

                        const rating =
                            Number(
                                review.rating || 0
                            );


                        const stars =
                            "★".repeat(rating) +
                            "☆".repeat(
                                Math.max(
                                    0,
                                    5 - rating
                                )
                            );


                        return `

                            <div class="my-review-card">

                                <div class="my-review-header">

                                    <div>

                                        <h3>
                                            ${
                                                review.dish_name ||
                                                "FutureSuShi"
                                            }
                                        </h3>

                                        <div class="my-review-stars">

                                            ${stars}

                                        </div>

                                    </div>


                                    <span class="review-rating">

                                        ${rating}/5

                                    </span>

                                </div>


                                <p class="my-review-content">

                                    ${
                                        review.content ||
                                        "Không có nội dung."
                                    }

                                </p>


                                <small>

                                    ${
                                        review.created_at
                                            ? new Date(
                                                review.created_at
                                            ).toLocaleString(
                                                "vi-VN"
                                            )
                                            : ""
                                    }

                                </small>

                            </div>

                        `;

                    }).join("")}

                </div>

            </div>

        `;

    }

    catch (error) {

        console.error(
            "Load reviews error:",
            error
        );


        content.innerHTML = `

            <div class="setting-panel">

                <div class="setting-empty">

                    <i class="fa-solid fa-triangle-exclamation"></i>

                    <h3>
                        Không thể tải đánh giá
                    </h3>

                    <p>
                        ${error.message}
                    </p>

                </div>

            </div>

        `;

    }

}

/*==================================================
                    POINTS
==================================================*/

function renderPoints(content) {

    content.innerHTML = `

        <div class="setting-panel">

            <div class="setting-panel-title">
                <i class="fa-solid fa-coins"></i>
                <h2>Điểm tích lũy</h2>
            </div>

            <div class="points-detail">

                <!-- HEADER -->

                <div class="points-detail-header">

                    <div>
                        <span class="points-label">
                            LOYALTY POINTS
                        </span>

                        <h2>
                            Điểm tích lũy
                        </h2>

                        <p>
                            Theo dõi điểm thưởng của bạn
                            tại FutureSuShi.
                        </p>
                    </div>

                    <div class="points-big-icon">
                        <i class="fa-solid fa-coins"></i>
                    </div>

                </div>


                <!-- TOTAL POINT -->

                <div class="points-main-card">

                    <span class="points-card-label">
                        TỔNG ĐIỂM HIỆN TẠI
                    </span>

                    <div
                        class="points-number"
                        id="settingPoints">

                        Đang tải...

                    </div>

                    <p>
                        Điểm thưởng hiện có của bạn.
                    </p>

                </div>


                <!-- MEMBER -->

                <div class="points-member-card">

                    <div class="points-member-icon">
                        <i class="fa-solid fa-medal"></i>
                    </div>

                    <div class="points-member-info">

                        <span>
                            HẠNG THÀNH VIÊN
                        </span>

                        <h3 id="settingRank">
                            Đang tải...
                        </h3>

                    </div>

                    <span
                        class="member-badge"
                        id="settingRankBadge">

                        MEMBER

                    </span>

                </div>


                <!-- PROGRESS -->

                <div class="points-progress-card">

                    <div class="points-progress-title">

                        <div>

                            <h3>
                                Tiến trình lên hạng
                            </h3>

                            <p id="settingNextRank">
                                Đang tải...
                            </p>

                        </div>

                        <strong id="settingPointProgress">
                            0 / 500
                        </strong>

                    </div>


                    <div class="progress-bar">

                        <div
                            class="progress-fill"
                            id="settingProgressBar"
                            style="width:0%">
                        </div>

                    </div>


                    <div class="progress-footer">

                        <span id="settingProgressPercent">
                            0%
                        </span>

                        <span id="settingRemaining">
                            Đang tải...
                        </span>

                    </div>

                </div>

                <!-- BẢNG LỘ TRÌNH & ĐIỀU KIỆN LÊN HẠNG THÀNH VIÊN (Mục 3) -->
                <div class="points-progress-card" style="margin-top:16px;">
                    <div style="margin-bottom:12px;">
                        <h3 style="margin-bottom:4px;">🏆 Bảng Hạng Thành Viên & Điều Kiện Lên Hạng</h3>
                        <p style="font-size:13px; color:#a1a1aa;">Mỗi đơn hàng thanh toán được tích <strong>+1%</strong> điểm thưởng. <strong>Điểm tích lũy chỉ cộng dồn để xét thăng hạng & mở khóa Voucher</strong> (không bị trừ điểm, không bao giờ tuột hạng):</p>
                    </div>
                    <div id="tierRoadmapGrid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:10px;">
                        <div class="tier-road-card" data-tier="MEMBER" style="padding:12px; border-radius:12px; background:#222225; border:1px solid #34343a;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <strong style="color:#e4e4e7;">🥉 MEMBER</strong>
                                <span style="font-size:11px; color:#a1a1aa;">0 – 9.999 điểm</span>
                            </div>
                            <div style="font-size:12px; color:#cbd5e1; line-height:1.5;">
                                • Tích +1% điểm mỗi đơn<br>
                                • Mở khóa mã <strong>WELCOME20K</strong>
                            </div>
                        </div>
                        <div class="tier-road-card" data-tier="SILVER" style="padding:12px; border-radius:12px; background:#222225; border:1px solid #34343a;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <strong style="color:#cbd5e1;">🥈 SILVER (Bạc)</strong>
                                <span style="font-size:11px; color:#38bdf8; font-weight:700;">≥ 10.000 điểm</span>
                            </div>
                            <div style="font-size:12px; color:#cbd5e1; line-height:1.5;">
                                • Hoặc chi tiêu ≥ 1.000.000đ<br>
                                • <strong>Giảm tự động -3%</strong> mọi đơn<br>
                                • Mở khóa mã <strong>SUSHI50K</strong>
                            </div>
                        </div>
                        <div class="tier-road-card" data-tier="GOLD" style="padding:12px; border-radius:12px; background:#222225; border:1px solid #34343a;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <strong style="color:#facc15;">🥇 GOLD (Vàng)</strong>
                                <span style="font-size:11px; color:#facc15; font-weight:700;">≥ 40.000 điểm</span>
                            </div>
                            <div style="font-size:12px; color:#cbd5e1; line-height:1.5;">
                                • Hoặc chi tiêu ≥ 4.000.000đ<br>
                                • <strong>Giảm tự động -5%</strong> mọi đơn<br>
                                • Dùng được <strong>WELCOME20K, SUSHI50K</strong>
                            </div>
                        </div>
                        <div class="tier-road-card" data-tier="VIP" style="padding:12px; border-radius:12px; background:#222225; border:1px solid #34343a;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <strong style="color:#f472b6;">👑 VIP</strong>
                                <span style="font-size:11px; color:#f472b6; font-weight:700;">≥ 100.000 điểm</span>
                            </div>
                            <div style="font-size:12px; color:#cbd5e1; line-height:1.5;">
                                • Hoặc chi tiêu ≥ 10.000.000đ<br>
                                • <strong>Giảm tự động -10%</strong> mọi đơn<br>
                                • Mở khóa độc quyền mã <strong>VIP10</strong> & Menu VIP
                            </div>
                        </div>
                    </div>
                </div>

            </div>

        </div>

    `;


    // Lấy điểm thật từ backend
    loadMyPoints();

}

async function loadMyPoints() {

    try {

        const token = localStorage.getItem("appdatmon_customer_token");

        if (!token) {

            showToast(
                "Vui lòng đăng nhập để xem điểm."
            );

            return;

        }


        const response = await fetch(
            `${window.location.origin}/api/points/me`,
            {
                method: "GET",

                headers: {
                    "Authorization": `Bearer ${token}`,
                    "Content-Type": "application/json"
                }
            }
        );


        const data = await response.json();


        if (!response.ok) {

            throw new Error(
                data.message ||
                "Không thể lấy thông tin điểm."
            );

        }


        const points = Number(data.points || 0);
        const rank = data.tier || data.rank || "MEMBER";
        const nextRank = data.nextRank || "SILVER";
        const nextRankPoints = Number(data.nextRankPoints || 10000);
        const progress = Number(data.progress || 0);
        const remaining = Math.max(nextRankPoints - points, 0);

        // Đồng bộ lại điểm & hạng thẻ mới nhất vào localStorage để trang Thực đơn luôn hiển thị đúng (Bug 5 & Bug 8)
        try {
            const curUser = getCurrentUser();
            if (curUser) {
                curUser.points = points;
                curUser.tier = rank;
                localStorage.setItem(USER_KEY, JSON.stringify(curUser));
            }
        } catch (_) {}

        // Tổng điểm
        const pointsElement = document.getElementById("settingPoints");
        if (pointsElement) {
            pointsElement.innerHTML = `${points.toLocaleString("vi-VN")} <small>điểm</small>`;
        }

        // Hạng
        const rankElement = document.getElementById("settingRank");
        if (rankElement) {
            const discountText = data.discountPercent ? ` (Ưu đãi -${data.discountPercent}%)` : "";
            rankElement.textContent = `${rank}${discountText}`;
        }

        // Badge
        const badgeElement = document.getElementById("settingRankBadge");
        if (badgeElement) {
            badgeElement.textContent = rank;
        }

        // Hạng tiếp theo
        const nextRankElement = document.getElementById("settingNextRank");
        if (nextRankElement) {
            nextRankElement.textContent = data.isMaxRank
                ? "Bạn đã đạt hạng thành viên cao nhất (VIP -10%)!"
                : `${rank} → ${nextRank}`;
        }

        // Điểm hiện tại / điểm cần đạt
        const progressText = document.getElementById("settingPointProgress");
        if (progressText) {
            progressText.textContent = `${points.toLocaleString("vi-VN")} / ${nextRankPoints.toLocaleString("vi-VN")}`;
        }

        // Highlight thẻ hạng hiện tại trong bảng lộ trình
        document.querySelectorAll("#tierRoadmapGrid .tier-road-card").forEach(card => {
            const isCur = card.dataset.tier === rank;
            card.style.borderColor = isCur ? "#facc15" : "#34343a";
            card.style.background = isCur ? "rgba(250, 204, 21, 0.1)" : "#222225";
            card.style.boxShadow = isCur ? "0 0 0 1px #facc15" : "none";
        });


        // Thanh tiến trình

        const progressBar =
            document.getElementById(
                "settingProgressBar"
            );

        if (progressBar) {

            progressBar.style.width =
                `${progress}%`;

        }


        // Phần trăm

        const progressPercent =
            document.getElementById(
                "settingProgressPercent"
            );

        if (progressPercent) {

            progressPercent.textContent =
                `${progress}%`;

        }


        // Điểm còn thiếu

        const remainingElement =
            document.getElementById(
                "settingRemaining"
            );

        if (remainingElement) {

            if (remaining === 0) {

                remainingElement.textContent =
                    "Đã đạt hạng tiếp theo";

            } else {

                remainingElement.textContent =
                    `Còn ${remaining.toLocaleString("vi-VN")} điểm`;

            }

        }


    } catch (error) {

        console.error(
            "Load points error:",
            error
        );

        showToast(
            error.message ||
            "Không thể tải thông tin tích điểm."
        );

    }

}



/*==================================================
                CHANGE PASSWORD
==================================================*/

function renderChangePassword(content) {

    content.innerHTML = `

        <div class="setting-panel">

            <div class="setting-panel-title">

                <i class="fa-solid fa-lock"></i>

                <h2>
                    Đổi mật khẩu
                </h2>

            </div>


            <form
                id="changePasswordForm"
                class="setting-form">


                <div>

                    <label>
                        Mật khẩu hiện tại
                    </label>

                    <input
                        id="currentPassword"
                        type="password"
                        placeholder="Nhập mật khẩu hiện tại"
                        required>

                </div>


                <div>

                    <label>
                        Mật khẩu mới
                    </label>

                    <input
                        id="newPassword"
                        type="password"
                        placeholder="Nhập mật khẩu mới"
                        required>

                </div>


                <div>

                    <label>
                        Xác nhận mật khẩu mới
                    </label>

                    <input
                        id="confirmPassword"
                        type="password"
                        placeholder="Nhập lại mật khẩu mới"
                        required>

                </div>


                <button
                    type="submit"
                    class="btn btn-primary">

                    <i class="fa-solid fa-key"></i>

                    Đổi mật khẩu

                </button>


            </form>

        </div>

    `;


    const form =
        document.getElementById(
            "changePasswordForm"
        );


    form.addEventListener(
        "submit",
        changePassword
    );

}


/*==================================================
                CHANGE PASSWORD API
==================================================*/

async function changePassword(event) {

    event.preventDefault();


    const currentPassword =
        document.getElementById(
            "currentPassword"
        ).value;


    const newPassword =
        document.getElementById(
            "newPassword"
        ).value;


    const confirmPassword =
        document.getElementById(
            "confirmPassword"
        ).value;


    if (
        !currentPassword ||
        !newPassword ||
        !confirmPassword
    ) {

        showToast(
            "Vui lòng nhập đầy đủ thông tin."
        );

        return;
    }


    if (
        newPassword !==
        confirmPassword
    ) {

        showToast(
            "Mật khẩu xác nhận không khớp."
        );

        return;
    }


    if (newPassword.length < 6) {

        showToast(
            "Mật khẩu mới phải có ít nhất 6 ký tự."
        );

        return;
    }


    try {

        const result =
            await api(
                "/api/auth/change-password",
                {
                    method: "PUT",

                    body: JSON.stringify({

                        currentPassword,

                        newPassword

                    })

                }
            );


        showToast(
            result.message ||
            "Đổi mật khẩu thành công."
        );


        document
            .getElementById(
                "changePasswordForm"
            )
            .reset();

    }

    catch (error) {

        console.error(error);

        showToast(
            error.message ||
            "Đổi mật khẩu thất bại."
        );

    }

}

