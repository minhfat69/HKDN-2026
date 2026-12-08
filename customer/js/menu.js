/*==================================================
                VERIFY TABLE QR / TABLE PARAM (MP-06)
==================================================*/
let qrTableVerified = false;
let qrErrorMessage = "";

async function verifyTableQr() {
    const params = new URLSearchParams(window.location.search);
    const explicitQr = params.get("qr") || params.get("table") || params.get("tableId");
    const savedQr = sessionStorage.getItem("appdatmon_table_qr");
    const qr = explicitQr || savedQr;

    // Không tự gán bàn đầu tiên nếu chưa có mã QR hoặc mã QR sai (MP-06)
    if (!qr) {
        qrTableVerified = false;
        qrErrorMessage = "Chưa xác thực bàn qua mã QR. Vui lòng quét mã QR trên bàn hoặc chọn đúng số bàn của bạn trước khi gửi đơn ăn tại bàn.";
        sessionStorage.removeItem("appdatmon_table");
        return false;
    }

    try {
        const table = await api(`/api/tables/qr/${encodeURIComponent(qr)}`);
        if (!table || !table.id) {
            throw new Error("Mã QR không hợp lệ hoặc bàn không tồn tại.");
        }
        sessionStorage.setItem("appdatmon_table_qr", String(table.qrCode || qr));
        sessionStorage.setItem("appdatmon_table", JSON.stringify(table));
        qrTableVerified = true;
        qrErrorMessage = "";
        return true;
    } catch (error) {
        console.warn("QR verification failed:", error);
        qrTableVerified = false;
        qrErrorMessage = error.message || "Không thể xác thực mã QR bàn. Vui lòng quét lại mã QR hoặc chọn bàn hợp lệ.";
        sessionStorage.removeItem("appdatmon_table");
        sessionStorage.removeItem("appdatmon_table_qr");
        return false;
    }
}

/*==================================================
                    MENU STATE
==================================================*/

const productGrid = document.getElementById("productGrid");
const categorySelect = document.getElementById("categorySelect");
const searchInput = document.getElementById("searchInput");
const cartItems = document.getElementById("cartItems");
const totalPrice = document.getElementById("totalPrice");

let products = [];
let categories = [];
let cart = [];
let availableVouchers = [];
let allTablesList = [];

let orderCustomerState = {
    customerType: "GUEST", // 'GUEST' | 'MEMBER'
    memberUser: null,      // { id, fullName, phone, points, tier }
    usedPoints: 0,
    voucherCode: "",
    discountPreview: null  // { tierDiscount, voucherDiscount, totalDiscount, finalPrice }
};

/*==================================================
                    INIT
==================================================*/

const PAGE_MENU_MODE = document.body?.dataset?.menuMode || (document.getElementById("cartItems") ? "qr-order" : "catalog");
const IS_CATALOG_ONLY = PAGE_MENU_MODE === "catalog";

document.addEventListener("DOMContentLoaded", async () => {
    if (!productGrid || !categorySelect || !searchInput) {
        return;
    }

    // Gắn nút mở QR modal từ trang Thực đơn hoặc Cổng khóa QR
    document.getElementById("openQrFromMenuBtn")?.addEventListener("click", e => {
        if (typeof window.openQrScanner === "function") window.openQrScanner(e.currentTarget);
    });
    document.getElementById("openQrFromOrderGateBtn")?.addEventListener("click", e => {
        if (typeof window.openQrScanner === "function") window.openQrScanner(e.currentTarget);
    });

    // CHẾ ĐỘ 1: TRANG THỰC ĐƠN (menu.html) — Chỉ xem món ăn, không đặt món tự do
    if (IS_CATALOG_ONLY) {
        await Promise.all([loadCategories(), loadProducts()]);
        searchInput.addEventListener("input", renderProducts);
        categorySelect.addEventListener("change", renderProducts);
        return;
    }

    // CHẾ ĐỘ 2: TRANG GỌI MÓN TẠI BÀN BẰNG QR (order.html) — Bắt buộc có mã QR bàn hợp lệ
    const gateEl = document.getElementById("qrRequiredGate");
    const workspaceEl = document.getElementById("qrOrderWorkspace");
    const badgeEl = document.getElementById("activeQrTableBadge");
    const cartTagEl = document.getElementById("cartTableTag");
    const gateReasonEl = document.getElementById("qrGateReason");

    const verified = await verifyTableQr();
    if (!verified) {
        if (gateEl) gateEl.style.display = "block";
        if (workspaceEl) workspaceEl.style.display = "none";
        if (gateReasonEl && qrErrorMessage) gateReasonEl.textContent = qrErrorMessage;
        return;
    }

    const activeTable = JSON.parse(sessionStorage.getItem("appdatmon_table") || "null");
    if (gateEl) gateEl.style.display = "none";
    if (workspaceEl) workspaceEl.style.display = "block";
    if (badgeEl && activeTable) badgeEl.textContent = `• Bàn #${activeTable.tableNumber}`;
    if (cartTagEl && activeTable) cartTagEl.textContent = `(Bàn #${activeTable.tableNumber})`;

    await Promise.all([
        loadCategories(),
        loadProducts(),
        loadAvailableVouchers(),
        loadAllTablesForMenu()
    ]);

    // Đồng bộ điểm/hạng thẻ MỚI NHẤT từ server nếu khách đã đăng nhập
    try {
        const rawUser = localStorage.getItem("appdatmon_customer_user") || localStorage.getItem("appdatmon_user");
        const savedUser = JSON.parse(rawUser || "null");
        if (savedUser && (savedUser.phone || savedUser.id)) {
            const token = localStorage.getItem("appdatmon_customer_token");
            if (token) {
                try {
                    const livePts = await api("/api/points/me");
                    if (livePts) {
                        savedUser.points = Number(livePts.points ?? savedUser.points ?? 0);
                        savedUser.tier = livePts.tier || livePts.rank || savedUser.tier || "MEMBER";
                        savedUser.totalSpent = Number(livePts.totalSpent ?? savedUser.totalSpent ?? 0);
                        localStorage.setItem("appdatmon_customer_user", JSON.stringify(savedUser));
                    }
                } catch (_) {}
            }
            orderCustomerState.customerType = "MEMBER";
            orderCustomerState.memberUser = savedUser;
        }
    } catch (_) {}

    mountGuestOrderControls();
    renderCart();

    searchInput.addEventListener("input", renderProducts);
    categorySelect.addEventListener("change", renderProducts);

    const checkoutBtn = document.getElementById("checkoutBtn");
    if (checkoutBtn) {
        checkoutBtn.addEventListener("click", checkout);
    }
});

