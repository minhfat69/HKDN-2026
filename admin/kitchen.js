const API_BASE_URL = (window.ADMIN_API_BASE_URL || localStorage.getItem('appdatmon_admin_api_base') || window.location.origin).replace(/\/$/, '');
const TOKEN_KEY = 'appdatmon_admin_token';
const USER_KEY = 'appdatmon_admin_user';
const ALLOWED_ROLES = ['KITCHEN', 'STAFF', 'ADMIN'];

const kitchenAuthToken = localStorage.getItem(TOKEN_KEY);
let kitchenAuthUser = null;
try { kitchenAuthUser = JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { kitchenAuthUser = null; }
const isKitchenAuthorized = Boolean(
  kitchenAuthToken &&
  kitchenAuthUser &&
  ALLOWED_ROLES.includes(String(kitchenAuthUser.role || '').toUpperCase())
);
if (!isKitchenAuthorized) {
  window.location.replace('./index.html');
}

let kitchenOrders = [];
let state = {
  dateFilter: getTodayDateString(),
  searchQuery: ''
};

function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  return fetch(`${API_BASE_URL}${path}`, { ...options, headers }).then(async res => {
    const raw = await res.text();
    const body = raw ? JSON.parse(raw) : null;
    if (res.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      window.location.replace('./index.html');
    }
    if (!res.ok) {
      const error = new Error(body?.message || body?.error || raw || 'Request failed');
      error.status = res.status;
      throw error;
    }
    return body;
  });
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, match => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[match];
  });
}

function getTodayDateString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getOrderLocalDateStr(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (!isNaN(d.getTime())) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  if (typeof dateVal === 'string' && dateVal.length >= 10) {
    return dateVal.slice(0, 10);
  }
  return '';
}

