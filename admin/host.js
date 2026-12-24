const API_BASE_URL = (window.ADMIN_API_BASE_URL || localStorage.getItem('appdatmon_admin_api_base') || window.location.origin).replace(/\/$/, '');
const TOKEN_KEY = 'appdatmon_admin_token';
const USER_KEY = 'appdatmon_admin_user';
const ALLOWED = ['HOST', 'STAFF', 'ADMIN'];

let selectedTableId = null;
let tables = [];
let reservationsList = [];
let waitlistList = [];
let ordersList = [];
let productsList = [];
let hostOrderTable = null;
let hostOrderCart = {}; // { productId: qty }
let lastCleaningCount = 0;

const token = localStorage.getItem(TOKEN_KEY);
let user = null;
try { user = JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { user = null; }
if (!token || !user || !ALLOWED.includes(String(user.role).toUpperCase())) {
  window.location.replace('./index.html');
}

// Chỉ hiện nút "Trang Admin" nếu tài khoản thực sự là ADMIN
if (user && String(user.role).toUpperCase() === 'ADMIN') {
  const adminLink = document.getElementById('adminBackLink');
  if (adminLink) adminLink.style.display = 'inline-flex';
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toast(msg, type = 'info') {
  if (typeof window.uiToast === 'function') {
    window.uiToast(type, 'Lễ tân / Phục vụ', msg, 3500);
    return;
  }
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.style.display = 'none'; }, 3800);
}

function renderPendingQrOrders(list) {
  const container = document.getElementById('pendingQrOrders');
  if (!container) return;
  const rows = (list || []).filter(o =>
    String(o.status).toUpperCase() !== 'CANCELLED' &&
    String(o.paymentStatus).toUpperCase() !== 'PAID' &&
    (o.OrderItems || []).some(i => String(i.status || '').toUpperCase() === 'PENDING_APPROVAL')
  );

  container.innerHTML = rows.map(o => {
    const tableNum = o.RestaurantTable?.tableNumber || tables.find(t => Number(t.id) === Number(o.table_id))?.tableNumber || o.table_id || '?';
    const pendingItems = (o.OrderItems || []).filter(i => String(i.status || '').toUpperCase() === 'PENDING_APPROVAL');
    const itemsHtml = pendingItems.map(i => `<li><b>${esc(i.Product?.name || ('Món #' + i.product_id))}</b> × ${esc(i.quantity)}${i.note ? ` <i>(${esc(i.note)})</i>` : ''}</li>`).join('');
    return `
      <div class="item" style="border-color:#93c5fd; background:#f8fbff;">
        <div class="top">
          <b>Đơn #${o.id} · Bàn #${esc(tableNum)}</b>
          <span class="pill PENDING">⏳ Chờ duyệt chuyển Bếp</span>
        </div>
        <div class="meta">Khách: <b>${esc(o.User?.fullName || 'Khách tại bàn')}</b></div>
        <ul style="margin:0.4rem 0 0.6rem 1.2rem; font-size:0.85rem; color:#1e293b;">${itemsHtml}</ul>
        <div class="actions">
          <button type="button" class="primary" data-approve-kitchen="${o.id}">
            <i class="fa-solid fa-paper-plane"></i> Xác nhận chuyển Bếp
          </button>
          <button type="button" class="danger" data-reject-order="${o.id}">
            <i class="fa-solid fa-xmark"></i> Hủy đơn
          </button>
        </div>
      </div>
    `;
  }).join('') || '<p class="empty">Hiện không có đơn khách tự gọi nào chờ duyệt.</p>';
}

async function api(path, options = {}) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
  const raw = await res.text();
  const body = raw ? JSON.parse(raw) : null;
  if (res.status === 401) { localStorage.removeItem(TOKEN_KEY); window.location.replace('./index.html'); }
  if (!res.ok) throw new Error(body?.message || 'Yêu cầu thất bại');
  return body;
}

const TABLE_LABEL = { AVAILABLE: 'Trống', BOOKED: 'Đặt trước', OCCUPIED: 'Đang ăn', CLEANING: 'Cần dọn' };