async function loadAvailableVouchers() {
    try {
        const list = await api("/api/ops/vouchers");
        availableVouchers = Array.isArray(list) ? list.filter(v => v.isActive !== false) : [];
    } catch (_) {
        availableVouchers = [];
    }
}

async function loadAllTablesForMenu() {
    try {
        const list = await api("/api/tables");
        allTablesList = Array.isArray(list) ? list : [];
    } catch (_) {
        allTablesList = [];
    }
}

/*==================================================
                    CATEGORY & PRODUCT
==================================================*/

async function loadCategories() {
    try {
        categories = await api("/api/categories");
        categorySelect.innerHTML = `<option value="">Tất cả danh mục</option>`;
        categories.forEach(category => {
            categorySelect.innerHTML += `<option value="${category.id}">${category.name}</option>`;
        });
    } catch (error) {
        console.error("Load categories error:", error);
    }
}

async function loadProducts() {
    try {
        products = await api("/api/products?available=true");
        renderProducts();
    } catch (error) {
        console.error("Load products error:", error);
        showToast("Không tải được thực đơn.");
    }
}

function renderProducts() {
    const keyword = searchInput.value.toLowerCase().trim();
    const category = categorySelect.value;

    const list = products.filter(product => {
        const matchName = product.name.toLowerCase().includes(keyword);
        const matchCategory = category === "" || String(product.category_id) === String(category);
        return matchName && matchCategory;
    });

    productGrid.innerHTML = "";
    if (list.length === 0) {
        productGrid.innerHTML = `<div class="empty" style="grid-column:1/-1">Không tìm thấy món ăn phù hợp.</div>`;
        return;
    }

    list.forEach(renderCard);
}

function getProductImage(product) {
    if (!product.image || product.image.trim() === "") {
        return "./assets/images/no-image.png";
    }
    if (product.image.startsWith("http://") || product.image.startsWith("https://")) {
        return product.image;
    }
    if (product.image.startsWith("/")) {
        return `${window.location.origin}${product.image}`;
    }
    return `${window.location.origin}/uploads/${product.image}`;
}

function renderCard(product) {
    const imageUrl = getProductImage(product);
    const vipBadge = product.isSecretMenu
        ? `<span style="position:absolute; top:12px; right:12px; background:linear-gradient(135deg,#f59e0b,#d97706); color:#fff; font-size:11px; font-weight:800; padding:4px 10px; border-radius:99px; box-shadow:0 4px 10px rgba(0,0,0,0.3)">👑 VIP Secret</span>`
        : "";

    productGrid.innerHTML += `
        <div class="product-card">
            <div class="product-image" style="position:relative">
                ${vipBadge}
                <img
                    src="${imageUrl}"
                    alt="${product.name}"
                    onerror="this.onerror=null; this.src='./assets/images/no-image.png';"
                >
            </div>
            <div class="product-content">
                <h3>${product.name}</h3>
                <p>${product.description || "Hương vị Nhật Bản tươi ngon chuẩn FutureSushi."}</p>
                <div class="product-footer">
                    <div class="product-price">${Number(product.price).toLocaleString("vi-VN")}đ</div>
                    ${IS_CATALOG_ONLY ? `
                        <span style="font-size:11.5px; padding:4px 9px; border-radius:99px; background:rgba(34,197,94,0.14); color:#4ade80; font-weight:600;">
                            Phục vụ tại quán
                        </span>
                    ` : `
                        <button class="add-cart" onclick="addToCart(${product.id})" title="Thêm vào giỏ hàng">
                            <i class="fa-solid fa-cart-plus"></i>
                        </button>
                    `}
                </div>
            </div>
        </div>
    `;
}

/*==================================================
                    CART
==================================================*/

window.addToCart = function(id) {
    const product = products.find(p => Number(p.id) === Number(id));
    if (!product) return;

    const item = cart.find(i => Number(i.id) === Number(id));
    if (item) {
        item.quantity++;
    } else {
        cart.push({ ...product, quantity: 1 });
    }
    refreshDiscountAndRenderCart();
    showToast(`Đã thêm "${product.name}" vào giỏ hàng.`);
};

window.plus = function(id) {
    const item = cart.find(p => Number(p.id) === Number(id));
    if (!item) return;
    item.quantity++;
    refreshDiscountAndRenderCart();
};