function formatTime(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

// Map item status to kitchen board columns:
// - PENDING_APPROVAL / SERVED / CANCELLED -> null (Không hiển thị trên bảng Bếp)
// - WAITING -> Chờ chế biến (todo)
// - COOKING -> Đang làm (doing)
// - DONE -> Hoàn thành / Sẵn sàng bưng ra bàn (done)
function getItemBoardState(item) {
  const st = String(item?.status || 'WAITING').toUpperCase();
  if (st === 'WAITING') return 'todo';
  if (st === 'COOKING') return 'doing';
  if (st === 'DONE') return 'done';
  return null;
}

function showKitchenToast(type, message) {
  if (typeof window.uiToast === 'function') {
    const titleMap = {
      success: 'Bếp KDS · Thành công',
      error: 'Bếp KDS · Lỗi',
      danger: 'Bếp KDS · Lỗi',
      warning: 'Bếp KDS · Lưu ý',
      info: 'Bếp KDS · Thông báo'
    };
    window.uiToast(type || 'info', titleMap[type] || 'Bếp KDS', message || '', 3500);
  }
}

function renderBoard(orders) {
  const boards = {
    todo: document.querySelector('#board-todo'),
    doing: document.querySelector('#board-doing'),
    done: document.querySelector('#board-done')
  };

  if (!boards.todo || !boards.doing || !boards.done) return;

  for (const key of Object.keys(boards)) {
    boards[key].innerHTML = '';
  }

  const list = Array.isArray(orders) ? orders : [];
  const q = (state.searchQuery || '').trim().toLowerCase();
  const dateFilter = state.dateFilter;

  // 1. Chỉ lấy đơn chưa thanh toán xong / chưa hủy và lọc theo ngày
  let filtered = list.filter(order => {
    const ost = String(order.status || '').toUpperCase();
    return ost !== 'COMPLETED' && ost !== 'CANCELLED';
  });

  if (dateFilter) {
    filtered = filtered.filter(order => {
      const rawDate = order.created_at || order.createdAt || order.orderDate || order.updated_at || order.updatedAt;
      const orderDate = getOrderLocalDateStr(rawDate);
      return orderDate === dateFilter;
    });
  }

  // 2. Filter by Search Query
  if (q) {
    filtered = filtered.filter(order => {
      const idMatch = String(order.id).includes(q);
      const tableMatch = String(order.RestaurantTable?.tableNumber || order.table_id || order.tableNumber || '').includes(q);
      const noteMatch = (order.note || '').toLowerCase().includes(q);
      const itemMatch = (order.OrderItems || []).some(item => (item.Product?.name || '').toLowerCase().includes(q));
      const customerMatch = (order.User?.fullName || '').toLowerCase().includes(q);
      return idMatch || tableMatch || noteMatch || itemMatch || customerMatch;
    });
  }

  // 3. Tách từng thẻ KDS theo từng lượt gọi (roundNumber) & trạng thái món (order_items.status)
  // Tránh gộp món khách gọi thêm ở lượt sau vào thẻ đã nằm ở cột Hoàn thành
  const grouped = { todo: [], doing: [], done: [] };

  filtered.forEach(order => {
    const items = Array.isArray(order.OrderItems) ? order.OrderItems : [];
    const bucketMap = new Map();

    items.forEach(item => {
      const col = getItemBoardState(item);
      if (!col) return; // Bỏ qua PENDING_APPROVAL, SERVED, CANCELLED
      const roundNum = Number(item.roundNumber || 1);
      const key = `${roundNum}::${col}`;
      if (!bucketMap.has(key)) {
        bucketMap.set(key, { order, roundNumber: roundNum, col, items: [] });
      }
      bucketMap.get(key).items.push(item);
    });

    for (const card of bucketMap.values()) {
      grouped[card.col].push(card);
    }
  });

  // Sort cards within each column: older orders first, then roundNumber ascending
  Object.keys(grouped).forEach(col => {
    grouped[col].sort((a, b) => {
      if (a.order.id !== b.order.id) return Number(a.order.id) - Number(b.order.id);
      return Number(a.roundNumber) - Number(b.roundNumber);
    });
  });

  // Update Counters
  if (document.querySelector('#todo-count')) document.querySelector('#todo-count').textContent = String(grouped.todo.length);
  if (document.querySelector('#doing-count')) document.querySelector('#doing-count').textContent = String(grouped.doing.length);
  if (document.querySelector('#done-count')) document.querySelector('#done-count').textContent = String(grouped.done.length);

  // Render each column
  Object.entries(grouped).forEach(([key, cards]) => {
    if (!cards.length) {
      let emptyText = 'Chưa có lượt món trong danh mục này';
      if (key === 'done') emptyText = 'Chưa có lượt món đã nấu xong chờ bưng ra bàn';
      boards[key].innerHTML = `<div class="empty-note"><i class="fa-solid fa-inbox" style="font-size:1.5rem; display:block; margin-bottom:0.4rem; color:#cbd5e1"></i>${emptyText}</div>`;
      return;
    }

    boards[key].innerHTML = cards.map(card => {
      const { order, roundNumber, items: roundItems } = card;
      const tableNumber = order.RestaurantTable?.tableNumber || order.table?.tableNumber || order.tableNumber || order.table_id || '-';
      const customerName = order.User?.fullName || (order.user_id ? `#${order.user_id}` : 'Khách vãng lai');
      const rawDate = roundItems[0]?.created_at || roundItems[0]?.createdAt || order.created_at || order.createdAt || order.updated_at;
      const timeDisplay = formatTime(rawDate);

      const itemsList = roundItems.map(item => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; padding:0.4rem 0; border-bottom:1.5px dashed rgba(115,118,134,0.12)">
          <div style="min-width:0; flex:1">
            <strong style="color:#111c2d; font-size:0.95rem">${escapeHtml(item.Product?.name || `#${item.product_id}`)}</strong>
            ${item.note ? `<div style="font-size:0.76rem; color:#d97706">📝 ${escapeHtml(item.note)}</div>` : ''}
          </div>
          <div style="display:flex; align-items:center; gap:0.35rem">
            <span class="badge-inline" style="background:#dbe1ff; color:#004ac6; font-weight:800; font-size:0.85rem">x${item.quantity}</span>
            ${key !== 'done' ? `
              <button type="button" class="btn btn-danger btn-small" data-action="kitchen-cancel-item" data-order-id="${order.id}" data-item-id="${item.id}" data-product-name="${escapeHtml(item.Product?.name || `Món #${item.product_id}`)}" style="padding:0.2rem 0.45rem; font-size:0.72rem; font-weight:800; background:#fee2e2; color:#dc2626; border:1px solid #fecaca" title="Hết món đột xuất -> Báo hủy món này khỏi đơn khách">
                <i class="fa-solid fa-ban"></i> Hủy món
              </button>
            ` : ''}
          </div>
        </div>
      `).join('');

      let actionBtn = '';
      if (key === 'todo') {
        actionBtn = `
          <div style="display:grid; grid-template-columns:1fr auto; gap:0.4rem; margin-top:0.8rem">
            <button type="button" class="btn btn-primary btn-small" data-action="update-round-status" data-order-id="${order.id}" data-round="${roundNumber}" data-target="COOKING" style="background:linear-gradient(135deg, #e11d48, #f43f5e); font-weight:800">
              <i class="fa-solid fa-fire"></i> Bắt đầu nấu (Lượt ${roundNumber})
            </button>
            <button type="button" class="btn btn-danger btn-small" data-action="kitchen-cancel-order" data-id="${order.id}" style="background:#fee2e2; color:#dc2626; border:1px solid #fecaca; font-weight:800" title="Hủy toàn bộ đơn do hết món">
              <i class="fa-solid fa-ban"></i> Hủy đơn
            </button>
          </div>
        `;
      } else if (key === 'doing') {
        actionBtn = `
          <div style="display:grid; grid-template-columns:1fr auto; gap:0.4rem; margin-top:0.8rem">
            <button type="button" class="btn btn-primary btn-small" data-action="update-round-status" data-order-id="${order.id}" data-round="${roundNumber}" data-target="DONE" style="background:linear-gradient(135deg, #10b981, #059669); font-weight:800">
              <i class="fa-solid fa-circle-check"></i> Báo Hoàn thành (Lượt ${roundNumber})
            </button>
            <button type="button" class="btn btn-danger btn-small" data-action="kitchen-cancel-order" data-id="${order.id}" style="background:#fee2e2; color:#dc2626; border:1px solid #fecaca; font-weight:800" title="Hủy toàn bộ đơn do hết món">
              <i class="fa-solid fa-ban"></i> Hủy đơn
            </button>
          </div>
        `;
      } else {
        actionBtn = `
          <div style="display:grid; gap:0.45rem; margin-top:0.75rem">
            <div style="text-align:center; font-size:0.82rem; color:#059669; font-weight:800; padding:0.35rem; background:#ecfdf5; border-radius:8px; border:1px solid #a7f3d0">
              <i class="fa-solid fa-circle-check"></i> Đã nấu xong • Chờ phục vụ bưng ra bàn
            </div>
            <button type="button" class="btn btn-primary btn-small" data-action="update-round-status" data-order-id="${order.id}" data-round="${roundNumber}" data-target="SERVED" style="width:100%; background:linear-gradient(135deg, #0284c7, #2563eb); font-weight:800">
              <i class="fa-solid fa-bell-concierge"></i> Xác nhận đã phục vụ (Ẩn khỏi Bếp)
            </button>
          </div>
        `;
      }

      return `
        <div class="kanban-card" draggable="true" data-order-id="${order.id}" data-round-number="${roundNumber}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; margin-bottom:0.5rem">
            <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap">
              <strong style="font-size:1.02rem; color:#004ac6">Đơn #${order.id}</strong>
              <span class="badge-inline" style="background:#ede9fe; color:#6d28d9; font-weight:800; font-size:0.74rem">Lượt ${roundNumber}</span>
            </div>
            <span class="badge-inline" style="background:${String(order.orderType || '').toUpperCase() === 'DELIVERY' ? '#fef3c7; color:#b45309' : '#f1f5f9; color:#0f172a'}; font-weight:800"><i class="fa-solid ${String(order.orderType || '').toUpperCase() === 'DELIVERY' ? 'fa-motorcycle' : 'fa-utensils'}"></i> ${String(order.orderType || '').toUpperCase() === 'DELIVERY' ? 'Giao hàng' : `Bàn #${tableNumber}`}</span>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.8rem; color:#64748b; margin-bottom:0.6rem">
            <span>Khách: <strong>${escapeHtml(customerName)}</strong></span>
            ${timeDisplay ? `<span style="font-weight:700; color:#0f172a"><i class="fa-regular fa-clock"></i> ${timeDisplay}</span>` : ''}
          </div>

          <div class="kanban-items-box">
            ${itemsList || '<div style="color:#94a3b8">Không có chi tiết món</div>'}
          </div>

          ${order.note ? `
            <div style="margin-top:0.6rem; padding:0.5rem; background:#fff7d6; border-radius:10px; border:1px solid #fef08a; font-size:0.82rem; color:#b45309">
              <i class="fa-solid fa-note-sticky"></i> <strong>Ghi chú:</strong> ${escapeHtml(order.note)}
            </div>
          ` : ''}

          ${actionBtn}
        </div>
      `;
    }).join('');
  });
}

async function updateRoundStatus(orderId, roundNumber, newStatus) {
  try {
    const res = await api(`/api/orders/${orderId}/rounds/${roundNumber}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status: newStatus })
    });
    const labels = {
      WAITING: 'Chờ chế biến',
      COOKING: 'Đang làm',
      DONE: 'Hoàn thành',
      SERVED: 'Đã phục vụ (đã ẩn khỏi bảng Bếp)'
    };
    showKitchenToast('success', res?.message || `Đơn #${orderId} (Lượt ${roundNumber}) → ${labels[newStatus] || newStatus}`);
    await bootstrap();
  } catch (error) {
    showKitchenToast('error', error.message || 'Không thể cập nhật trạng thái lượt món');
  }
}

async function updateOrderStatus(orderId, newStatus) {
  try {
    await api(`/api/orders/${orderId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status: newStatus })
    });
    showKitchenToast('success', `Đã cập nhật Đơn #${orderId} → ${newStatus}`);
    await bootstrap();
  } catch (error) {
    showKitchenToast('error', error.message || 'Không thể cập nhật trạng thái bếp');
  }
}

function bindActions() {
  // Drag and drop handlers theo từng lượt gọi (orderId + roundNumber)
  document.addEventListener('dragstart', event => {
    const card = event.target.closest('.kanban-card');
    if (!card) return;
    event.dataTransfer.setData('text/plain', JSON.stringify({
      orderId: card.dataset.orderId,
      roundNumber: card.dataset.roundNumber || '1'
    }));
  });

  document.querySelectorAll('.kanban-list').forEach(list => {
    list.addEventListener('dragover', event => event.preventDefault());
    list.addEventListener('drop', async event => {
      event.preventDefault();
      const raw = event.dataTransfer.getData('text/plain');
      if (!raw) return;
      let payload = null;
      try {
        payload = JSON.parse(raw);
      } catch (_) {
        payload = { orderId: raw, roundNumber: 1 };
      }
      const statusMap = {
        'board-todo': 'WAITING',
        'board-doing': 'COOKING',
        'board-done': 'DONE'
      };
      const newStatus = statusMap[list.id] || 'WAITING';
      await updateRoundStatus(payload.orderId, payload.roundNumber || 1, newStatus);
    });
  });

  // Click handler for 1-click status update buttons
  document.addEventListener('click', async event => {
    // Click Bell Icon -> Mở hộp thoại Thông báo Bếp (Lượt món đang chờ nấu & Món tạm hết)
    if (event.target.closest('.admin-noti-btn')) {
      const waitingCards = [];
      (kitchenOrders || []).forEach(o => {
        if (['COMPLETED', 'CANCELLED'].includes(String(o.status || '').toUpperCase())) return;
        const waiting = (o.OrderItems || []).filter(i => String(i.status || '').toUpperCase() === 'WAITING');
        if (waiting.length) {
          const tbl = o.RestaurantTable?.tableNumber || o.table_id || '?';
          waitingCards.push(`• Đơn #${o.id} (Bàn #${tbl}): ${waiting.map(i => `${i.Product?.name || ('Món #' + i.product_id)} x${i.quantity}`).join(', ')}`);
        }
      });
      const soldOut = (soldoutProducts || []).filter(p => p.isAvailable === false || Number(p.stock ?? 1) <= 0);
      const summary = [
        waitingCards.length ? `🔥 Lượt món đang chờ nấu (${waitingCards.length}):\n${waitingCards.join('\n')}` : '✅ Hiện không có lượt món nào tồn đọng ở cột Chờ chế biến.',
        soldOut.length ? `\n🚫 Món đang tạm hết (${soldOut.length}): ${soldOut.map(p => p.name).join(', ')}` : ''
      ].filter(Boolean).join('\n');
      window.uiConfirm({
        title: '🔔 Thông báo Bộ phận Bếp (KDS)',
        message: summary,
        confirmText: 'Đã hiểu',
        cancelText: 'Đóng'
      });
      return;
    }

    const cancelItemBtn = event.target.closest('[data-action="kitchen-cancel-item"]');
    if (cancelItemBtn) {
      const orderId = cancelItemBtn.dataset.orderId;
      const itemId = cancelItemBtn.dataset.itemId;
      const productName = cancelItemBtn.dataset.productName;
      const reason = await window.uiPrompt({
        title: `Báo hết đột xuất & hủy "${productName}"`,
        message: `Hủy món "${productName}" khỏi Đơn #${orderId} và tự động gắn nhãn "Tạm hết món" trên thực đơn khách?`,
        placeholder: 'Nhập lý do báo hủy...',
        defaultValue: 'Hết nguyên liệu đột xuất tại Bếp',
        confirmText: 'Xác nhận hủy món'
      });
      if (reason === null) return;
      try {
        const res = await api(`/api/orders/${orderId}/items/${itemId}/cancel`, {
          method: 'PUT',
          body: JSON.stringify({ reason, markSoldOut: true })
        });
        showKitchenToast('success', res.message || 'Đã báo hủy món thành công');
        await bootstrap();
        loadSoldoutPanel();
      } catch (e) {
        showKitchenToast('error', e.message || 'Không thể hủy món');
      }
      return;
    }

    const cancelOrderBtn = event.target.closest('[data-action="kitchen-cancel-order"]');
    if (cancelOrderBtn) {
      const orderId = cancelOrderBtn.dataset.id;
      const ok = await window.uiConfirm({
        title: `Hủy toàn bộ Đơn #${orderId}?`,
        message: `Bạn chắc chắn muốn báo HỦY toàn bộ Đơn #${orderId} do hết món đột xuất?`,
        confirmText: 'Xác nhận hủy đơn',
        danger: true
      });
      if (!ok) return;
      await updateOrderStatus(orderId, 'CANCELLED');
      return;
    }

    const roundBtn = event.target.closest('[data-action="update-round-status"]');
    if (roundBtn) {
      const orderId = roundBtn.dataset.orderId;
      const roundNumber = roundBtn.dataset.round || '1';
      const targetStatus = roundBtn.dataset.target;
      await updateRoundStatus(orderId, roundNumber, targetStatus);
      return;
    }

    const btn = event.target.closest('[data-action="update-kitchen-status"]');
    if (btn) {
      const orderId = btn.dataset.id;
      const targetStatus = btn.dataset.target;
      await updateOrderStatus(orderId, targetStatus);
      return;
    }

    const logoutBtn = event.target.closest('[data-action="logout"]');
    if (logoutBtn) {
      const ok = await window.uiConfirm({
        title: 'Đăng xuất bộ phận Bếp',
        message: 'Bạn chắc chắn muốn đăng xuất khỏi màn hình Kitchen KDS?',
        confirmText: 'Đăng xuất',
        danger: true
      });
      if (ok) {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem('appdatmon_admin_user');
        window.location.assign('./index.html');
      }
      return;
    }

    // Today filter shortcut button
    if (event.target.closest('#btn-kitchen-today')) {
      const today = getTodayDateString();
      state.dateFilter = today;
      const picker = document.querySelector('#kitchen-date-picker');
      if (picker) picker.value = today;
      renderBoard(kitchenOrders);
      return;
    }

    // All dates filter shortcut button
    if (event.target.closest('#btn-kitchen-all-dates')) {
      state.dateFilter = '';
      const picker = document.querySelector('#kitchen-date-picker');
      if (picker) picker.value = '';
      renderBoard(kitchenOrders);
      return;
    }
  });

  // Date picker change listener
  const datePicker = document.querySelector('#kitchen-date-picker');
  if (datePicker) {
    datePicker.value = state.dateFilter;
    datePicker.addEventListener('change', e => {
      state.dateFilter = e.target.value;
      renderBoard(kitchenOrders);
    });
  }

  // Live Search in Kitchen
  const kitchenSearchInput = document.querySelector('#kitchen-search-input');
  if (kitchenSearchInput) {
    kitchenSearchInput.addEventListener('input', e => {
      state.searchQuery = (e.target.value || '').trim();
      renderBoard(kitchenOrders);
    });
  }

  // Real-time Live Clock
  setInterval(() => {
    const clockEl = document.querySelector('#live-clock-text');
    if (clockEl) {
      clockEl.textContent = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
  }, 1000);

  // Auto refresh every 8 seconds for real-time kitchen updates
  setInterval(() => bootstrap(), 8000);
}

async function bootstrap() {
  try {
    const orders = await api('/api/orders');
    kitchenOrders = Array.isArray(orders) ? orders : [];
    renderBoard(kitchenOrders);
  } catch (error) {
    const fallback = `<div class="empty-note">${error.message}</div>`;
    if (document.querySelector('#board-todo')) document.querySelector('#board-todo').innerHTML = fallback;
    if (document.querySelector('#board-doing')) document.querySelector('#board-doing').innerHTML = fallback;
    if (document.querySelector('#board-done')) document.querySelector('#board-done').innerHTML = fallback;
  }
}

// Immediate launch (chỉ khởi chạy khi đã đăng nhập đúng vai trò KITCHEN/STAFF/ADMIN)
if (isKitchenAuthorized) {
  bindActions();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      bootstrap();
    });
  } else {
    bootstrap();
  }
}