function renderCleaningAlerts() {
  const bar = document.getElementById('hostAlertBar');
  if (!bar) return;
  const cleaning = tables.filter(t => String(t.calculatedStatus || t.status).toUpperCase() === 'CLEANING');
  if (cleaning.length > lastCleaningCount && lastCleaningCount >= 0 && cleaning.length > 0) {
    toast(`🧹 Thông báo: Có ${cleaning.length} bàn cần dọn (${cleaning.map(t => '#' + t.tableNumber).join(', ')})!`);
  }
  lastCleaningCount = cleaning.length;

  if (cleaning.length === 0) {
    bar.innerHTML = '';
    return;
  }

  bar.innerHTML = `
    <div class="cleaning-banner">
      <div>
        <strong style="color:#5b21b6; font-size:0.95rem;">
          <i class="fa-solid fa-broom"></i> THÔNG BÁO DỌN BÀN: Có ${cleaning.length} bàn khách vừa ăn xong cần dọn dẹp!
        </strong>
        <div style="font-size:0.84rem; color:#6d28d9; margin-top:2px;">
          Các bàn cần dọn: <b>${cleaning.map(t => `Bàn #${t.tableNumber}`).join(', ')}</b> — Dọn xong bấm xác nhận để mở lại bàn Trống.
        </div>
      </div>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        ${cleaning.map(t => `
          <button type="button" class="btn-clean" data-clean-done="${t.id}">
            <i class="fa-solid fa-check"></i> Đã dọn Bàn #${esc(t.tableNumber)}
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

function renderTables() {
  const grid = document.getElementById('tables');
  if (!grid) return;
  grid.innerHTML = tables.map(t => {
    const visualStatus = String(t.calculatedStatus || t.status || 'AVAILABLE').toUpperCase();
    const isPicked = Number(t.id) === Number(selectedTableId);
    const hint = visualStatus === 'OCCUPIED'
      ? '🍽️ Bấm gọi món hộ'
      : (visualStatus === 'CLEANING' ? '🧹 Bấm dọn xong' : `${esc(t.capacity)} chỗ`);
    return `
      <button type="button" class="tbl ${esc(visualStatus)} ${isPicked ? 'pick' : ''}" data-id="${t.id}" data-status="${esc(visualStatus)}">
        <b>Bàn #${esc(t.tableNumber)}</b>
        <small>${esc(TABLE_LABEL[visualStatus] || visualStatus)}</small>
        <small style="opacity:0.88; font-size:0.72rem; margin-top:2px;">${hint}</small>
      </button>
    `;
  }).join('') || '<p class="empty">Chưa có bàn.</p>';

  const sel = tables.find(t => Number(t.id) === Number(selectedTableId));
  const hintEl = document.getElementById('pickHint');
  if (hintEl) {
    hintEl.textContent = sel ? `✓ Đang chọn Bàn #${sel.tableNumber} (${sel.capacity} chỗ)` : '';
  }
}

function buildTableOptions(preferredTableId, partySize = 1) {
  const assignable = tables.filter(t => String(t.status || '').toUpperCase() === 'AVAILABLE');
  if (assignable.length === 0) return `<option value="">-- Chưa có bàn trống --</option>`;
  const targetId = selectedTableId || preferredTableId || assignable.find(t => Number(t.capacity) >= Number(partySize))?.id || assignable[0]?.id;
  return assignable.map(t => {
    const isSel = Number(t.id) === Number(targetId);
    return `<option value="${t.id}" ${isSel ? 'selected' : ''}>Bàn #${esc(t.tableNumber)} (${esc(t.capacity)} chỗ - Trống)</option>`;
  }).join('');
}

// TÁCH BẠCH RẠCH RÒI:
// - PENDING: chỉ hiện nút "Duyệt" & "Hủy" (không nhảy cóc sang Nhận bàn, không tự đổi bàn khách đã chọn!)
// - CONFIRMED: chỉ hiện nút "Nhận bàn (Check-in)" & "Hủy" (đúng bàn khách đặt)
function renderReservations(list) {
  const container = document.getElementById('reservations');
  if (!container) return;
  const rows = (list || [])
    .filter(r => ['PENDING', 'CONFIRMED'].includes(String(r.status).toUpperCase()))
    .sort((a, b) => new Date(a.reservationTime) - new Date(b.reservationTime));

  container.innerHTML = rows.map(r => {
    const when = new Date(r.reservationTime).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
    const assignedTable = r.table?.tableNumber || (tables.find(t => Number(t.id) === Number(r.table_id))?.tableNumber) || r.table_id;
    const st = String(r.status || 'PENDING').toUpperCase();

    return `
      <div class="item">
        <div class="top">
          <b>#${r.id} · ${esc(r.guestName)} (${esc(r.numberOfGuests)} khách)</b>
          <span class="pill ${esc(st)}">${st === 'CONFIRMED' ? '✅ Đã duyệt (Đặt trước)' : '⏳ Chờ duyệt'}</span>
        </div>
        <div class="meta">
          <i class="fa-regular fa-clock"></i> Giờ hẹn: <b>${when}</b> · <i class="fa-solid fa-phone"></i> ${esc(r.guestPhone)}
          ${assignedTable ? ` · <b style="color:#1d4ed8">Bàn khách đặt: #${esc(assignedTable)}</b>` : ''}
        </div>
        ${r.note ? `<div class="meta">📝 "${esc(r.note)}"</div>` : ''}
        <div class="actions">
          ${st === 'PENDING' ? `
            <button type="button" class="primary" data-confirm-res="${r.id}">
              <i class="fa-solid fa-check"></i> Duyệt đặt bàn (→ Đặt trước)
            </button>
          ` : `
            <button type="button" class="ok" data-checkin="${r.id}">
              <i class="fa-solid fa-user-check"></i> Nhận bàn #${esc(assignedTable)} (→ Đang ăn)
            </button>
          `}
          <button type="button" class="danger" data-cancel-res="${r.id}">
            <i class="fa-solid fa-xmark"></i> Hủy lịch
          </button>
        </div>
      </div>
    `;
  }).join('') || '<p class="empty">Không có lịch đặt bàn nào đang chờ xử lý.</p>';
}

function renderWaitlist(list) {
  const container = document.getElementById('waitlist');
  if (!container) return;
  container.innerHTML = (list || []).map(w => {
    const preferredId = w.suggestedTable?.id || null;
    return `
      <div class="item">
        <div class="top">
          <b>#${w.position} · ${esc(w.guestName)} (${esc(w.partySize)} khách)</b>
          <span class="pill ${esc(w.status)}">${w.status === 'NOTIFIED' ? '🔔 Đã gọi khách' : '⏳ Đang chờ'}</span>
        </div>
        <div class="meta">
          <i class="fa-solid fa-phone"></i> ${esc(w.guestPhone)} · Đã chờ ${w.waitedMinutes || 0} phút · Ước tính ${w.estimatedWaitMinutes || 5} phút
          ${w.note ? ` · 📝 ${esc(w.note)}` : ''}
        </div>
        <div class="actions">
          <select class="table-picker" data-wl-table="${w.id}" title="Chọn bàn trống cho khách hàng chờ">
            ${buildTableOptions(preferredId, w.partySize)}
          </select>
          <button type="button" data-notify="${w.id}"><i class="fa-solid fa-bell"></i> Báo khách</button>
          <button type="button" class="ok" data-seat="${w.id}"><i class="fa-solid fa-chair"></i> Xếp bàn</button>
          <button type="button" class="danger" data-wstatus="${w.id}" data-to="NO_SHOW">Không đến</button>
          <button type="button" class="danger" data-wstatus="${w.id}" data-to="CANCELLED">Huỷ</button>
        </div>
      </div>
    `;
  }).join('') || '<p class="empty">Hàng chờ hiện đang trống.</p>';
}

/*==================================================
        GỌI MÓN HỘ KHÁCH TẠI BÀN (LỄ TÂN / PHỤC VỤ)
==================================================*/
async function openHostOrderModal(table) {
  hostOrderTable = table;
  hostOrderCart = {};
  document.getElementById('hostOrderTitle').textContent = `🍽️ Gọi món hộ cho Bàn #${table.tableNumber}`;
  document.getElementById('hostOrderNote').value = '';
  document.getElementById('hostOrderSearch').value = '';

  // Luôn tải lại danh sách món còn bán mới nhất từ server để tránh chọn nhầm món Bếp vừa Báo hết
  try {
    const prods = await api('/api/products?available=true');
    productsList = Array.isArray(prods) ? prods : [];
  } catch (e) {
    toast('Không tải được danh sách món: ' + e.message, 'danger');
    return;
  }
  renderHostOrderDishes();
  document.getElementById('hostOrderModal').style.display = 'flex';
}

function closeHostOrderModal() {
  document.getElementById('hostOrderModal').style.display = 'none';
  hostOrderTable = null;
  hostOrderCart = {};
}

function renderHostOrderDishes() {
  const kw = (document.getElementById('hostOrderSearch')?.value || '').trim().toLowerCase();
  const listEl = document.getElementById('hostOrderDishList');
  if (!listEl) return;

  const filtered = productsList.filter(p => !kw || String(p.name || '').toLowerCase().includes(kw));
  listEl.innerHTML = filtered.map(p => {
    const qty = Number(hostOrderCart[p.id] || 0);
    return `
      <div class="dish-row">
        <div>
          <div style="font-weight:700; font-size:0.9rem;">${esc(p.name)}</div>
          <div style="font-size:0.8rem; color:#2563eb; font-weight:700;">${Number(p.price || 0).toLocaleString('vi-VN')} ₫</div>
        </div>
        <div class="qty-ctrl">
          <button type="button" data-host-qty="-1" data-pid="${p.id}">-</button>
          <strong style="min-width:24px; text-align:center;">${qty}</strong>
          <button type="button" data-host-qty="1" data-pid="${p.id}">+</button>
        </div>
      </div>
    `;
  }).join('') || '<p class="empty">Không tìm thấy món ăn phù hợp.</p>';

  let count = 0;
  let total = 0;
  for (const [pid, qty] of Object.entries(hostOrderCart)) {
    if (qty <= 0) continue;
    const p = productsList.find(x => String(x.id) === String(pid));
    if (p) {
      count += qty;
      total += qty * Number(p.price || 0);
    }
  }
  document.getElementById('hostOrderCount').textContent = String(count);
  document.getElementById('hostOrderTotal').textContent = `${total.toLocaleString('vi-VN')} ₫`;
}

document.getElementById('hostOrderSearch')?.addEventListener('input', renderHostOrderDishes);
document.getElementById('closeHostOrderModal')?.addEventListener('click', closeHostOrderModal);
document.getElementById('cancelHostOrderBtn')?.addEventListener('click', closeHostOrderModal);
document.getElementById('submitHostOrderBtn')?.addEventListener('click', async () => {
  if (!hostOrderTable) return;
  const items = Object.entries(hostOrderCart)
    .filter(([, q]) => q > 0)
    .map(([pid, qty]) => ({ product_id: Number(pid), quantity: Number(qty), note: '' }));
  if (items.length === 0) {
    toast('Vui lòng chọn ít nhất 1 món ăn!');
    return;
  }
  const note = document.getElementById('hostOrderNote')?.value?.trim() || '';
  try {
    const res = await api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        table_id: hostOrderTable.id,
        customerType: hostOrderTable.activeReservation?.user_id ? 'MEMBER' : 'GUEST',
        user_id: hostOrderTable.activeReservation?.user_id || null,
        items,
        note: `[Lễ tân gọi món hộ]${note ? ' ' + note : ''}`
      })
    });
    toast(res?.message || `Đã gửi đơn gọi món hộ cho Bàn #${hostOrderTable.tableNumber} xuống Bếp!`);
    closeHostOrderModal();
    refresh();
  } catch (err) {
    toast(err.message || 'Không thể tạo đơn gọi món hộ');
  }
});

