/*==================================================
                BOOKING
==================================================*/

const bookingForm = document.getElementById("bookingForm");
const reservationList = document.getElementById("reservationList");
let matchedMemberForBooking = null;
let phoneCheckTimer = null;
let phoneCheckSeq = 0;
let slotTablesCache = [];
let loadedReservationsCache = [];

function getLocalDateYYYYMMDD(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

/*==================================================
                INIT
==================================================*/

document.addEventListener("DOMContentLoaded", () => {
    if (!bookingForm) return;

    const dateInput = document.getElementById("reservationDate");
    const timeInput = document.getElementById("reservationTime");
    const guestsInput = document.getElementById("numberOfGuests");
    const localToday = getLocalDateYYYYMMDD();

    if (dateInput) {
        dateInput.min = localToday;
        if (!dateInput.value) dateInput.value = localToday;
    }
    if (timeInput && !timeInput.value) {
        const nextHour = new Date(Date.now() + 90 * 60 * 1000);
        const hh = String(Math.min(21, Math.max(8, nextHour.getHours()))).padStart(2, "0");
        timeInput.value = `${hh}:00`;
    }
    if (timeInput) {
        timeInput.min = "08:00";
        timeInput.max = "21:00";
        timeInput.addEventListener("change", () => {
            if (!isWithinBookingHours(timeInput.value)) {
                showToast("⏰ Nhà hàng chỉ nhận đặt bàn trong khung giờ 08:00 – 21:00 hàng ngày!");
            }
        });
    }

    const phoneInput = document.getElementById("phone");
    if (phoneInput && !document.getElementById("bookingPhoneMemberBadge")) {
        const badgeEl = document.createElement("div");
        badgeEl.id = "bookingPhoneMemberBadge";
        badgeEl.style.cssText = "font-size:12.5px; margin-top:4px; color:#94a3b8;";
        badgeEl.textContent = "💡 Nhập SĐT để hệ thống tự động nhận diện Thành viên tích điểm hoặc Khách vãng lai.";
        phoneInput.parentElement.appendChild(badgeEl);

        phoneInput.addEventListener("input", e => {
            clearTimeout(phoneCheckTimer);
            const val = e.target.value.trim();
            phoneCheckTimer = setTimeout(() => checkBookingPhoneMember(val), 250);
        });
    }

    const user = JSON.parse(localStorage.getItem(USER_KEY) || "null");
    if (user) {
        if (document.getElementById("fullName")) document.getElementById("fullName").value = user.fullName || "";
        if (phoneInput && user.phone) {
            phoneInput.value = user.phone;
            checkBookingPhoneMember(user.phone);
        }
    }

    [dateInput, timeInput, guestsInput].forEach(el => {
        el?.addEventListener("change", () => loadAvailableTablesForSelectedSlot());
    });

    document.getElementById("bookingTableSelect")?.addEventListener("change", () => {
        syncTableChipHighlight();
        hideConflictBox();
    });

    bookingForm.addEventListener("submit", submitBooking);
    bindCancelModalEvents();
    loadAvailableTablesForSelectedSlot();
    loadReservations();
});

async function loadAvailableTablesForSelectedSlot(preferredTableId = null) {
    const selectEl = document.getElementById("bookingTableSelect");
    const chipsEl = document.getElementById("bookingTableChips");
    const summaryEl = document.getElementById("slotTableSummary");
    const dateVal = document.getElementById("reservationDate")?.value;
    const timeVal = document.getElementById("reservationTime")?.value;
    const guestsVal = Number(document.getElementById("numberOfGuests")?.value || 2);
    if (!selectEl || !dateVal || !timeVal) return;

    const prevSelected = preferredTableId || selectEl.value;
    const isoTime = `${dateVal} ${timeVal}:00`;

    try {
        const data = await api(`/api/reservations/available-tables?time=${encodeURIComponent(isoTime)}&guests=${guestsVal}`);
        const list = Array.isArray(data?.tables) ? data.tables : [];
        slotTablesCache = list;

        const freeCount = list.filter(t => t.availableForSlot).length;
        if (summaryEl) {
            summaryEl.textContent = `(Còn ${freeCount}/${list.length} bàn trống khung giờ này)`;
        }

        selectEl.innerHTML = `<option value="">-- Chọn bàn mong muốn --</option>` + list.map(t => {
            const label = t.availableForSlot
                ? `✅ Bàn #${t.tableNumber} (${t.capacity} chỗ — Còn trống)`
                : `⛔ Bàn #${t.tableNumber} (${t.capacity} chỗ — ${t.conflictReason || "Đã có người đặt"})`;
            return `<option value="${t.id}" ${String(prevSelected) === String(t.id) ? "selected" : ""}>${label}</option>`;
        }).join("");

        // Nếu chưa chọn bàn -> tự chọn bàn gợi ý đầu tiên còn trống đủ chỗ
        if (!selectEl.value) {
            const firstRec = list.find(t => t.recommended) || list.find(t => t.availableForSlot);
            if (firstRec) selectEl.value = String(firstRec.id);
        }

        if (chipsEl) {
            chipsEl.innerHTML = list.map(t => {
                const isFree = t.availableForSlot;
                const isSelected = String(selectEl.value) === String(t.id);
                return `
                    <button type="button"
                        class="slot-table-chip"
                        data-table-id="${t.id}"
                        data-free="${isFree ? "1" : "0"}"
                        style="padding:6px 10px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer; border:1px solid ${isSelected ? "#facc15" : (isFree ? "#22c55e" : "#ef4444")}; background:${isSelected ? "rgba(250,204,21,0.2)" : (isFree ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)")}; color:${isFree ? "#bbf7d0" : "#fca5a5"};">
                        Bàn #${t.tableNumber} (${t.capacity}p) ${isFree ? "✓" : "✕"}
                    </button>
                `;
            }).join("");

            chipsEl.querySelectorAll(".slot-table-chip").forEach(btn => {
                btn.addEventListener("click", () => {
                    const tid = btn.dataset.tableId;
                    const isFree = btn.dataset.free === "1";
                    selectEl.value = tid;
                    syncTableChipHighlight();
                    if (!isFree) {
                        const suggested = slotTablesCache.filter(x => x.availableForSlot);
                        showConflictSuggestions(
                            `Bàn #${slotTablesCache.find(x => String(x.id) === String(tid))?.tableNumber || tid} đã có người đặt trong khung giờ này. Hãy chọn bàn còn trống bên dưới:`,
                            suggested
                        );
                    } else {
                        hideConflictBox();
                    }
                });
            });
        }
    } catch (err) {
        console.warn("Load slot tables error:", err);
    }
}

function syncTableChipHighlight() {
    const selectedId = document.getElementById("bookingTableSelect")?.value || "";
    document.querySelectorAll(".slot-table-chip").forEach(btn => {
        const isFree = btn.dataset.free === "1";
        const isSel = String(btn.dataset.tableId) === String(selectedId);
        btn.style.borderColor = isSel ? "#facc15" : (isFree ? "#22c55e" : "#ef4444");
        btn.style.background = isSel ? "rgba(250,204,21,0.2)" : (isFree ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)");
    });
}

function showConflictSuggestions(message, suggestedTables = []) {
    const box = document.getElementById("bookingConflictBox");
    if (!box) return;
    box.style.display = "block";
    box.innerHTML = `
        <div style="font-weight:700; margin-bottom:6px;">⚠️ ${message}</div>
        ${suggestedTables.length > 0 ? `
            <div style="font-size:12.5px; color:#fde68a; margin-bottom:6px;">👉 Chọn nhanh bàn còn trống được gợi ý:</div>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
                ${suggestedTables.map(t => `
                    <button type="button" class="pick-suggested-table-btn" data-id="${t.id}" style="padding:6px 12px; border-radius:8px; border:1px solid #4ade80; background:#14532d; color:#bbf7d0; font-weight:700; font-size:12.5px; cursor:pointer;">
                        ✅ Chọn Bàn #${t.tableNumber} (${t.capacity} chỗ)
                    </button>
                `).join("")}
            </div>
        ` : `<div style="font-size:12.5px; color:#fde68a;">Bạn vui lòng chọn khung giờ khác để kiểm tra bàn trống.</div>`}
    `;

    box.querySelectorAll(".pick-suggested-table-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const tid = btn.dataset.id;
            const sel = document.getElementById("bookingTableSelect");
            if (sel) sel.value = tid;
            syncTableChipHighlight();
            hideConflictBox();
            showToast(`Đã chọn sang Bàn #${slotTablesCache.find(x => String(x.id) === String(tid))?.tableNumber || tid}. Bấm "Đặt bàn ngay" để hoàn tất!`);
        });
    });
}