window.minus = function(id) {
    const item = cart.find(p => Number(p.id) === Number(id));
    if (!item) return;
    item.quantity--;
    if (item.quantity <= 0) {
        cart = cart.filter(p => Number(p.id) !== Number(id));
    }
    refreshDiscountAndRenderCart();
};

function getCartSubtotal() {
    return cart.reduce((sum, item) => sum + item.quantity * Number(item.price || 0), 0);
}

async function refreshDiscountAndRenderCart() {
    const subtotal = getCartSubtotal();
    if (subtotal > 0 && (orderCustomerState.voucherCode || (orderCustomerState.customerType === "MEMBER" && orderCustomerState.memberUser))) {
        try {
            const res = await api("/api/ops/discount/preview", {
                method: "POST",
                body: JSON.stringify({
                    subtotal,
                    voucherCode: orderCustomerState.voucherCode || undefined,
                    user_id: orderCustomerState.customerType === "MEMBER" ? orderCustomerState.memberUser?.id : undefined
                })
            });
            orderCustomerState.discountPreview = res;
        } catch (err) {
            orderCustomerState.discountPreview = null;
        }
    } else {
        orderCustomerState.discountPreview = null;
    }
    renderCart();
}

function renderCart() {
    if (!cartItems || !totalPrice) return;

    cartItems.innerHTML = "";
    const subtotal = getCartSubtotal();

    if (cart.length === 0) {
        cartItems.innerHTML = `<div class="empty-cart">Chưa có món ăn nào trong giỏ.</div>`;
        totalPrice.innerHTML = "0đ";
        updatePricingBreakdownUI(0, 0, 0);
        return;
    }

    cart.forEach(item => {
        cartItems.innerHTML += `
            <div class="cart-item">
                <div class="cart-info">
                    <h4>${item.name}</h4>
                    <span>${Number(item.price).toLocaleString("vi-VN")}đ x ${item.quantity}</span>
                </div>
                <div class="quantity">
                    <button type="button" onclick="minus(${item.id})">-</button>
                    <span>${item.quantity}</span>
                    <button type="button" onclick="plus(${item.id})">+</button>
                </div>
            </div>
        `;
    });

    const tierAndVoucherDisc = Number(orderCustomerState.discountPreview?.totalDiscount || 0);
    const maxPointsAllowed = orderCustomerState.customerType === "MEMBER" && orderCustomerState.memberUser
        ? Math.min(Number(orderCustomerState.memberUser.points || 0), Math.max(0, subtotal - tierAndVoucherDisc))
        : 0;
    const pointsDisc = Math.min(Number(orderCustomerState.usedPoints || 0), maxPointsAllowed);
    const totalDiscount = tierAndVoucherDisc + pointsDisc;
    const finalAmount = Math.max(0, subtotal - totalDiscount);

    totalPrice.innerHTML = finalAmount.toLocaleString("vi-VN") + "đ";
    refreshEligibleVoucherOptions(subtotal);
    updatePricingBreakdownUI(subtotal, totalDiscount, finalAmount);
}

const VOUCHER_TIER_RANK = { ALL: -1, GUEST: -1, MEMBER: 0, SILVER: 1, GOLD: 2, VIP: 3 };

function getCurrentCartUserTier() {
    if (orderCustomerState.customerType === "MEMBER" && orderCustomerState.memberUser) {
        return String(orderCustomerState.memberUser.tier || "MEMBER").toUpperCase();
    }
    return "GUEST";
}

function getClientVoucherTierRule(voucher) {
    const code = String(voucher?.code || "").toUpperCase();
    const requiredTier = String(voucher?.requiredTier || (
        code.startsWith("VIP") ? "VIP" :
        code.startsWith("GOLD") ? "GOLD" :
        (code.startsWith("SILVER") || code === "SUSHI50K") ? "SILVER" : "ALL"
    )).toUpperCase();
    const tierNote = voucher?.tierNote || (
        requiredTier === "VIP" ? "Chỉ dành cho hạng VIP (≥ 100.000 điểm)" :
        requiredTier === "GOLD" ? "Dành cho hạng GOLD trở lên (≥ 40.000 điểm)" :
        requiredTier === "SILVER" ? "Dành cho hạng SILVER trở lên (≥ 10.000 điểm)" :
        "Áp dụng cho tất cả khách hàng"
    );
    return { requiredTier, tierNote };
}

function isVoucherTierAllowed(voucher) {
    const { requiredTier } = getClientVoucherTierRule(voucher);
    if (requiredTier === "ALL") return true;
    const userRank = VOUCHER_TIER_RANK[getCurrentCartUserTier()] ?? -1;
    const reqRank = VOUCHER_TIER_RANK[requiredTier] ?? -1;
    return userRank >= reqRank;
}