// ===== Báo hết món khẩn cấp =====
let soldoutProducts = [];

function renderSoldoutPanel() {
  const list = document.querySelector('#soldout-list');
  if (!list) return;
  const q = (document.querySelector('#soldout-search')?.value || '').trim().toLowerCase();
  const rows = soldoutProducts.filter(p => !q || String(p.name || '').toLowerCase().includes(q));
  list.innerHTML = rows.map(p => {
    const off = p.isAvailable === false;
    return `<div style="display:flex; justify-content:space-between; align-items:center; gap:.5rem; padding:.55rem .7rem; border:1px solid ${off ? '#fecaca' : '#e2e8f0'}; background:${off ? '#fef2f2' : '#ffffff'}; border-radius:12px">
      <div style="min-width:0">
        <div style="font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis">${escapeHtml(p.name)}</div>
        <div style="font-size:.78rem; color:${off ? '#dc2626' : '#16a34a'}; font-weight:700">${off ? 'ĐÃ HẾT / TẠM NGƯNG' : 'Đang bán'}${p.stock != null ? ` · kho ${escapeHtml(p.stock)}` : ''}</div>
      </div>
      <button type="button" class="btn btn-small ${off ? 'btn-primary' : 'btn-secondary'}" data-soldout-id="${p.id}" data-soldout-to="${off ? 'on' : 'off'}" style="font-weight:700; white-space:nowrap">${off ? 'Mở bán' : 'Báo hết'}</button>
    </div>`;
  }).join('') || '<p style="color:#64748b">Không có món phù hợp.</p>';
}

