/*==================================================
   FUTURESUSHI - ONLINE DELIVERY (L02, L07, L09)
==================================================*/

let dlvProducts = [];
let dlvCategories = [];
let dlvCart = [];
let dlvVouchers = [];
let dlvSelectedVoucher = "";
let dlvDiscountPreview = null;
let dlvSyncTimer = null;
let dlvPollTimer = null;
let dlvActiveOrderId = null;
let dlvSubmitting = false;

const DLV_TIER_RANK = { ALL: -1, GUEST: -1, MEMBER: 0, SILVER: 1, GOLD: 2, VIP: 3 };

function escapeDlvHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getDlvImageUrl(imagePath) {
    if (!imagePath) return "https://images.unsplash.com/photo-1579871494447-9811cf80d66c?w=800";
    if (String(imagePath).startsWith("http")) return imagePath;
    return `${window.location.origin}${String(imagePath).startsWith("/") ? "" : "/"}${imagePath}`;
}

function formatDlvMoney(n) {
    return `${Math.round(Number(n || 0)).toLocaleString("vi-VN")}đ`;
}

function getDlvUserTier() {
    const user = getCurrentUser();
    return String(user?.tier || "MEMBER").toUpperCase();
}

function getDlvSubtotal() {
    return dlvCart.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0);
}

// L07: Tự động đồng bộ giỏ hàng lên CSDL (carts & cart_items)
function scheduleCartDbSync() {
    if (!isLogin()) return;
    const badge = document.getElementById("deliveryCartSyncBadge");
    if (badge) badge.textContent = "Đang lưu...";
    if (dlvSyncTimer) clearTimeout(dlvSyncTimer);
    dlvSyncTimer = setTimeout(async () => {
        try {
            await api("/api/cart", {
                method: "PUT",
                body: JSON.stringify({
                    items: dlvCart.map(i => ({
                        product_id: Number(i.id),
                        quantity: Number(i.quantity),
                        note: i.note || ""
                    }))
                })
            });
            if (badge) badge.textContent = "✓ Đã đồng bộ";
        } catch (err) {
            if (badge) badge.textContent = "";
        }
    }, 350);
}

async function loadSavedCartFromDb() {
    try {
        const res = await api("/api/cart");
        const items = Array.isArray(res?.items) ? res.items : [];
        dlvCart = items
            .filter(i => i.isAvailable !== false && (i.stock == null || Number(i.stock) > 0))
            .map(i => ({
                id: Number(i.product_id || i.id),
                name: i.name,
                price: Number(i.price || 0),
                image: i.image,
                stock: i.stock,
                quantity: Number(i.quantity || 1),
                note: i.note || ""
            }));
        const badge = document.getElementById("deliveryCartSyncBadge");
        if (badge && dlvCart.length > 0) badge.textContent = "✓ Đã khôi phục";
    } catch (_) {
        dlvCart = [];
    }
}

async function loadDeliveryCatalog() {
    const grid = document.getElementById("deliveryProductGrid");
    if (grid) {
        grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:40px; color:#94a3b8;">Đang tải thực đơn giao hàng...</div>`;
    }
    try {
        const [prodRes, catRes] = await Promise.all([
            api("/api/products"),
            api("/api/categories")
        ]);
        dlvProducts = Array.isArray(prodRes) ? prodRes : (prodRes?.data || []);
        dlvCategories = Array.isArray(catRes) ? catRes : (catRes?.data || []);

        const catSel = document.getElementById("deliveryCategorySelect");
        if (catSel) {
            catSel.innerHTML = `<option value="">Tất cả danh mục</option>` +
                dlvCategories.map(c => `<option value="${c.id}">${escapeDlvHtml(c.name)}</option>`).join("");
        }
        renderDeliveryProducts();
    } catch (err) {
        if (grid) {
            grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:40px; color:#f87171;">Không tải được thực đơn: ${escapeDlvHtml(err.message)}</div>`;
        }
    }
}

async function loadDeliveryVouchers() {
    try {
        const user = getCurrentUser();
        const qs = new URLSearchParams();
        if (user?.id) qs.set("user_id", String(user.id));
        if (user?.phone) qs.set("phone", String(user.phone));
        const res = await api(`/api/ops/vouchers?${qs.toString()}`);
        dlvVouchers = Array.isArray(res) ? res : [];
        refreshDeliveryVoucherDropdown();
    } catch (_) {
        dlvVouchers = [];
    }
}