async function refresh() {
  const modalOpen = document.getElementById('hostOrderModal')?.style.display === 'flex';
  if (modalOpen || (document.activeElement && document.activeElement.matches('select.table-picker, #wlForm input'))) {
    return;
  }
  try {
    const [t, r, w, o] = await Promise.all([api('/api/tables'), api('/api/reservations'), api('/api/waitlist'), api('/api/orders').catch(() => [])]);
    tables = Array.isArray(t) ? t : [];
    reservationsList = Array.isArray(r) ? r : [];
    waitlistList = Array.isArray(w) ? w : [];
    ordersList = Array.isArray(o) ? o : [];

    if (selectedTableId && !tables.some(x => Number(x.id) === Number(selectedTableId) && String(x.status).toUpperCase() === 'AVAILABLE')) {
      selectedTableId = null;
    }
    renderCleaningAlerts();
    renderTables();
    renderPendingQrOrders(ordersList);
    renderReservations(reservationsList);
    renderWaitlist(waitlistList);
  } catch (e) { toast(e.message, 'danger'); }
}

document.getElementById('who').textContent = user ? `— ${user.fullName || user.username} (${user.role})` : '';

document.getElementById('tables').addEventListener('click', async e => {
  const btn = e.target.closest('.tbl');
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const status = String(btn.dataset.status || '').toUpperCase();
  const tableObj = tables.find(t => Number(t.id) === id);

  if (status === 'CLEANING') {
    try {
      await api(`/api/tables/${id}/status`, { method: 'PUT', body: JSON.stringify({ status: 'AVAILABLE' }) });
      toast(`Đã dọn xong Bàn #${tableObj?.tableNumber || id}! Bàn đã trở về Trống.`);
    } catch (err) { toast(err.message); }
    return refresh();
  }

  if (status === 'OCCUPIED' && tableObj) {
    openHostOrderModal(tableObj);
    return;
  }

  if (status === 'AVAILABLE') {
    selectedTableId = Number(selectedTableId) === id ? null : id;
    renderTables();
    if (selectedTableId) {
      document.querySelectorAll('select.table-picker').forEach(sel => {
        if ([...sel.options].some(opt => Number(opt.value) === Number(selectedTableId))) {
          sel.value = String(selectedTableId);
        }
      });
    }
  }
});