function hideConflictBox() {
    const box = document.getElementById("bookingConflictBox");
    if (box) box.style.display = "none";
}

async function checkBookingPhoneMember(phoneStr) {
    const badgeEl = document.getElementById("bookingPhoneMemberBadge");
    if (!badgeEl) return;
    const reqId = ++phoneCheckSeq;
    const clean = String(phoneStr || "").trim();
    if (clean.length < 6) {
        matchedMemberForBooking = null;
        badgeEl.innerHTML = `<span style="color:#94a3b8;">👤 Khách vãng lai (Nhập SĐT đã đăng ký để đồng bộ Thành viên)</span>`;
        return;
    }
    try {
        const member = await api(`/api/ops/members/lookup?phone=${encodeURIComponent(clean)}`);
        if (reqId !== phoneCheckSeq) return;
        matchedMemberForBooking = member;
        const nameInput = document.getElementById("fullName");
        if (nameInput && !nameInput.value.trim() && member.fullName) {
            nameInput.value = member.fullName;
        }
        badgeEl.innerHTML = `<span style="color:#4ade80; font-weight:600;">⭐ Thành viên: ${member.fullName} (Hạng ${member.tier || "MEMBER"} • ${Number(member.points || 0).toLocaleString("vi-VN")} điểm) — Tự động đồng bộ vào Bàn!</span>`;
    } catch (_) {
        if (reqId !== phoneCheckSeq) return;
        matchedMemberForBooking = null;
        badgeEl.innerHTML = `<span style="color:#facc15;">👤 Khách vãng lai (SĐT chưa đăng ký tài khoản thành viên)</span>`;
    }
}