function renderDeliveryProducts() {
    const grid = document.getElementById("deliveryProductGrid");
    if (!grid) return;

    const keyword = String(document.getElementById("deliverySearchInput")?.value || "").trim().toLowerCase();
    const catId = String(document.getElementById("deliveryCategorySelect")?.value || "");

    const filtered = dlvProducts.filter(p => {
        const matchName = !keyword || String(p.name || "").toLowerCase().includes(keyword);
        const matchCat = !catId || String(p.category_id) === catId;
        return matchName && matchCat;
    });

    if (!filtered.length) {
        grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:40px; color:#94a3b8;">Không tìm thấy món ăn phù hợp.</div>`;
        return;
    }

    grid.innerHTML = filtered.map(p => {
        const isSoldOut = p.isAvailable === false || (p.stock != null && Number(p.stock) <= 0);
        return `
            <div class="product-card" style="${isSoldOut ? 'opacity:0.58; filter:grayscale(0.35);' : ''}">
                <div class="product-img" style="position:relative;">
                    <img src="${getDlvImageUrl(p.image)}" alt="${escapeDlvHtml(p.name)}" loading="lazy">
                    ${isSoldOut ? `<span style="position:absolute; top:10px; left:10px; background:rgba(220,38,38,0.92); color:#fff; font-size:11px; font-weight:700; padding:4px 10px; border-radius:99px;">TẠM HẾT</span>` : ""}
                </div>
                <div class="product-body">
                    <h3>${escapeDlvHtml(p.name)}</h3>
                    <p>${escapeDlvHtml(p.description || "Món ăn Nhật Bản tươi ngon chế biến ngay khi đặt.")}</p>
                    <div class="product-footer">
                        <div class="product-price">${formatDlvMoney(p.price)}</div>
                        ${isSoldOut
                            ? `<button type="button" class="add-cart" disabled style="opacity:0.5; cursor:not-allowed; background:#52525b;"><i class="fa-solid fa-ban"></i></button>`
                            : `<button type="button" class="add-cart" onclick="addDeliveryItem(${Number(p.id)})" title="Thêm vào giỏ giao hàng"><i class="fa-solid fa-cart-plus"></i></button>`
                        }
                    </div>
                </div>
            </div>
        `;
    }).join("");
}

window.addDeliveryItem = function (productId) {
    const product = dlvProducts.find(p => Number(p.id) === Number(productId));
    if (!product) return;
    if (product.isAvailable === false || (product.stock != null && Number(product.stock) <= 0)) {
        showToast(`Món "${product.name}" hiện đang tạm hết!`);
        return;
    }
    const existing = dlvCart.find(i => Number(i.id) === Number(productId));
    if (existing) {
        if (product.stock != null && existing.quantity >= Number(product.stock)) {
            showToast(`Món "${product.name}" chỉ còn tối đa ${product.stock} suất!`);
            return;
        }
        existing.quantity++;
    } else {
        dlvCart.push({
            id: Number(product.id),
            name: product.name,
            price: Number(product.price || 0),
            image: product.image,
            stock: product.stock,
            quantity: 1,
            note: ""
        });
    }
    scheduleCartDbSync();
    refreshDeliveryTotals();
    showToast(`Đã thêm "${product.name}" vào giỏ giao hàng.`);
};

window.plusDeliveryItem = function (productId) {
    const item = dlvCart.find(i => Number(i.id) === Number(productId));
    if (!item) return;
    if (item.stock != null && item.quantity >= Number(item.stock)) {
        showToast(`Chỉ còn tối đa ${item.stock} suất cho món này!`);
        return;
    }
    item.quantity++;
    scheduleCartDbSync();
    refreshDeliveryTotals();
};

window.minusDeliveryItem = function (productId) {
    const item = dlvCart.find(i => Number(i.id) === Number(productId));
    if (!item) return;
    item.quantity--;
    if (item.quantity <= 0) {
        dlvCart = dlvCart.filter(i => Number(i.id) !== Number(productId));
    }
    scheduleCartDbSync();
    refreshDeliveryTotals();
};