function refreshEligibleVoucherOptions(subtotal) {
    const selectEl = document.getElementById("voucherSelectDropdown");
    const statusEl = document.getElementById("voucherStatusText");
    if (!selectEl) return;

    const currentVal = orderCustomerState.voucherCode || "";
    const eligibleList = availableVouchers.filter(v =>
        subtotal > 0 && subtotal >= Number(v.minOrderValue || 0) && isVoucherTierAllowed(v)
    );

    selectEl.innerHTML = `<option value="">-- Chọn Voucher (${eligibleList.length}/${availableVouchers.length} mã dùng được) --</option>` +
        availableVouchers.map(v => {
            const minVal = Number(v.minOrderValue || 0);
            const tierOk = isVoucherTierAllowed(v);
            const { requiredTier } = getClientVoucherTierRule(v);
            const amountOk = subtotal > 0 && subtotal >= minVal;
            const isEligible = tierOk && amountOk;
            const needMore = Math.max(0, minVal - subtotal);
            const discLabel = v.discountType === "PERCENT" ? `${Number(v.discountValue)}%` : `${Number(v.discountValue).toLocaleString("vi-VN")}đ`;

            let reason = `Đơn từ ${minVal.toLocaleString("vi-VN")}đ`;
            if (!tierOk) {
                reason = `Chỉ hạng ${requiredTier}`;
            } else if (subtotal > 0 && !amountOk) {
                reason = `Thiếu ${needMore.toLocaleString("vi-VN")}đ`;
            }

            return `<option value="${v.code}" ${!isEligible ? "disabled" : ""} ${currentVal === v.code && isEligible ? "selected" : ""}>
                ${isEligible ? "✅" : "🔒"} ${v.code} (-${discLabel}) • ${reason}
            </option>`;
        }).join("");

    // Nếu mã đang chọn không còn đủ điều kiện hạng hoặc đơn tối thiểu -> tự động gỡ mã và báo ngắn gọn
    if (currentVal) {
        const activeV = availableVouchers.find(v => v.code === currentVal);
        if (activeV) {
            const tierOk = isVoucherTierAllowed(activeV);
            const minVal = Number(activeV.minOrderValue || 0);
            if (!tierOk || subtotal < minVal) {
                orderCustomerState.voucherCode = "";
                orderCustomerState.discountPreview = null;
                const inputEl = document.getElementById("voucherInput");
                if (inputEl) inputEl.value = "";
                if (statusEl) {
                    const { tierNote } = getClientVoucherTierRule(activeV);
                    statusEl.innerHTML = !tierOk
                        ? `<span style="color:#f87171;">🔒 Mã ${currentVal} ${tierNote.toLowerCase()}.</span>`
                        : `<span style="color:#facc15;">⚠️ Cần đơn tối thiểu ${minVal.toLocaleString("vi-VN")}đ để dùng mã ${currentVal}.</span>`;
                }
            }
        }
    }
}

function updatePricingBreakdownUI(subtotal, totalDiscount, finalAmount) {
    const box = document.getElementById("pricingBreakdownBox");
    if (!box) return;

    const isMember = orderCustomerState.customerType === "MEMBER" && orderCustomerState.memberUser;
    const estPoints = isMember && finalAmount > 0 ? Math.max(10, Math.round(finalAmount * 0.01)) : 0;

    box.innerHTML = `
        <div style="display:flex; justify-content:space-between; color:#cbd5e1; font-size:13px;">
            <span>Tạm tính (${cart.reduce((s, i) => s + i.quantity, 0)} món)</span>
            <strong>${subtotal.toLocaleString("vi-VN")}đ</strong>
        </div>
        ${totalDiscount > 0 ? `
            <div style="display:flex; justify-content:space-between; color:#4ade80; font-size:13px;">
                <span>Ưu đãi đã áp dụng</span>
                <strong>-${totalDiscount.toLocaleString("vi-VN")}đ</strong>
            </div>
        ` : ""}
        <div style="display:flex; justify-content:space-between; color:${isMember ? "#facc15" : "#94a3b8"}; font-size:12px;">
            <span>Điểm tích lũy dự kiến</span>
            <strong>${isMember ? `+${estPoints.toLocaleString("vi-VN")} điểm` : "0 điểm (Vãng lai)"}</strong>
        </div>
    `;
}

/*==================================================
        CONTROLS: MEMBER / GUEST + VOUCHER + TABLE
==================================================*/

