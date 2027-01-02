/*==================================================
                VERIFY TABLE QR / TABLE PARAM (MP-06)
==================================================*/
let qrTableVerified = false;
let qrErrorMessage = "";

async function verifyTableQr() {
    const params = new URLSearchParams(window.location.search);
    const explicitQr = params.get("qr") || params.get("table") || params.get("tableId");
    const resIdParam = params.get("resId");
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

        // Khóa gọi món từ xa nếu bàn đang ở trạng thái Cần dọn sau khi thanh toán
        if (String(table.status || "").toUpperCase() === "CLEANING") {
            throw new Error(`Bàn #${table.tableNumber} vừa thanh toán xong và đang chờ dọn. Phiên gọi món cũ đã được khóa.`);
        }

        // Nếu mở từ nút "Gọi món" trong lịch sử đặt bàn (?resId=...), kiểm tra đơn đặt bàn đã COMPLETED/CANCELLED chưa
        if (resIdParam) {
            const token = localStorage.getItem("appdatmon_customer_token");
            if (token) {
                try {
                    const myRes = await api("/api/reservations/my-reservations");
                    const matchedRes = Array.isArray(myRes) ? myRes.find(r => String(r.id) === String(resIdParam)) : null;
                    if (matchedRes) {
                        const rSt = String(matchedRes.status || "").toUpperCase();
                        if (rSt === "COMPLETED" || rSt === "CANCELLED" || rSt === "EXPIRED") {
                            throw new Error("Phiên đặt bàn này đã hoàn tất thanh toán. Quyền gọi món từ xa vào bàn cũ đã bị khóa!");
                        }
                    }
                } catch (resErr) {
                    if (resErr.message && resErr.message.includes("đã bị khóa")) throw resErr;
                }
            }
            if (String(table.status || "").toUpperCase() === "AVAILABLE") {
                throw new Error(`Bàn #${table.tableNumber} hiện đã thanh toán và trở về trạng thái Trống. Quyền gọi món từ xa đã đóng.`);
            }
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

    // Đồng bộ điểm/hạng thẻ MỚI NHẤT từ server trước khi tải Voucher (để biết mã nào đã dùng)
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

    await Promise.all([
        loadCategories(),
        loadProducts(),
        loadAvailableVouchers(),
        loadAllTablesForMenu()
    ]);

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
        const params = new URLSearchParams();
        if (orderCustomerState.memberUser?.id) params.set("user_id", String(orderCustomerState.memberUser.id));
        if (orderCustomerState.memberUser?.phone) params.set("phone", String(orderCustomerState.memberUser.phone));
        const qs = params.toString() ? `?${params.toString()}` : "";
        const list = await api(`/api/ops/vouchers${qs}`);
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
        // Lấy toàn bộ thực đơn kể cả món tạm hết để giữ hiển thị làm mờ + nhãn "Tạm hết món"
        products = await api("/api/products");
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
    const isSoldOut = product.isAvailable === false || (product.stock != null && Number(product.stock) <= 0);
    const vipBadge = product.isSecretMenu
        ? `<span style="position:absolute; top:12px; right:12px; background:linear-gradient(135deg,#f59e0b,#d97706); color:#fff; font-size:11px; font-weight:800; padding:4px 10px; border-radius:99px; box-shadow:0 4px 10px rgba(0,0,0,0.3); z-index:2">👑 VIP Secret</span>`
        : "";
    const soldOutBadge = isSoldOut
        ? `<span style="position:absolute; top:12px; left:12px; background:rgba(220,38,38,0.94); color:#fff; font-size:11.5px; font-weight:800; padding:5px 11px; border-radius:99px; box-shadow:0 4px 10px rgba(0,0,0,0.35); z-index:2">🚫 Tạm hết món</span>`
        : "";

    productGrid.innerHTML += `
        <div class="product-card ${isSoldOut ? "product-card-soldout" : ""}" style="${isSoldOut ? "opacity:0.56; filter:grayscale(0.55);" : ""}">
            <div class="product-image" style="position:relative">
                ${soldOutBadge}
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
                    ${IS_CATALOG_ONLY ? (
                        isSoldOut
                            ? `<span style="font-size:11.5px; padding:4px 9px; border-radius:99px; background:rgba(239,68,68,0.18); color:#f87171; font-weight:700;">Tạm hết món</span>`
                            : `<span style="font-size:11.5px; padding:4px 9px; border-radius:99px; background:rgba(34,197,94,0.14); color:#4ade80; font-weight:600;">Phục vụ tại quán</span>`
                    ) : (
                        isSoldOut
                            ? `<button class="add-cart" disabled title="Món hiện đang tạm hết" style="opacity:0.55; cursor:not-allowed; background:#52525b; color:#e4e4e7;"><i class="fa-solid fa-ban"></i></button>`
                            : `<button class="add-cart" onclick="addToCart(${product.id})" title="Thêm vào giỏ hàng"><i class="fa-solid fa-cart-plus"></i></button>`
                    )}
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
    if (product.isAvailable === false || (product.stock != null && Number(product.stock) <= 0)) {
        showToast(`Món "${product.name}" hiện đang tạm hết, mong quý khách thông cảm!`);
        return;
    }

    const item = cart.find(i => Number(i.id) === Number(id));
    if (item) {
        item.quantity++;
    } else {
        cart.push({ ...product, quantity: 1 });
    }
    // Khách bắt đầu gọi món lượt/bữa mới -> dọn sạch thông báo thanh toán cũ (nếu có)
    const activeTblId = Number(document.getElementById("menuTableSelect")?.value || JSON.parse(sessionStorage.getItem("appdatmon_table") || "{}")?.id || 0);
    if (activeTblId) {
        sessionStorage.removeItem(`appdatmon_last_paid_${activeTblId}`);
        const paidBox = document.getElementById("guestLiveOrderBox");
        if (paidBox && paidBox.dataset.showingPaid === "1") {
            paidBox.dataset.showingPaid = "0";
            paidBox.innerHTML = `<span style="color:#94a3b8;">Chưa có món nào đang chế biến tại Bàn #${activeTblId}.</span>`;
        }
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

let menuCartSyncTimer = null;
function syncMenuCartToDb() {
    if (typeof isLogin !== "function" || !isLogin()) return;
    if (menuCartSyncTimer) clearTimeout(menuCartSyncTimer);
    menuCartSyncTimer = setTimeout(() => {
        api("/api/cart", {
            method: "PUT",
            body: JSON.stringify({
                items: cart.map(i => ({
                    product_id: Number(i.id),
                    quantity: Number(i.quantity || 1),
                    note: i.note || ""
                }))
            })
        }).catch(() => {});
    }, 400);
}

async function refreshDiscountAndRenderCart() {
    syncMenuCartToDb();
    const subtotal = getCartSubtotal();
    if (subtotal > 0 && (orderCustomerState.voucherCode || (orderCustomerState.customerType === "MEMBER" && orderCustomerState.memberUser))) {
        try {
            const res = await api("/api/ops/discount/preview", {
                method: "POST",
                body: JSON.stringify({
                    subtotal,
                    voucherCode: orderCustomerState.voucherCode || undefined,
                    user_id: orderCustomerState.customerType === "MEMBER" ? orderCustomerState.memberUser?.id : undefined,
                    phone: orderCustomerState.customerType === "MEMBER" ? orderCustomerState.memberUser?.phone : undefined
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
        updatePricingBreakdownUI(0, 0, 0, 0);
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

    // Điểm tích lũy chỉ cộng dồn để xét thăng hạng (không trừ điểm), cộng thuế VAT 8%
    const totalDiscount = Number(orderCustomerState.discountPreview?.totalDiscount || 0);
    const taxableAmount = Math.max(0, subtotal - totalDiscount);
    const vatAmount = Number(orderCustomerState.discountPreview?.vatAmount ?? Math.round(taxableAmount * 0.08));
    const finalAmount = taxableAmount + vatAmount;

    totalPrice.innerHTML = finalAmount.toLocaleString("vi-VN") + "đ";
    refreshEligibleVoucherOptions(subtotal);
    updatePricingBreakdownUI(subtotal, totalDiscount, vatAmount, finalAmount);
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
    const requiredTier = String(voucher?.requiredTier || voucher?.minTier || (
        code.startsWith("VIP") ? "VIP" :
        code.startsWith("GOLD") ? "GOLD" :
        (code.startsWith("SILVER") || code === "SUSHI50K") ? "SILVER" : "ALL"
    )).toUpperCase();
    const tierNote = voucher?.tierNote || (
        requiredTier === "VIP" ? "Chỉ dành cho hạng VIP (≥ 100.000 điểm)" :
        requiredTier === "GOLD" ? "Dành cho hạng GOLD trở lên (≥ 40.000 điểm)" :
        requiredTier === "SILVER" ? "Dành cho hạng SILVER trở lên (≥ 10.000 điểm)" :
        requiredTier === "MEMBER" ? "Dành cho thành viên đã đăng ký" :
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
        !v.alreadyUsed && subtotal > 0 && subtotal >= Number(v.minOrderValue || 0) && isVoucherTierAllowed(v)
    );

    selectEl.innerHTML = `<option value="">-- Chọn Voucher (${eligibleList.length}/${availableVouchers.length} mã dùng được) --</option>` +
        availableVouchers.map(v => {
            const minVal = Number(v.minOrderValue || 0);
            const tierOk = isVoucherTierAllowed(v);
            const { requiredTier } = getClientVoucherTierRule(v);
            const amountOk = subtotal > 0 && subtotal >= minVal;
            const used = Boolean(v.alreadyUsed);
            const isEligible = !used && tierOk && amountOk;
            const needMore = Math.max(0, minVal - subtotal);
            const discLabel = v.discountType === "PERCENT" ? `${Number(v.discountValue)}%` : `${Number(v.discountValue).toLocaleString("vi-VN")}đ`;

            let reason = `Đơn từ ${minVal.toLocaleString("vi-VN")}đ`;
            if (used) {
                reason = "Đã dùng (1 lần/mã)";
            } else if (!tierOk) {
                reason = `Chỉ hạng ${requiredTier}`;
            } else if (subtotal > 0 && !amountOk) {
                reason = `Thiếu ${needMore.toLocaleString("vi-VN")}đ`;
            }

            return `<option value="${v.code}" ${!isEligible ? "disabled" : ""} ${currentVal === v.code && isEligible ? "selected" : ""}>
                ${isEligible ? "✅" : "🔒"} ${v.code} (-${discLabel}) • ${reason}
            </option>`;
        }).join("");

    // Nếu mã đang chọn không còn đủ điều kiện -> tự động gỡ mã và báo ngắn gọn
    if (currentVal) {
        const activeV = availableVouchers.find(v => v.code === currentVal);
        if (activeV) {
            const tierOk = isVoucherTierAllowed(activeV);
            const minVal = Number(activeV.minOrderValue || 0);
            if (activeV.alreadyUsed || !tierOk || subtotal < minVal) {
                orderCustomerState.voucherCode = "";
                orderCustomerState.discountPreview = null;
                const inputEl = document.getElementById("voucherInput");
                if (inputEl) inputEl.value = "";
                if (statusEl) {
                    const { tierNote } = getClientVoucherTierRule(activeV);
                    statusEl.innerHTML = activeV.alreadyUsed
                        ? `<span style="color:#f87171;">🔒 Bạn đã sử dụng mã ${currentVal} trước đó (mỗi tài khoản tối đa 1 lần/mã).</span>`
                        : !tierOk
                            ? `<span style="color:#f87171;">🔒 Mã ${currentVal} ${tierNote.toLowerCase()}.</span>`
                            : `<span style="color:#facc15;">⚠️ Cần đơn tối thiểu ${minVal.toLocaleString("vi-VN")}đ để dùng mã ${currentVal}.</span>`;
                }
            }
        }
    }
}

function updatePricingBreakdownUI(subtotal, totalDiscount, vatAmount, finalAmount) {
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
        <div style="display:flex; justify-content:space-between; color:#38bdf8; font-size:13px;">
            <span>Thuế GTGT (VAT 8%)</span>
            <strong>+${Number(vatAmount || 0).toLocaleString("vi-VN")}đ</strong>
        </div>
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
                        <div style="font-size:11px; color:#a1a1aa;">Điểm tích lũy</div>
                        <div style="font-weight:800; color:#4ade80; font-size:13px;">${memberPoints.toLocaleString("vi-VN")} điểm</div>
                    </div>
                </div>
                <div style="font-size:11.5px; color:#94a3b8; padding-top:7px; border-top:1px dashed #32323c; line-height:1.45;">
                    🏆 Điểm chỉ cộng dồn để xét thăng hạng & mở khóa Voucher (không trừ điểm, không tuột hạng).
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
    }, 4000);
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
                user_id: orderCustomerState.customerType === "MEMBER" ? orderCustomerState.memberUser?.id : undefined,
                phone: orderCustomerState.customerType === "MEMBER" ? orderCustomerState.memberUser?.phone : undefined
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
        CHECKOUT (HỖ TRỢ CẢ GUEST & MEMBER + VOUCHER + CHỐNG SPAM CLICK)
==================================================*/
let isSubmittingOrder = false;
let orderCooldownUntil = 0;
let isRequestingPayment = false;
let paymentCooldownTimer = null;

function getPaymentCooldownKey(tableId) {
    return `appdatmon_pay_req_cd_${tableId || "0"}`;
}

function getRemainingPaymentCooldown(tableId) {
    const until = Number(sessionStorage.getItem(getPaymentCooldownKey(tableId)) || 0);
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

function syncPaymentRequestButtonUI(tableId) {
    const btn = document.getElementById("requestPaymentBtn");
    if (!btn) return;
    const rem = getRemainingPaymentCooldown(tableId);
    if (isRequestingPayment) {
        btn.disabled = true;
        btn.style.opacity = "0.65";
        btn.style.cursor = "not-allowed";
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi yêu cầu thanh toán...`;
        return;
    }
    if (rem > 0) {
        btn.disabled = true;
        btn.style.opacity = "0.65";
        btn.style.cursor = "not-allowed";
        btn.innerHTML = `⏳ Đã gọi Thu ngân (gọi lại sau ${rem}s)`;
        clearTimeout(paymentCooldownTimer);
        paymentCooldownTimer = setTimeout(() => syncPaymentRequestButtonUI(tableId), 1000);
    } else {
        btn.disabled = false;
        btn.style.opacity = "1";
        btn.style.cursor = "pointer";
        btn.innerHTML = `💳 Gọi nhân viên thanh toán (Tiền mặt / QR)`;
    }
}

async function checkout() {
    if (isSubmittingOrder) return;
    const now = Date.now();
    if (now < orderCooldownUntil) {
        const waitSec = Math.ceil((orderCooldownUntil - now) / 1000);
        showToast(`Vui lòng đợi ${waitSec} giây trước khi gửi lượt gọi món tiếp theo.`);
        return;
    }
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

    // Luồng 1: Đặt hàng Web Delivery (không dùng trên trang QR tại bàn)
    if (orderMode === "DELIVERY") {
        showToast("Trang gọi món QR chỉ áp dụng dùng bữa tại bàn.");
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

    const checkoutBtn = document.getElementById("checkoutBtn");
    const origBtnHtml = checkoutBtn ? checkoutBtn.innerHTML : "Gửi đơn xuống Bếp";
    isSubmittingOrder = true;
    if (checkoutBtn) {
        checkoutBtn.disabled = true;
        checkoutBtn.style.opacity = "0.7";
        checkoutBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi đơn...`;
    }

    const body = {
        table_id: selectedTableId,
        source: "CUSTOMER_QR",
        customerType: isMember ? "MEMBER" : "GUEST",
        user_id: isMember ? orderCustomerState.memberUser?.id : null,
        customerPhone: isMember ? orderCustomerState.memberUser?.phone : null,
        used_points: 0,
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
        if (result?.data?.id) {
            sessionStorage.setItem(`appdatmon_tracked_order_${selectedTableId}`, String(result.data.id));
            sessionStorage.removeItem(`appdatmon_last_paid_${selectedTableId}`);
        }
        showToast(result.message || "Đã gửi đơn gọi món! Lễ tân/Thu ngân đang xác nhận bàn để chuyển xuống Bếp.");
        cart = [];
        orderCustomerState.usedPoints = 0;
        orderCustomerState.voucherCode = "";
        orderCustomerState.discountPreview = null;
        orderCooldownUntil = Date.now() + 5000; // Chặn click trùng trong 5 giây
        await loadAvailableVouchers();
        renderCart();
        refreshGuestTableTracker(selectedTableId);

        if (checkoutBtn) {
            let secs = 5;
            checkoutBtn.innerHTML = `✅ Đã gửi đơn (chờ ${secs}s)`;
            const cdInt = setInterval(() => {
                secs--;
                if (secs <= 0) {
                    clearInterval(cdInt);
                    checkoutBtn.disabled = false;
                    checkoutBtn.style.opacity = "1";
                    checkoutBtn.innerHTML = origBtnHtml;
                } else {
                    checkoutBtn.innerHTML = `✅ Đã gửi đơn (chờ ${secs}s)`;
                }
            }, 1000);
        }
    } catch (error) {
        console.error("Checkout error:", error);
        showToast(error.message);
        if (checkoutBtn) {
            checkoutBtn.disabled = false;
            checkoutBtn.style.opacity = "1";
            checkoutBtn.innerHTML = origBtnHtml;
        }
    } finally {
        isSubmittingOrder = false;
    }
}

function showPaymentThankYouModal(info) {
    if (!info || !info.orderId) return;
    const shownKey = `appdatmon_paid_shown_${info.orderId}`;
    if (sessionStorage.getItem(shownKey) === "1") return;
    sessionStorage.setItem(shownKey, "1");

    const methodMap = {
        CASH: "Tiền mặt tại quầy",
        PAYOS: "Chuyển khoản QR / PayOS",
        QR_TRANSFER: "Chuyển khoản VietQR",
        BANK_TRANSFER: "Chuyển khoản ngân hàng"
    };
    const methodLabel = methodMap[String(info.paymentMethod || "").toUpperCase()] || "Đã thanh toán";

    const existing = document.getElementById("customerPaymentSuccessModal");
    if (existing) existing.remove();

    const modal = document.createElement("div");
    modal.id = "customerPaymentSuccessModal";
    modal.style.cssText = "position:fixed; inset:0; z-index:10050; background:rgba(0,0,0,0.78); backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.innerHTML = `
        <div style="background:linear-gradient(180deg,#18181f 0%,#121217 100%); border:1px solid rgba(74,222,128,0.45); border-radius:22px; max-width:440px; width:100%; padding:28px 22px; text-align:center; color:#f4f4f5; box-shadow:0 24px 64px rgba(0,0,0,0.6); animation:fadeIn .25s ease;">
            <div style="width:74px; height:74px; margin:0 auto 14px; border-radius:50%; background:linear-gradient(135deg,#16a34a,#22c55e); display:flex; align-items:center; justify-content:center; font-size:34px; color:#fff; box-shadow:0 10px 28px rgba(34,197,94,0.4);">
                <i class="fa-solid fa-check"></i>
            </div>
            <h2 style="margin:0 0 8px; font-size:22px; color:#4ade80; font-weight:800;">Thanh toán thành công!</h2>
            <p style="margin:0 0 16px; font-size:14.5px; color:#e4e4e7; line-height:1.6;">
                Cảm ơn Quý khách đã tin tưởng và dùng bữa tại <strong>FutureSuShi</strong>! 🍣✨<br>
                Chúc Quý khách thật nhiều niềm vui và hẹn gặp lại Quý khách trong những lần ghé thăm tiếp theo!
            </p>
            <div style="background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.09); border-radius:14px; padding:12px 14px; margin-bottom:18px; display:grid; gap:7px; font-size:13.5px; text-align:left;">
                <div style="display:flex; justify-content:space-between; gap:8px;">
                    <span style="color:#a1a1aa;">Mã hóa đơn:</span>
                    <strong>#${info.orderId} • Bàn #${info.tableNumber}</strong>
                </div>
                <div style="display:flex; justify-content:space-between; gap:8px;">
                    <span style="color:#a1a1aa;">Tổng đã thanh toán:</span>
                    <strong style="color:#4ade80;">${Number(info.finalPrice || 0).toLocaleString("vi-VN")}đ</strong>
                </div>
                <div style="display:flex; justify-content:space-between; gap:8px;">
                    <span style="color:#a1a1aa;">Hình thức:</span>
                    <strong>${methodLabel}</strong>
                </div>
                ${info.isMember && Number(info.pointsEarned || 0) > 0 ? `
                    <div style="display:flex; justify-content:space-between; gap:8px; padding-top:6px; border-top:1px dashed rgba(255,255,255,0.12);">
                        <span style="color:#fde047;">⭐ Điểm tích lũy vừa cộng:</span>
                        <strong style="color:#fde047;">+${Number(info.pointsEarned).toLocaleString("vi-VN")} điểm</strong>
                    </div>
                ` : ""}
            </div>
            <div style="display:grid; gap:9px;">
                <a href="review.html#write-review" class="btn btn-primary" style="display:flex; align-items:center; justify-content:center; gap:8px; text-decoration:none; width:100%;">
                    <i class="fa-solid fa-star"></i> Đánh giá trải nghiệm bữa ăn
                </a>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                    <a href="index.html" class="btn btn-secondary" style="display:flex; align-items:center; justify-content:center; gap:6px; text-decoration:none;">
                        <i class="fa-solid fa-house"></i> Trang chủ
                    </a>
                    <button type="button" id="closePayThankYouBtn" class="btn btn-secondary" style="cursor:pointer;">
                        Đóng
                    </button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
        modal.remove();
        // Nếu khách đóng popup mà không đánh giá -> xóa banner thanh toán cũ để lần ăn sau không hiện lại
        const activeTblId = Number(info.tableId || document.getElementById("menuTableSelect")?.value || JSON.parse(sessionStorage.getItem("appdatmon_table") || "{}")?.id || 0);
        if (activeTblId) {
            window.dismissPaidBanner(activeTblId);
        }
    };
    modal.querySelector("#closePayThankYouBtn")?.addEventListener("click", closeModal);
    modal.addEventListener("click", e => {
        if (e.target === modal) closeModal();
    });

    // Đồng bộ lại điểm trên header nếu khách đã đăng nhập
    if (typeof window.syncHeaderPoints === "function") {
        window.syncHeaderPoints();
    }
}

window.dismissPaidBanner = function(tableId) {
    if (!tableId) return;
    sessionStorage.removeItem(`appdatmon_last_paid_${tableId}`);
    const box = document.getElementById("guestLiveOrderBox");
    if (box && box.dataset.showingPaid === "1") {
        box.dataset.showingPaid = "0";
        box.innerHTML = `<span style="color:#94a3b8;">Chưa có món nào đang chế biến tại Bàn #${tableId}.</span>`;
    }
};

async function refreshGuestTableTracker(tableId) {
    const box = document.getElementById("guestLiveOrderBox");
    if (!box) return;
    if (!tableId) {
        box.dataset.showingPaid = "0";
        box.innerHTML = `<span style="color:#94a3b8;">Vui lòng quét mã QR hoặc chọn bàn để theo dõi đơn hàng trực tiếp.</span>`;
        return;
    }
    try {
        const orders = await api(`/api/orders/table/${tableId}`);
        const trackedKey = `appdatmon_tracked_order_${tableId}`;
        const lastPaidKey = `appdatmon_last_paid_${tableId}`;

        if (!orders || !orders.length) {
            const trackedOrderId = sessionStorage.getItem(trackedKey);
            if (trackedOrderId) {
                try {
                    const payStatus = await api(`/api/orders/table/${tableId}/payment-status?orderId=${encodeURIComponent(trackedOrderId)}`);
                    if (payStatus && payStatus.paid) {
                        sessionStorage.removeItem(trackedKey);
                        const enrichedPaid = { ...payStatus, tableId, shownAt: Date.now() };
                        sessionStorage.setItem(lastPaidKey, JSON.stringify(enrichedPaid));
                        showPaymentThankYouModal(enrichedPaid);
                    }
                } catch (_) {}
            }

            const lastPaidRaw = sessionStorage.getItem(lastPaidKey);
            if (lastPaidRaw) {
                try {
                    const paidInfo = JSON.parse(lastPaidRaw);
                    const ageMs = Date.now() - Number(paidInfo.shownAt || 0);
                    // Tự ẩn sau 60 giây nếu khách không thao tác, đảm bảo bữa ăn sau không hiện lại đơn cũ
                    if (ageMs > 60000) {
                        sessionStorage.removeItem(lastPaidKey);
                    } else {
                        box.dataset.showingPaid = "1";
                        box.innerHTML = `
                            <div style="position:relative; background:rgba(22,163,74,0.16); border:1px solid rgba(74,222,128,0.45); border-radius:12px; padding:12px; text-align:center;">
                                <button type="button" onclick="window.dismissPaidBanner(${Number(tableId)})" aria-label="Đóng thông báo" style="position:absolute; top:6px; right:8px; background:transparent; border:0; color:#a1a1aa; font-size:15px; cursor:pointer; padding:2px 6px;">✕</button>
                                <div style="font-size:15px; font-weight:800; color:#4ade80; margin-bottom:4px; padding-right:18px;">
                                    ✅ Đã thanh toán thành công (Đơn #${paidInfo.orderId})!
                                </div>
                                <div style="font-size:12.5px; color:#e4e4e7; line-height:1.5; margin-bottom:10px;">
                                    Cảm ơn Quý khách đã dùng bữa tại <strong>FutureSuShi</strong>! Hẹn gặp lại Quý khách 🍣✨
                                </div>
                                <div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
                                    <a href="review.html#write-review" style="padding:6px 12px; border-radius:8px; background:#d62828; color:#fff; font-size:12px; font-weight:700; text-decoration:none;">⭐ Gửi đánh giá</a>
                                    <a href="index.html" style="padding:6px 12px; border-radius:8px; background:#334155; color:#fff; font-size:12px; font-weight:700; text-decoration:none;">🏠 Về trang chủ</a>
                                </div>
                            </div>
                        `;
                        return;
                    }
                } catch (_) {
                    sessionStorage.removeItem(lastPaidKey);
                }
            }

            box.dataset.showingPaid = "0";
            box.innerHTML = `<span style="color:#94a3b8;">Chưa có món nào đang chế biến tại Bàn #${tableId}.</span>`;
            return;
        }

        // Lưu lại ID đơn đang phục vụ để tự phát hiện ngay khi Thu ngân xác nhận thanh toán thành công
        box.dataset.showingPaid = "0";
        sessionStorage.setItem(trackedKey, String(orders[0].id));
        sessionStorage.removeItem(lastPaidKey);

        const stMap = {
            PENDING: "⏳ Chờ Lễ tân xác nhận chuyển Bếp",
            CONFIRMED: "✅ Đã chuyển xuống Bếp",
            PREPARING: "🔥 Bếp đang nấu",
            READY: "🍽️ Đã xong (Sẵn sàng phục vụ)"
        };
        box.innerHTML = `
            <div style="font-weight:700; color:#38bdf8; margin-bottom:6px;">📡 Đơn đang phục vụ tại Bàn #${tableId}</div>
            ${orders.map(o => {
                const hasPendingApproval = (o.OrderItems || []).some(it => String(it.status || "").toUpperCase() === "PENDING_APPROVAL");
                const statusLabel = hasPendingApproval ? "🔔 Chờ Lễ tân/Thu ngân duyệt chuyển Bếp" : (stMap[o.status] || o.status);
                return `
                <div style="padding:6px 0; border-bottom:1px dashed #334155;">
                    <div><strong>Đơn #${o.id}</strong>: <span style="color:#fde047;">${statusLabel}</span></div>
                    <div style="font-size:12px; color:#cbd5e1;">
                        Thành tiền: <strong>${Number(o.finalPrice).toLocaleString("vi-VN")}đ</strong>
                        ${Number(o.discountAmount) > 0 ? `<span style="color:#4ade80"> (Đã giảm ${Number(o.discountAmount).toLocaleString("vi-VN")}đ)</span>` : ""}
                    </div>
                </div>
            `;
            }).join("")}
            <button type="button" id="requestPaymentBtn" onclick="window.requestTablePayment(${orders[0].id}, ${tableId})" style="margin-top:8px; width:100%; padding:9px; border-radius:8px; border:0; background:#16a34a; color:#fff; font-weight:700; cursor:pointer;">
                💳 Gọi nhân viên thanh toán (Tiền mặt / QR)
            </button>
        `;
        syncPaymentRequestButtonUI(tableId);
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
    if (isRequestingPayment) return;
    const rem = getRemainingPaymentCooldown(tableId);
    if (rem > 0) {
        showToast(`Bạn vừa gửi yêu cầu thanh toán rồi. Vui lòng đợi ${rem} giây nếu cần gọi lại nhé!`);
        syncPaymentRequestButtonUI(tableId);
        return;
    }

    isRequestingPayment = true;
    syncPaymentRequestButtonUI(tableId);
    try {
        const res = await api(`/api/orders/${orderId}/request-payment`, {
            method: "POST",
            body: JSON.stringify({ tableId })
        });
        sessionStorage.setItem(getPaymentCooldownKey(tableId), String(Date.now() + 60000));
        showToast(res.message || "Đã gửi yêu cầu thanh toán tới Thu ngân!");
    } catch (err) {
        showToast(err.message || "Không thể gửi yêu cầu thanh toán lúc này.");
    } finally {
        isRequestingPayment = false;
        syncPaymentRequestButtonUI(tableId);
    }
};