function refreshDeliveryVoucherDropdown() {
    const sel = document.getElementById("deliveryVoucherSelect");
    if (!sel) return;
    const subtotal = getDlvSubtotal();
    const userRank = DLV_TIER_RANK[getDlvUserTier()] ?? 0;

    const eligible = dlvVouchers.filter(v => {
        const reqTier = String(v.requiredTier || v.minTier || "ALL").toUpperCase();
        const reqRank = DLV_TIER_RANK[reqTier] ?? -1;
        return !v.alreadyUsed && subtotal >= Number(v.minOrderValue || 0) && (reqTier === "ALL" || userRank >= reqRank);
    });

    sel.innerHTML = `<option value="">-- Chọn Voucher (${eligible.length}/${dlvVouchers.length} mã dùng được) --</option>` +
        dlvVouchers.map(v => {
            const reqTier = String(v.requiredTier || v.minTier || "ALL").toUpperCase();
            const reqRank = DLV_TIER_RANK[reqTier] ?? -1;
            const tierOk = reqTier === "ALL" || userRank >= reqRank;
            const minVal = Number(v.minOrderValue || 0);
            const amtOk = subtotal > 0 && subtotal >= minVal;
            const ok = !v.alreadyUsed && tierOk && amtOk;
            const disc = v.discountType === "PERCENT" ? `${v.discountValue}%` : formatDlvMoney(v.discountValue);
            const reason = v.alreadyUsed ? "Đã dùng" : !tierOk ? `Hạng ${reqTier}+` : !amtOk ? `Từ ${formatDlvMoney(minVal)}` : "Khả dụng";
            return `<option value="${escapeDlvHtml(v.code)}" ${ok ? "" : "disabled"} ${dlvSelectedVoucher === v.code && ok ? "selected" : ""}>${ok ? "✅" : "🔒"} ${escapeDlvHtml(v.code)} (-${disc}) • ${reason}</option>`;
        }).join("");
}

async function refreshDeliveryTotals() {
    const subtotal = getDlvSubtotal();
    const user = getCurrentUser();

    if (subtotal > 0) {
        try {
            dlvDiscountPreview = await api("/api/ops/discount/preview", {
                method: "POST",
                body: JSON.stringify({
                    subtotal,
                    voucherCode: dlvSelectedVoucher || undefined,
                    user_id: user?.id,
                    phone: user?.phone
                })
            });
        } catch (err) {
            dlvDiscountPreview = null;
            if (dlvSelectedVoucher) {
                const statusEl = document.getElementById("deliveryVoucherStatus");
                if (statusEl) statusEl.innerHTML = `<span style="color:#f87171;">⚠️ ${escapeDlvHtml(err.message)}</span>`;
                dlvSelectedVoucher = "";
            }
        }
    } else {
        dlvDiscountPreview = null;
    }

    renderDeliveryCart();
}

function renderDeliveryCart() {
    const container = document.getElementById("deliveryCartItems");
    if (!container) return;

    const subtotal = getDlvSubtotal();
    if (!dlvCart.length) {
        container.innerHTML = `<div class="empty-cart">Chưa có món ăn nào trong giỏ giao hàng.</div>`;
    } else {
        container.innerHTML = dlvCart.map(item => `
            <div class="cart-item">
                <div class="cart-info">
                    <h4>${escapeDlvHtml(item.name)}</h4>
                    <span>${formatDlvMoney(item.price)} x ${item.quantity}</span>
                </div>
                <div class="quantity">
                    <button type="button" onclick="minusDeliveryItem(${Number(item.id)})">-</button>
                    <span>${item.quantity}</span>
                    <button type="button" onclick="plusDeliveryItem(${Number(item.id)})">+</button>
                </div>
            </div>
        `).join("");
    }

    const totalDiscount = Number(dlvDiscountPreview?.totalDiscount || 0);
    const taxable = Math.max(0, subtotal - totalDiscount);
    const vatAmount = Number(dlvDiscountPreview?.vatAmount ?? Math.round(taxable * 0.08));
    const finalAmount = taxable + vatAmount;
    const estPoints = finalAmount > 0 ? Math.max(10, Math.round(finalAmount * 0.01)) : 0;

    const subEl = document.getElementById("dlvSubtotal");
    const discEl = document.getElementById("dlvDiscount");
    const vatEl = document.getElementById("dlvVat");
    const ptsEl = document.getElementById("dlvPoints");
    const finalEl = document.getElementById("deliveryFinalPrice");

    if (subEl) subEl.textContent = formatDlvMoney(subtotal);
    if (discEl) discEl.textContent = `-${formatDlvMoney(totalDiscount)}`;
    if (vatEl) vatEl.textContent = formatDlvMoney(vatAmount);
    if (ptsEl) ptsEl.textContent = `+${estPoints.toLocaleString("vi-VN")} điểm`;
    if (finalEl) finalEl.textContent = formatDlvMoney(finalAmount);

    refreshDeliveryVoucherDropdown();
}