function mountGuestOrderControls() {
    const cartPanel = document.querySelector(".cart-panel");
    if (!cartPanel || document.getElementById("guestExtraControls")) return;

    const currentTable = JSON.parse(sessionStorage.getItem("appdatmon_table") || "null");
    const totalRow = cartPanel.querySelector(".cart-total");

    const extraDiv = document.createElement("div");
    extraDiv.id = "guestExtraControls";
    extraDiv.style.cssText = "margin-top:12px; display:grid; gap:10px; font-size:13px;";

    const isLoggedInMember = orderCustomerState.customerType === "MEMBER" && orderCustomerState.memberUser;
    const tierRates = { MEMBER: "0%", SILVER: "3%", GOLD: "5%", VIP: "10%" };
    const memberTier = String(orderCustomerState.memberUser?.tier || "MEMBER").toUpperCase();
    const memberPoints = Number(orderCustomerState.memberUser?.points || 0);

    extraDiv.innerHTML = `
        <!-- 1. Thông tin Bàn đã xác thực qua mã QR (Khóa cố định đúng số bàn) -->
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 12px; border-radius:10px; background:rgba(14,165,233,0.14); border:1px solid rgba(56,189,248,0.4); color:#e0f2fe;">
            <div>
                <div style="font-size:11px; color:#7dd3fc; font-weight:600; text-transform:uppercase;">Bàn đã xác thực QR</div>
                <div style="font-size:14px; font-weight:800; color:#fff;">🍽️ Bàn #${currentTable?.tableNumber || "?"} (${currentTable?.capacity || 4} chỗ)</div>
            </div>
            <span style="font-size:11px; padding:3px 8px; border-radius:99px; background:#0369a1; color:#e0f2fe; font-weight:700;">🔒 Cố định</span>
            <input type="hidden" id="orderModeSelect" value="DINE_IN" />
            <input type="hidden" id="menuTableSelect" value="${currentTable?.id || ""}" />
        </div>

        <!-- 2. Thành viên & Điểm thưởng (Gọn 1 khối rõ ràng) -->
        <div style="background:#202026; padding:10px 11px; border-radius:10px; border:1px solid #32323c; display:grid; gap:8px;">
            ${isLoggedInMember ? `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                    <div style="min-width:0;">
                        <div style="font-weight:700; color:#f4f4f5; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                            ⭐ ${orderCustomerState.memberUser.fullName || orderCustomerState.memberUser.username}
                        </div>
                        <div style="font-size:11.5px; color:#a1a1aa; margin-top:2px;">
                            Hạng <strong style="color:#fde047;">${memberTier}</strong> (Giảm ${tierRates[memberTier] || "0%"})
                        </div>
                    </div>
                    <div style="text-align:right; flex-shrink:0;">
                        <div style="font-size:11px; color:#a1a1aa;">Điểm khả dụng</div>
                        <div style="font-weight:800; color:#4ade80; font-size:13px;">${memberPoints.toLocaleString("vi-VN")} đ</div>
                    </div>
                </div>
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding-top:8px; border-top:1px dashed #32323c;">
                    <label for="memberUsePointsInput" style="font-size:12px; color:#cbd5e1;">Đổi điểm (1đ = 1₫)</label>
                    <div style="display:flex; align-items:center; gap:5px;">
                        <input id="memberUsePointsInput" type="number" min="0" max="${memberPoints}" step="1000" value="0" style="width:92px; padding:5px 8px; border-radius:7px; background:#16161b; color:#fde047; border:1px solid #454552; font-weight:700; text-align:right; font-size:12.5px;" />
                    </div>
                </div>
            ` : `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:12px; color:#a1a1aa;">
                    <span>👤 Khách vãng lai</span>
                    <a href="login.html" style="color:#fde047; font-weight:600; text-decoration:none; white-space:nowrap;">Đăng nhập tích điểm →</a>
                </div>
            `}
        </div>

        <!-- 3. Voucher Khuyến Mãi (Có phân quyền hạng rõ ràng) -->
        <div style="background:#202026; padding:10px 11px; border-radius:10px; border:1px solid #32323c; display:grid; gap:7px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-weight:700; color:#f4f4f5; font-size:12.5px;"><i class="fa-solid fa-ticket" style="color:#f59e0b; margin-right:5px;"></i>Mã giảm giá</span>
                <a href="setting.html" style="font-size:11px; color:#38bdf8; text-decoration:none;">Xem quyền lợi hạng</a>
            </div>
            <select id="voucherSelectDropdown" aria-label="Chọn Voucher khuyến mãi" style="padding:8px; border-radius:8px; background:#16161b; color:#fde047; border:1px solid #383842; font-size:12px; font-weight:600;">
                <option value="">-- Chọn Voucher khuyến mãi --</option>
            </select>
            <div style="display:flex; gap:6px;">
                <input id="voucherInput" type="text" placeholder="Nhập mã Voucher..." style="flex:1; min-width:0; padding:7px 9px; border-radius:8px; background:#16161b; color:#fff; border:1px solid #383842; font-size:12px;" />
                <button type="button" id="btnApplyVoucher" style="padding:7px 12px; border-radius:8px; background:#16a34a; color:#fff; border:0; font-weight:700; cursor:pointer; font-size:12px; white-space:nowrap;">Áp mã</button>
            </div>
            <div id="voucherStatusText" style="font-size:11.5px; color:#94a3b8;"></div>
        </div>

        <!-- 4. Ghi chú món ăn -->
        <input id="orderNoteInput" type="text" placeholder="📝 Ghi chú cho bếp (VD: ít cay, không hành...)" style="padding:9px 11px; border-radius:9px; background:#202026; color:#fff; border:1px solid #32323c; font-size:12.5px;" />

        <!-- 5. Tóm tắt giá -->
        <div id="pricingBreakdownBox" style="background:#202026; padding:10px 11px; border-radius:10px; border:1px solid #32323c; display:grid; gap:5px;"></div>
    `;

    if (totalRow) {
        cartPanel.insertBefore(extraDiv, totalRow);
    } else {
        cartPanel.appendChild(extraDiv);
    }

    // Hộp theo dõi đơn hàng trực tiếp tại bàn đặt ở dưới nút Đặt món
    const trackerDiv = document.createElement("div");
    trackerDiv.id = "guestLiveOrderBox";
    trackerDiv.style.cssText = "margin-top:14px; padding:12px; border-radius:12px; background:rgba(15,23,42,0.88); border:1px solid #334155; font-size:13px;";
    cartPanel.appendChild(trackerDiv);

    bindCustomerCartControls();
    refreshEligibleVoucherOptions(getCartSubtotal());

    const activeTableId = Number(document.getElementById("menuTableSelect")?.value || currentTable?.id || 1);
    refreshGuestTableTracker(activeTableId);
    setInterval(() => {
        const tId = Number(document.getElementById("menuTableSelect")?.value || currentTable?.id || 1);
        refreshGuestTableTracker(tId);
    }, 6000);
}