async function loadSoldoutPanel() {
  try {
    const products = await api('/api/products');
    soldoutProducts = Array.isArray(products) ? products : [];
    renderSoldoutPanel();
  } catch (e) {
    console.error('Không tải được danh sách món:', e.message);
  }
}

document.addEventListener('click', async event => {
  const btn = event.target.closest('[data-soldout-id]');
  if (!btn) return;
  const turnOn = btn.dataset.soldoutTo === 'on';
  const body = { isAvailable: turnOn };
  const product = soldoutProducts.find(p => String(p.id) === btn.dataset.soldoutId);
  if (turnOn) {
    if (product && Number(product.stock) === 0) {
      const input = await window.uiPrompt({
        title: `Mở bán lại "${product.name}"`,
        message: `Món "${product.name}" đang hết kho. Nhập số suất có thể bán:`,
        placeholder: 'Ví dụ: 10',
        defaultValue: '10',
        confirmText: 'Mở bán'
      });
      if (input === null) return;
      body.stock = Math.max(1, parseInt(input, 10) || 10);
    }
  } else {
    const ok = await window.uiConfirm({
      title: `Báo hết món "${product?.name || ''}"?`,
      message: 'Món sẽ được làm mờ, gắn nhãn "Tạm hết món" và khóa nút đặt trên thực đơn của khách.',
      confirmText: 'Xác nhận báo hết',
      danger: true
    });
    if (!ok) return;
  }
  try {
    await api(`/api/products/${btn.dataset.soldoutId}/availability`, { method: 'PUT', body: JSON.stringify(body) });
    showKitchenToast('success', turnOn ? `Đã mở bán lại "${product?.name || 'món'}"` : `Đã gắn nhãn "Tạm hết món" cho "${product?.name || 'món'}"`);
  } catch (e) {
    showKitchenToast('error', e.message || 'Không thể cập nhật trạng thái món');
  }
  loadSoldoutPanel();
});

document.querySelector('#soldout-search')?.addEventListener('input', renderSoldoutPanel);
if (isKitchenAuthorized) {
  loadSoldoutPanel();
  setInterval(loadSoldoutPanel, 30000);
}