async function submitDeliveryOrder() {
    if (dlvSubmitting) return;
    if (!isLogin()) {
        showToast("Vui lòng đăng nhập để đặt giao hàng!");
        return;
    }
    if (!dlvCart.length) {
        showToast("Giỏ hàng đang trống. Hãy chọn ít nhất 1 món ăn!");
        return;
    }

    const address = String(document.getElementById("deliveryAddressInput")?.value || "").trim();
    const phone = String(document.getElementById("deliveryPhoneInput")?.value || "").trim();
    const note = String(document.getElementById("deliveryNoteInput")?.value || "").trim();

    if (address.length < 5) {
        showToast("Vui lòng nhập địa chỉ giao hàng chi tiết (ít nhất 5 ký tự)!");
        document.getElementById("deliveryAddressInput")?.focus();
        return;
    }
    if (!/^(?:\+84|0)[0-9]{8,10}$/.test(phone)) {
        showToast("Số điện thoại người nhận không hợp lệ (VD: 0912345678)!");
        document.getElementById("deliveryPhoneInput")?.focus();
        return;
    }

    dlvSubmitting = true;
    const btn = document.getElementById("submitDeliveryBtn");
    const origText = btn ? btn.innerHTML : "";
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang tạo đơn giao hàng...`;
    }

    try {
        const res = await api("/api/ops/delivery/order", {
            method: "POST",
            body: JSON.stringify({
                deliveryAddress: address,
                recipientPhone: phone,
                note,
                voucherCode: dlvSelectedVoucher || undefined,
                items: dlvCart.map(i => ({
                    product_id: Number(i.id),
                    quantity: Number(i.quantity),
                    note: i.note || ""
                }))
            })
        });

        const createdOrder = res.data;
        dlvCart = [];
        dlvSelectedVoucher = "";
        dlvDiscountPreview = null;
        const vInput = document.getElementById("deliveryVoucherInput");
        if (vInput) vInput.value = "";
        renderDeliveryCart();

        showToast(res.message || "Tạo đơn giao hàng thành công!");
        await loadMyDeliveryOrders();
        await openDeliveryQrPayment(createdOrder.id, res.paymentSummary?.finalPrice || createdOrder.finalPrice, res.paymentQr);
    } catch (err) {
        showToast(err.message || "Không thể tạo đơn giao hàng!");
    } finally {
        dlvSubmitting = false;
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origText;
        }
    }
}

async function openDeliveryQrPayment(orderId, amount, prebuiltQr = null) {
    dlvActiveOrderId = Number(orderId);
    const modal = document.getElementById("deliveryQrModal");
    const subtitle = document.getElementById("deliveryQrSubtitle");
    const body = document.getElementById("deliveryQrBody");
    const statusEl = document.getElementById("deliveryQrPollStatus");
    if (!modal || !body) return;

    modal.classList.remove("hidden");
    if (subtitle) subtitle.textContent = `Đơn Giao Hàng #${orderId} • Số tiền cần thanh toán: ${formatDlvMoney(amount)}`;
    if (statusEl) {
        statusEl.style.color = "#facc15";
        statusEl.textContent = "⏳ Đơn hàng đang ở trạng thái CHỜ THANH TOÁN (UNPAID). Vui lòng quét QR bên trên.";
    }

    let qrData = prebuiltQr;
    if (!qrData) {
        body.innerHTML = `<div style="padding:24px; color:#94a3b8;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tạo mã QR thanh toán...</div>`;
        try {
            qrData = await api(`/api/ops/delivery/my-orders/${Number(orderId)}/payment-qr`, {
                method: "POST"
            });
        } catch (err) {
            body.innerHTML = `<div style="padding:18px; color:#f87171;">Không thể tạo mã QR: ${escapeDlvHtml(err.message)}</div>`;
            return;
        }
    }

    if (qrData.provider === "VIETQR_DIRECT" && qrData.qrCode) {
        body.innerHTML = `
            <img src="${escapeDlvHtml(qrData.qrCode)}" alt="VietQR thanh toán đơn #${orderId}">
            <div style="text-align:left; font-size:13px; background:rgba(255,255,255,0.04); padding:12px; border-radius:12px; line-height:1.6;">
                <div><strong>Ngân hàng:</strong> ${escapeDlvHtml(qrData.bankName || qrData.bankId)}</div>
                <div><strong>Số tài khoản:</strong> ${escapeDlvHtml(qrData.accountNo)}</div>
                <div><strong>Chủ tài khoản:</strong> ${escapeDlvHtml(qrData.accountName)}</div>
                <div><strong>Số tiền:</strong> <span style="color:#4ade80; font-weight:700;">${formatDlvMoney(qrData.amount || amount)}</span></div>
                <div><strong>Nội dung CK:</strong> <code>${escapeDlvHtml(qrData.description || `GIAOHANG DH${orderId}`)}</code></div>
            </div>
        `;
    } else if (qrData.checkoutUrl) {
        body.innerHTML = `
            <div style="padding:16px; background:rgba(56,189,248,0.08); border:1px solid rgba(56,189,248,0.3); border-radius:14px;">
                <p style="font-size:13.5px; margin:0 0 12px;">Cổng thanh toán PayOS đã sẵn sàng cho đơn <strong>#${orderId}</strong> (${formatDlvMoney(qrData.amount || amount)}).</p>
                <a href="${escapeDlvHtml(qrData.checkoutUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary" style="text-decoration:none; display:inline-block;">
                    <i class="fa-solid fa-up-right-from-square"></i> Mở Trang Thanh Toán PayOS
                </a>
            </div>
        `;
    } else {
        body.innerHTML = `<div style="padding:16px; color:#cbd5e1;">Đơn #${orderId} đã tạo thành công. Vui lòng chờ Thu ngân xác nhận thanh toán.</div>`;
    }

    startDeliveryPaymentPolling(orderId);
}