/*==================================================
            CREATE RESERVATION
==================================================*/

function isWithinBookingHours(timeStr) {
    const match = String(timeStr || "").trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return false;
    const mins = Number(match[1]) * 60 + Number(match[2]);
    return mins >= 8 * 60 && mins <= 21 * 60;
}

let isSubmittingBooking = false;

async function submitBooking(e) {
    e.preventDefault();
    if (isSubmittingBooking) return;
    hideConflictBox();

    const dateVal = document.getElementById("reservationDate").value;
    const timeVal = document.getElementById("reservationTime").value;
    if (!isWithinBookingHours(timeVal)) {
        showToast("⏰ Nhà hàng chỉ nhận đặt bàn trong khung giờ làm việc 08:00 – 21:00! Vui lòng chọn lại giờ.");
        document.getElementById("reservationTime")?.focus();
        return;
    }

    const submitBtn = bookingForm.querySelector('button[type="submit"]');
    const origBtnText = submitBtn ? submitBtn.innerHTML : "";
    isSubmittingBooking = true;
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi đặt bàn...`;
    }

    const user = JSON.parse(localStorage.getItem(USER_KEY) || "null");
    const effectiveUserId = user?.id || matchedMemberForBooking?.id || null;
    const chosenTableId = document.getElementById("bookingTableSelect")?.value;

    const body = {
        guestName: document.getElementById("fullName").value.trim(),
        guestPhone: document.getElementById("phone").value.trim(),
        reservationTime: `${dateVal} ${timeVal}:00`,
        numberOfGuests: Number(document.getElementById("numberOfGuests").value),
        table_id: chosenTableId ? Number(chosenTableId) : undefined,
        note: document.getElementById("note").value.trim(),
        user_id: effectiveUserId
    };

    try {
        const token = localStorage.getItem(TOKEN_KEY);
        const res = await fetch(`${API_BASE}/api/reservations`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify(body)
        });
        const data = await res.json().catch(() => ({}));

        if (res.status === 409 && data.conflict) {
            showConflictSuggestions(data.message, data.suggestedTables || []);
            showToast(data.message);
            await loadAvailableTablesForSelectedSlot(chosenTableId);
            return;
        }

        if (!res.ok) {
            showToast(data.message || "Không thể đặt bàn lúc này.");
            return;
        }

        showToast(data.message || "Đặt bàn thành công!");
        const savedDate = dateVal;
        const savedTime = timeVal;
        const savedPhone = body.guestPhone;
        bookingForm.reset();

        document.getElementById("reservationDate").value = savedDate;
        document.getElementById("reservationTime").value = savedTime;
        if (user) {
            document.getElementById("fullName").value = user.fullName || "";
            if (user.phone) document.getElementById("phone").value = user.phone;
        } else if (savedPhone) {
            document.getElementById("phone").value = savedPhone;
        }

        await loadAvailableTablesForSelectedSlot();
        await loadReservations();
    } catch (error) {
        console.error(error);
        showToast(error.message || "Lỗi kết nối máy chủ.");
    } finally {
        isSubmittingBooking = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = origBtnText || "Đặt bàn ngay";
        }
    }
}

/*==================================================
            HISTORY
==================================================*/

async function loadReservations() {
    const token = localStorage.getItem(TOKEN_KEY);

    try {
        if (token) {
            const data = await api("/api/reservations/my-reservations");
            loadedReservationsCache = Array.isArray(data) ? data : [];
            renderReservations(loadedReservationsCache);
            return;
        }

        reservationList.innerHTML = `
            <div class="empty">
                Vui lòng <a href="login.html" style="color:#facc15; text-decoration:underline;">Đăng nhập</a> để xem và quản lý lịch sử đặt bàn của bạn.
            </div>
        `;
    } catch (error) {
        console.log(error);
    }
}

function renderReservations(list) {
    reservationList.innerHTML = "";
    if (!list.length) {
        reservationList.innerHTML = `<div class="empty">Chưa có lịch đặt bàn.</div>`;
        return;
    }
    list.forEach(renderReservation);
}

function renderReservation(item) {
    const isMember = Boolean(item.isMember || item.user_id || item.User);
    const memberBadge = isMember
        ? `<span style="display:inline-block; padding:3px 9px; border-radius:99px; background:rgba(244,180,0,0.18); color:#fde047; font-size:11.5px; font-weight:700; margin-bottom:8px;">⭐ Thành viên (${item.memberTier || item.User?.tier || "MEMBER"})</span>`
        : `<span style="display:inline-block; padding:3px 9px; border-radius:99px; background:rgba(255,255,255,0.08); color:#cbd5e1; font-size:11.5px; font-weight:600; margin-bottom:8px;">👤 Khách vãng lai</span>`;

    const st = String(item.status || "").toUpperCase();
    const tableNum = item.table?.tableNumber || item.Table?.tableNumber || item.table_id;
    const canCancel = st === "PENDING" || st === "CONFIRMED";
    const minsUntil = (new Date(item.reservationTime).getTime() - Date.now()) / 60000;
    const isTooClose = minsUntil >= 0 && minsUntil < 30;

    reservationList.innerHTML += `
    <div class="reservation-item">
        ${memberBadge}
        <h4>
            ${formatDate(item.reservationTime)} ${tableNum ? `• Bàn #${tableNum}` : ""}
        </h4>
        <p>🕒 Giờ hẹn dùng bữa: <strong>${formatTime(item.reservationTime)}</strong></p>
        <p>👥 ${item.numberOfGuests} người</p>
        <p>📞 ${item.guestPhone}</p>
        <p>📝 ${item.note || "Không có"}</p>
        <span class="status ${statusClass(st)}">${statusText(st)}</span>

        ${st === "CHECKED_IN" && tableNum ? `
            <a href="order.html?qr=TABLE_${encodeURIComponent(tableNum)}&resId=${item.id}" class="btn btn-primary" style="display:block; margin-top:12px; width:100%; text-align:center; text-decoration:none; background:linear-gradient(135deg,#16a34a,#15803d); font-weight:700;">
                🍽️ Gọi món ngay (Bàn #${tableNum})
            </a>
        ` : ""}

        ${st === "COMPLETED" ? `
            <div style="margin-top:10px; font-size:12px; color:#94a3b8;">
                🔒 Đã thanh toán & hoàn tất — quyền gọi món từ xa vào bàn cũ đã được khóa.
            </div>
        ` : ""}

        ${canCancel ? (
            isTooClose
                ? `<div style="margin-top:12px; display:grid; gap:6px;">
                        <div style="font-size:12px; color:#fde68a;">⚠️ Sát giờ ăn (còn dưới 30 phút) — liên hệ Lễ tân để hủy:</div>
                        <a href="tel:0909999999" class="btn btn-secondary" style="text-align:center; text-decoration:none; width:100%;">
                            📞 Gọi Hotline 0909 999 999 để hủy bàn
                        </a>
                   </div>`
                : `<button type="button" class="btn btn-secondary" style="margin-top:12px; width:100%;" onclick="openCancelReservationModal(${item.id})">
                        ❌ Hủy đặt bàn (chọn lý do)
                   </button>`
        ) : ""}
    </div>
    `;
}

function statusClass(status) {
    switch (status) {
        case "PENDING": return "pending";
        case "CONFIRMED": return "confirmed";
        case "CHECKED_IN": return "checkedin";
        case "COMPLETED": return "completed";
        case "CANCELLED": return "cancelled";
        default: return "pending";
    }
}

function statusText(status) {
    switch (status) {
        case "PENDING": return "Chờ Lễ tân duyệt";
        case "CONFIRMED": return "Đã duyệt (Đặt trước)";
        case "CHECKED_IN": return "Đã nhận bàn";
        case "COMPLETED": return "Hoàn thành";
        case "CANCELLED": return "Đã hủy";
        case "EXPIRED": return "Hết hạn giữ bàn";
        default: return status;
    }
}

function formatDate(date) {
    return new Date(date).toLocaleDateString("vi-VN");
}

function formatTime(date) {
    return new Date(date).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

/*==================================================
            CANCEL WITH REASON MODAL
==================================================*/

window.openCancelReservationModal = function(id) {
    const modal = document.getElementById("cancelReservationModal");
    if (!modal) return;
    const item = loadedReservationsCache.find(r => Number(r.id) === Number(id));
    document.getElementById("cancelReservationId").value = String(id);
    const infoEl = document.getElementById("cancelModalInfo");
    const hotlineBox = document.getElementById("cancelHotlineNotice");
    const formEl = document.getElementById("cancelReasonForm");

    const tableNum = item?.table?.tableNumber || item?.Table?.tableNumber || item?.table_id || "";
    if (infoEl) {
        infoEl.textContent = item
            ? `Lịch đặt Bàn #${tableNum} lúc ${formatTime(item.reservationTime)} ngày ${formatDate(item.reservationTime)} (${item.numberOfGuests} khách).`
            : `Xác nhận hủy lịch đặt bàn #${id}.`;
    }

    const minsUntil = item ? (new Date(item.reservationTime).getTime() - Date.now()) / 60000 : 999;
    const isTooClose = minsUntil >= 0 && minsUntil < 30;
    if (hotlineBox) hotlineBox.style.display = isTooClose ? "block" : "none";
    if (formEl) formEl.style.display = isTooClose ? "none" : "block";

    document.getElementById("cancelReasonCustom").value = "";
    modal.style.display = "flex";
};