function setCustomerTypeUI(type) {
    orderCustomerState.customerType = type;
    const btnGuest = document.getElementById("btnTypeGuest");
    const btnMember = document.getElementById("btnTypeMember");
    const panel = document.getElementById("memberLookupPanel");

    if (type === "MEMBER") {
        btnMember.style.background = "#ef4444";
        btnMember.style.borderColor = "#ef4444";
        btnMember.style.color = "#ffffff";
        btnGuest.style.background = "#18181b";
        btnGuest.style.borderColor = "#3f3f46";
        btnGuest.style.color = "#cbd5e1";
        panel.style.display = "grid";
    } else {
        btnGuest.style.background = "#ef4444";
        btnGuest.style.borderColor = "#ef4444";
        btnGuest.style.color = "#ffffff";
        btnMember.style.background = "#18181b";
        btnMember.style.borderColor = "#3f3f46";
        btnMember.style.color = "#cbd5e1";
        panel.style.display = "none";
        orderCustomerState.usedPoints = 0;
    }
    refreshDiscountAndRenderCart();
}

function renderVerifiedMemberBadge(member) {
    const badge = document.getElementById("memberVerifiedBadge");
    const ptsWrap = document.getElementById("memberUsePointsWrap");
    if (!badge) return;
    if (!member) {
        badge.innerHTML = `<span style="color:#f87171;">Không tìm thấy thành viên với SĐT này.</span>`;
        if (ptsWrap) ptsWrap.style.display = "none";
        return;
    }
    const tierRates = { MEMBER: "0%", SILVER: "3%", GOLD: "5%", VIP: "10%" };
    const tier = member.tier || "MEMBER";
    badge.innerHTML = `
        <div style="background:#14532d; color:#bbf7d0; padding:7px 9px; border-radius:8px; border:1px solid #22c55e;">
            <div><strong>✅ ${member.fullName}</strong> (${member.phone})</div>
            <div style="font-size:11.5px; margin-top:2px;">Hạng thẻ: <strong style="color:#fde047">${tier} (Ưu đãi -${tierRates[tier] || "0%"})</strong> • Điểm: <strong>${Number(member.points || 0).toLocaleString("vi-VN")} đ</strong></div>
        </div>
    `;
    if (ptsWrap) ptsWrap.style.display = "flex";
}

let memberSearchTimer = null;

async function searchMembersLive(keyword) {
    const listBox = document.getElementById("memberSearchResultsList");
    if (!listBox) return;
    try {
        const members = await api(`/api/ops/members/search?q=${encodeURIComponent(keyword || "")}`);
        if (!Array.isArray(members) || members.length === 0) {
            listBox.style.display = "block";
            listBox.innerHTML = `<div style="padding:6px 8px; color:#94a3b8; font-size:11.5px;">Không tìm thấy thành viên phù hợp.</div>`;
            return;
        }
        listBox.style.display = "grid";
        listBox.innerHTML = members.map(m => `
            <button type="button" class="member-search-option" data-member='${JSON.stringify(m).replace(/'/g, "&apos;")}' style="text-align:left; padding:6px 8px; border-radius:6px; background:#27272a; color:#f4f4f5; border:1px solid #3f3f46; cursor:pointer; font-size:12px; display:flex; justify-content:space-between; align-items:center;">
                <span><strong>${m.fullName || m.username}</strong> (${m.phone || "Chưa có SĐT"})</span>
                <span style="color:#fde047; font-weight:700; font-size:11px;">${m.tier || "MEMBER"} • ${Number(m.points || 0).toLocaleString("vi-VN")}đ</span>
            </button>
        `).join("");

        listBox.querySelectorAll(".member-search-option").forEach(btn => {
            btn.addEventListener("click", async () => {
                try {
                    const userObj = JSON.parse(btn.dataset.member);
                    orderCustomerState.memberUser = userObj;
                    const inputEl = document.getElementById("memberPhoneInput");
                    if (inputEl) inputEl.value = `${userObj.fullName} (${userObj.phone})`;
                    listBox.style.display = "none";
                    renderVerifiedMemberBadge(userObj);
                    showToast(`Đã chọn thành viên: ${userObj.fullName} (Hạng ${userObj.tier || "MEMBER"})`);
                    await refreshDiscountAndRenderCart();
                } catch (_) {}
            });
        });
    } catch (_) {
        listBox.style.display = "none";
    }
}

async function lookupMemberPhone(phoneStr) {
    const cleanPhone = String(phoneStr || "").trim();
    if (!cleanPhone) {
        await searchMembersLive("");
        return;
    }
    try {
        const user = await api(`/api/ops/members/lookup?phone=${encodeURIComponent(cleanPhone)}`);
        orderCustomerState.memberUser = user;
        const listBox = document.getElementById("memberSearchResultsList");
        if (listBox) listBox.style.display = "none";
        renderVerifiedMemberBadge(user);
        showToast(`Đã chọn thành viên: ${user.fullName} (Hạng ${user.tier || "MEMBER"})`);
        await refreshDiscountAndRenderCart();
    } catch (err) {
        orderCustomerState.memberUser = null;
        renderVerifiedMemberBadge(null);
        showToast(err.message || "Không tìm thấy thành viên");
        await refreshDiscountAndRenderCart();
    }
}