function stopDeliveryPaymentPolling() {
    if (dlvPollTimer) {
        clearInterval(dlvPollTimer);
        dlvPollTimer = null;
    }
}

async function checkDeliveryPaymentStatus(orderId, showToastWhenPending = false) {
    try {
        const res = await api(`/api/ops/delivery/my-orders/${Number(orderId)}/payment-status`);
        const statusEl = document.getElementById("deliveryQrPollStatus");
        if (res?.paid) {
            stopDeliveryPaymentPolling();
            if (statusEl) {
                statusEl.style.color = "#4ade80";
                statusEl.innerHTML = `✅ <strong>Đã thanh toán thành công!</strong> Cảm ơn Quý khách đã đặt món tại FutureSuShi!`;
            }
            showToast(`Đơn giao hàng #${orderId} đã được xác nhận thanh toán thành công!`);
            loadMyDeliveryOrders();
            if (typeof loadHeaderPoints === "function") loadHeaderPoints();
            return true;
        } else if (showToastWhenPending) {
            showToast("Đơn hàng chưa được xác nhận thanh toán. Vui lòng hoàn tất chuyển khoản hoặc đợi ít giây!");
        }
    } catch (_) {}
    return false;
}

function startDeliveryPaymentPolling(orderId) {
    stopDeliveryPaymentPolling();
    dlvPollTimer = setInterval(() => {
        checkDeliveryPaymentStatus(orderId, false);
    }, 4500);
}