document.getElementById('wlForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  try {
    const r = await api('/api/waitlist', { method: 'POST', body: JSON.stringify(f) });
    toast(`${r.message}. Ước tính chờ ${r.data.estimatedWaitMinutes} phút.`);
    e.target.reset();
    e.target.partySize.value = 2;
  } catch (err) { toast(err.message); }
  refresh();
});

document.getElementById('btnRefresh')?.addEventListener('click', () => refresh());

document.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;

  if (b.dataset.hostQty && b.dataset.pid) {
    const pid = b.dataset.pid;
    const delta = Number(b.dataset.hostQty);
    hostOrderCart[pid] = Math.max(0, Number(hostOrderCart[pid] || 0) + delta);
    renderHostOrderDishes();
    return;
  }

  try {
    if (b.dataset.approveKitchen) {
      const r = await api(`/api/orders/${b.dataset.approveKitchen}/approve-to-kitchen`, { method: 'PUT' });
      toast(r?.message || 'Đã xác nhận và đẩy đơn xuống Bếp KDS!', 'success');
    } else if (b.dataset.rejectOrder) {
      const ok = await window.uiConfirm(`Xác nhận hủy Đơn #${b.dataset.rejectOrder}?`, { title: 'Từ chối đơn gọi món', danger: true, confirmText: 'Hủy đơn' });
      if (!ok) return;
      await api(`/api/orders/${b.dataset.rejectOrder}/status`, { method: 'PUT', body: JSON.stringify({ status: 'CANCELLED' }) });
      toast(`Đã hủy Đơn #${b.dataset.rejectOrder}`, 'warning');
    } else if (b.dataset.cleanDone) {
      await api(`/api/tables/${b.dataset.cleanDone}/status`, { method: 'PUT', body: JSON.stringify({ status: 'AVAILABLE' }) });
      toast('Đã xác nhận dọn bàn xong! Bàn sẵn sàng đón khách mới.', 'success');
    } else if (b.dataset.confirmRes) {
      const r = await api(`/api/reservations/${b.dataset.confirmRes}/confirm`, { method: 'PUT' });
      toast(r?.message || 'Đã duyệt đặt bàn!', 'success');
    } else if (b.dataset.checkin) {
      const r = await api(`/api/reservations/${b.dataset.checkin}/check-in`, { method: 'PUT' });
      toast(r?.message || 'Đã xác nhận nhận bàn thành công!', 'success');
    } else if (b.dataset.cancelRes) {
      const reason = await window.uiPrompt('Nhập lý do hủy lịch đặt bàn (VD: Khách báo bận, không đến):', 'Khách báo hủy', { title: 'Hủy lịch đặt bàn', danger: true });
      if (reason === null) return;
      const r = await api(`/api/reservations/${b.dataset.cancelRes}/cancel`, {
        method: 'PUT',
        body: JSON.stringify({ reason: reason.trim() || 'Lễ tân hủy lịch' })
      });
      toast(r?.message || 'Đã hủy lịch đặt bàn', 'warning');
    } else if (b.dataset.notify) {
      const r = await api(`/api/waitlist/${b.dataset.notify}/notify`, { method: 'PUT' });
      toast(`Đã báo khách: ${r.smsText}`, 'success');
      try { await navigator.clipboard.writeText(r.smsText); } catch (_) {}
    } else if (b.dataset.seat) {
      const wlId = b.dataset.seat;
      const selectEl = document.querySelector(`select[data-wl-table="${wlId}"]`);
      const chosenTableId = selectEl?.value ? Number(selectEl.value) : (selectedTableId || null);
      if (!chosenTableId) return toast('Hiện chưa có bàn trống nào để xếp khách!', 'warning');
      const r = await api(`/api/waitlist/${wlId}/seat`, {
        method: 'PUT',
        body: JSON.stringify({ table_id: chosenTableId })
      });
      toast(r.message || 'Đã xếp bàn thành công!', 'success');
      selectedTableId = null;
    } else if (b.dataset.wstatus) {
      const ok = await window.uiConfirm('Xác nhận thao tác cập nhật trạng thái hàng chờ này?', { title: 'Cập nhật hàng chờ', danger: true });
      if (!ok) return;
      await api(`/api/waitlist/${b.dataset.wstatus}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: b.dataset.to })
      });
      toast('Đã cập nhật trạng thái hàng chờ', 'info');
    } else return;
  } catch (err) { toast(err.message); }
  refresh();
});

document.getElementById('logout').addEventListener('click', () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  window.location.assign('./index.html');
});

refresh();
setInterval(refresh, 8000);