function bindCustomerCartControls() {
    document.getElementById("btnTypeGuest")?.addEventListener("click", () => setCustomerTypeUI("GUEST"));
    document.getElementById("btnTypeMember")?.addEventListener("click", () => {
        setCustomerTypeUI("MEMBER");
        searchMembersLive(document.getElementById("memberPhoneInput")?.value || "");
    });

    document.getElementById("memberPhoneInput")?.addEventListener("input", e => {
        clearTimeout(memberSearchTimer);
        const val = e.target.value.trim();
        memberSearchTimer = setTimeout(() => {
            searchMembersLive(val);
        }, 200);
    });

    document.getElementById("memberPhoneInput")?.addEventListener("focus", e => {
        searchMembersLive(e.target.value.trim());
    });

    document.getElementById("btnLookupMember")?.addEventListener("click", () => {
        const phone = document.getElementById("memberPhoneInput")?.value;
        lookupMemberPhone(phone);
    });

    document.querySelectorAll(".quick-member-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const p = btn.dataset.phone;
            const input = document.getElementById("memberPhoneInput");
            if (input) input.value = p;
            lookupMemberPhone(p);
        });
    });

    document.getElementById("memberUsePointsInput")?.addEventListener("input", e => {
        orderCustomerState.usedPoints = Math.max(0, parseInt(e.target.value || "0", 10));
        renderCart();
    });

    document.getElementById("voucherSelectDropdown")?.addEventListener("change", async e => {
        const code = e.target.value;
        const input = document.getElementById("voucherInput");
        if (input) input.value = code;
        orderCustomerState.voucherCode = code;
        await applyVoucherPreview(code);
    });

    document.getElementById("btnApplyVoucher")?.addEventListener("click", async () => {
        const code = document.getElementById("voucherInput")?.value?.trim().toUpperCase() || "";
        orderCustomerState.voucherCode = code;
        await applyVoucherPreview(code);
    });

    document.getElementById("menuTableSelect")?.addEventListener("change", e => {
        const tableId = Number(e.target.value);
        const found = allTablesList.find(t => Number(t.id) === tableId);
        const banner = document.getElementById("qrVerifyBanner");
        if (found) {
            qrTableVerified = true;
            sessionStorage.setItem("appdatmon_table", JSON.stringify(found));
            sessionStorage.setItem("appdatmon_table_qr", String(found.qrCode || found.tableNumber));
            if (banner) banner.style.display = "none";
            refreshGuestTableTracker(found.id);
        } else {
            qrTableVerified = false;
            sessionStorage.removeItem("appdatmon_table");
            if (banner) banner.style.display = "block";
            refreshGuestTableTracker(0);
        }
    });
}

async function applyVoucherPreview(code) {
    const statusEl = document.getElementById("voucherStatusText");
    if (!code) {
        orderCustomerState.voucherCode = "";
        if (statusEl) statusEl.innerHTML = "";
        await refreshDiscountAndRenderCart();
        return;
    }
    const subtotal = getCartSubtotal();
    if (subtotal <= 0) {
        if (statusEl) statusEl.innerHTML = `<span style="color:#facc15;">Đã chọn mã ${code}. Hãy thêm món vào giỏ để tính giảm giá!</span>`;
        return;
    }
    try {
        const res = await api("/api/ops/discount/preview", {
            method: "POST",
            body: JSON.stringify({
                subtotal,
                voucherCode: code,
                user_id: orderCustomerState.customerType === "MEMBER" ? orderCustomerState.memberUser?.id : undefined
            })
        });
        orderCustomerState.discountPreview = res;
        if (statusEl) {
            statusEl.innerHTML = `<span style="color:#4ade80;">✅ Đã áp dụng mã <b>${code}</b>: Giảm <b>${Number(res.voucherDiscount || 0).toLocaleString("vi-VN")}đ</b></span>`;
        }
        renderCart();
    } catch (err) {
        orderCustomerState.voucherCode = "";
        orderCustomerState.discountPreview = null;
        if (statusEl) {
            statusEl.innerHTML = `<span style="color:#f87171;">❌ ${err.message}</span>`;
        }
        renderCart();
    }
}