async function loadMyDeliveryOrders() {
    const listEl = document.getElementById("myDeliveryOrdersList");
    if (!listEl || !isLogin()) return;

    try {
        const orders = await api("/api/orders/my-orders");
        const deliveries = (Array.isArray(orders) ? orders : []).filter(
            o => String(o.orderType || "").toUpperCase() === "DELIVERY"
        );

        if (!deliveries.length) {
            listEl.innerHTML = `<div style="color:#94a3b8; font-size:14px; padding:16px; border-radius:12px; background:rgba(255,255,255,0.03);">Bạn chưa có đơn giao hàng nào. Hãy chọn món ở trên để đặt giao tận nơi nhé!</div>`;
            return;
        }

        listEl.innerHTML = deliveries.slice(0, 10).map(o => {
            const isPaid = String(o.paymentStatus || "").toUpperCase() === "PAID";
            const isCancelled = String(o.status || "").toUpperCase() === "CANCELLED";
            const pillClass = isCancelled ? "status-cancelled" : (isPaid ? "status-paid" : "status-unpaid");
            const pillText = isCancelled ? "Đã hủy" : (isPaid ? "Đã thanh toán" : "Chờ thanh toán (UNPAID)");
            const itemsSummary = (o.OrderItems || []).map(i => `${i.Product?.name || `Món #${i.product_id}`} x${i.quantity}`).join(", ");
            return `
                <div class="delivery-order-card">
                    <div style="flex:1; min-width:220px;">
                        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:4px;">
                            <strong style="color:#fff;">Đơn Giao Hàng #${o.id}</strong>
                            <span class="status-pill ${pillClass}">${pillText}</span>
                            <span style="font-size:12px; color:#94a3b8;">Trạng thái bếp: ${escapeDlvHtml(o.status)}</span>
                        </div>
                        <div style="font-size:13px; color:#cbd5e1; margin-bottom:4px;">📍 ${escapeDlvHtml(o.deliveryAddress || "Không rõ địa chỉ")} • 📞 ${escapeDlvHtml(o.recipientPhone || o.customerPhone || "")}</div>
                        <div style="font-size:12.5px; color:#94a3b8;">${escapeDlvHtml(itemsSummary || "Chi tiết món ăn")}</div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-size:16px; font-weight:800; color:#facc15; margin-bottom:6px;">${formatDlvMoney(o.finalPrice)}</div>
                        ${!isPaid && !isCancelled ? `
                            <button type="button" class="btn btn-primary" style="padding:7px 14px; font-size:12.5px;" onclick="openDeliveryQrPayment(${Number(o.id)}, ${Number(o.finalPrice || 0)})">
                                <i class="fa-solid fa-qrcode"></i> Thanh toán QR
                            </button>
                        ` : ""}
                    </div>
                </div>
            `;
        }).join("");
    } catch (err) {
        listEl.innerHTML = `<div style="color:#f87171;">Không thể tải lịch sử đơn giao hàng: ${escapeDlvHtml(err.message)}</div>`;
    }
}

document.addEventListener("DOMContentLoaded", async () => {
    const loginGate = document.getElementById("deliveryLoginGate");
    const workspace = document.getElementById("deliveryWorkspace");

    if (!isLogin()) {
        if (loginGate) loginGate.style.display = "block";
        if (workspace) workspace.style.display = "none";
        return;
    }

    if (loginGate) loginGate.style.display = "none";
    if (workspace) workspace.style.display = "block";

    const user = getCurrentUser();
    const phoneInput = document.getElementById("deliveryPhoneInput");
    if (phoneInput && user?.phone) phoneInput.value = user.phone;

    await Promise.all([
        loadDeliveryCatalog(),
        loadSavedCartFromDb(),
        loadDeliveryVouchers(),
        loadMyDeliveryOrders()
    ]);

    await refreshDeliveryTotals();

    document.getElementById("deliverySearchInput")?.addEventListener("input", renderDeliveryProducts);
    document.getElementById("deliveryCategorySelect")?.addEventListener("change", renderDeliveryProducts);

    document.getElementById("deliveryVoucherSelect")?.addEventListener("change", (e) => {
        dlvSelectedVoucher = String(e.target.value || "").trim().toUpperCase();
        const inp = document.getElementById("deliveryVoucherInput");
        if (inp) inp.value = dlvSelectedVoucher;
        const st = document.getElementById("deliveryVoucherStatus");
        if (st) st.textContent = dlvSelectedVoucher ? `✅ Đang áp dụng mã ${dlvSelectedVoucher}` : "";
        refreshDeliveryTotals();
    });

    document.getElementById("applyDeliveryVoucherBtn")?.addEventListener("click", () => {
        const code = String(document.getElementById("deliveryVoucherInput")?.value || "").trim().toUpperCase();
        dlvSelectedVoucher = code;
        const st = document.getElementById("deliveryVoucherStatus");
        if (st) st.textContent = code ? `Đang kiểm tra mã ${code}...` : "Đã gỡ mã giảm giá.";
        refreshDeliveryTotals();
    });

    document.getElementById("submitDeliveryBtn")?.addEventListener("click", submitDeliveryOrder);
    document.getElementById("refreshMyDeliveriesBtn")?.addEventListener("click", loadMyDeliveryOrders);

    const closeModal = () => {
        stopDeliveryPaymentPolling();
        document.getElementById("deliveryQrModal")?.classList.add("hidden");
    };
    document.getElementById("closeDeliveryQrModal")?.addEventListener("click", closeModal);
    document.getElementById("closeDeliveryQrBtn2")?.addEventListener("click", closeModal);
    document.getElementById("checkDeliveryPaidNowBtn")?.addEventListener("click", () => {
        if (dlvActiveOrderId) checkDeliveryPaymentStatus(dlvActiveOrderId, true);
    });
});