function closeCancelModal() {
    const modal = document.getElementById("cancelReservationModal");
    if (modal) modal.style.display = "none";
}

function bindCancelModalEvents() {
    document.getElementById("closeCancelModalBtn")?.addEventListener("click", closeCancelModal);
    document.getElementById("abortCancelModalBtn")?.addEventListener("click", closeCancelModal);
    document.getElementById("cancelReservationModal")?.addEventListener("click", e => {
        if (e.target.id === "cancelReservationModal") closeCancelModal();
    });

    document.getElementById("cancelReasonForm")?.addEventListener("submit", async e => {
        e.preventDefault();
        const id = document.getElementById("cancelReservationId").value;
        const selVal = document.getElementById("cancelReasonSelect").value;
        const customVal = document.getElementById("cancelReasonCustom").value.trim();
        const reason = selVal === "OTHER"
            ? (customVal || "Khách hàng thay đổi kế hoạch")
            : (customVal ? `${selVal} — ${customVal}` : selVal);

        const token = localStorage.getItem(TOKEN_KEY);
        if (!token) {
            showToast("Vui lòng đăng nhập tài khoản đã đặt bàn hoặc gọi Hotline 0909 999 999 để hủy.");
            return;
        }

        try {
            const res = await fetch(`${API_BASE}/api/reservations/${id}/cancel`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ reason })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                if (data.requireHotline) {
                    const hotlineBox = document.getElementById("cancelHotlineNotice");
                    if (hotlineBox) hotlineBox.style.display = "block";
                    document.getElementById("cancelReasonForm").style.display = "none";
                }
                showToast(data.message || "Không thể hủy đặt bàn.");
                return;
            }
            closeCancelModal();
            showToast(data.message || "Đã hủy đặt bàn thành công!");
            await loadAvailableTablesForSelectedSlot();
            await loadReservations();
        } catch (error) {
            showToast(error.message || "Lỗi kết nối khi hủy đặt bàn.");
        }
    });
}