/*==================================================
        CHECKOUT (HỖ TRỢ CẢ GUEST & MEMBER + VOUCHER)
==================================================*/
async function checkout() {
    if (cart.length === 0) {
        showToast("Giỏ hàng đang trống.");
        return;
    }

    const orderMode = document.getElementById("orderModeSelect")?.value || "DINE_IN";
    const voucherCode = (document.getElementById("voucherInput")?.value || orderCustomerState.voucherCode || "").trim().toUpperCase();
    const customNote = document.getElementById("orderNoteInput")?.value?.trim() || "";
    const isMember = orderCustomerState.customerType === "MEMBER";

    if (isMember && !orderCustomerState.memberUser) {
        const phoneInputVal = document.getElementById("memberPhoneInput")?.value?.trim();
        if (phoneInputVal) {
            await lookupMemberPhone(phoneInputVal);
        }
        if (!orderCustomerState.memberUser) {
            showToast("Vui lòng nhập SĐT thành viên và bấm 'Tìm' hoặc chuyển sang Khách vãng lai.");
            return;
        }
    }

    // Luồng 1: Đặt hàng Web Delivery
    if (orderMode === "DELIVERY") {
        const deliveryAddress = prompt("Nhập địa chỉ giao hàng tận nơi:");
        if (!deliveryAddress) return;
        const recipientPhone = prompt("Nhập số điện thoại người nhận:", orderCustomerState.memberUser?.phone || "");
        if (!recipientPhone) return;

        try {
            const result = await api("/api/ops/delivery/order", {
                method: "POST",
                body: JSON.stringify({
                    user_id: isMember ? orderCustomerState.memberUser?.id : null,
                    items: cart.map(item => ({ product_id: item.id, quantity: item.quantity, note: item.note || "" })),
                    deliveryAddress,
                    recipientPhone,
                    voucherCode: voucherCode || null,
                    note: customNote,
                    paymentMethod: "PAYOS"
                })
            });
            showToast(result.message || "Đặt đơn giao hàng thành công!");
            cart = [];
            renderCart();
        } catch (error) {
            showToast(error.message);
        }
        return;
    }

    // Luồng 2: Khách ăn tại bàn (Guest hoặc Member) — bắt buộc đã xác thực/chọn bàn (MP-06)
    const rawTableVal = document.getElementById("menuTableSelect")?.value || JSON.parse(sessionStorage.getItem("appdatmon_table") || "{}")?.id || "";
    const selectedTableId = Number(rawTableVal);
    if (!selectedTableId) {
        showToast("Vui lòng quét mã QR trên bàn hoặc chọn đúng số bàn trước khi gửi đơn!");
        document.getElementById("menuTableSelect")?.focus();
        return;
    }

    const body = {
        table_id: selectedTableId,
        customerType: isMember ? "MEMBER" : "GUEST",
        user_id: isMember ? orderCustomerState.memberUser?.id : null,
        customerPhone: isMember ? orderCustomerState.memberUser?.phone : null,
        used_points: isMember ? Number(orderCustomerState.usedPoints || 0) : 0,
        voucherCode: voucherCode || null,
        items: cart.map(item => ({
            product_id: item.id,
            quantity: item.quantity,
            note: item.note || ""
        })),
        note: `${customNote || "Đặt món tại bàn"}${isMember ? ` [MEMBER:${orderCustomerState.memberUser?.phone}]` : " [GUEST]"}${voucherCode ? ` [VOUCHER:${voucherCode}]` : ""}`
    };

    try {
        const result = await api("/api/orders", {
            method: "POST",
            body: JSON.stringify(body)
        });
        showToast(result.message || "Đã gửi đơn xuống bếp thành công!");
        cart = [];
        orderCustomerState.usedPoints = 0;
        const ptsInput = document.getElementById("memberUsePointsInput");
        if (ptsInput) ptsInput.value = "0";
        renderCart();
        refreshGuestTableTracker(selectedTableId);
    } catch (error) {
        console.error("Checkout error:", error);
        showToast(error.message);
    }
}

async function refreshGuestTableTracker(tableId) {
    const box = document.getElementById("guestLiveOrderBox");
    if (!box) return;
    if (!tableId) {
        box.innerHTML = `<span style="color:#94a3b8;">Vui lòng quét mã QR hoặc chọn bàn để theo dõi đơn hàng trực tiếp.</span>`;
        return;
    }
    try {
        const orders = await api(`/api/orders/table/${tableId}`);
        if (!orders || !orders.length) {
            box.innerHTML = `<span style="color:#94a3b8;">Chưa có món nào đang chế biến tại Bàn #${tableId}.</span>`;
            return;
        }
        const stMap = {
            PENDING: "⏳ Chờ xác nhận",
            CONFIRMED: "✅ Đã xác nhận",
            PREPARING: "🔥 Bếp đang nấu",
            READY: "🍽️ Đã xong (Sẵn sàng phục vụ)"
        };
        box.innerHTML = `
            <div style="font-weight:700; color:#38bdf8; margin-bottom:6px;">📡 Đơn đang phục vụ tại Bàn #${tableId}</div>
            ${orders.map(o => `
                <div style="padding:6px 0; border-bottom:1px dashed #334155;">
                    <div><strong>Đơn #${o.id}</strong>: <span style="color:#fde047;">${stMap[o.status] || o.status}</span></div>
                    <div style="font-size:12px; color:#cbd5e1;">
                        Thành tiền: <strong>${Number(o.finalPrice).toLocaleString("vi-VN")}đ</strong>
                        ${Number(o.discountAmount) > 0 ? `<span style="color:#4ade80"> (Đã giảm ${Number(o.discountAmount).toLocaleString("vi-VN")}đ)</span>` : ""}
                    </div>
                </div>
            `).join("")}
            <button type="button" onclick="window.requestTablePayment(${orders[0].id}, ${tableId})" style="margin-top:8px; width:100%; padding:9px; border-radius:8px; border:0; background:#16a34a; color:#fff; font-weight:700; cursor:pointer;">
                💳 Gọi nhân viên thanh toán (Tiền mặt / QR)
            </button>
        `;
    } catch (e) {
        console.warn("Load live table tracker error:", e);
        box.innerHTML = `
            <div style="color:#fca5a5; font-size:12.5px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <span>⚠️ Không thể tải trạng thái đơn tại Bàn #${tableId}.</span>
                <button type="button" onclick="refreshGuestTableTracker(${Number(tableId)})" style="padding:4px 8px; border-radius:6px; background:#334155; color:#fff; font-size:11.5px; cursor:pointer;">Thử lại</button>
            </div>
        `;
    }
}

window.requestTablePayment = async function(orderId, tableId) {
    try {
        const res = await api(`/api/orders/${orderId}/request-payment`, {
            method: "POST",
            body: JSON.stringify({ tableId })
        });
        showToast(res.message || "Đã gửi yêu cầu thanh toán tới Thu ngân!");
    } catch (err) {
        showToast(err.message || "Không thể gửi yêu cầu thanh toán lúc này.");
    }
};
