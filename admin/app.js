import { TOKEN_KEY, USER_KEY, API_BASE_URL, RESERVATION_STATUS_MAP } from './js/config.js?v=2.7.0';
import { formatCurrency, formatDateTime, formatNumber, escapeHtml, userInitials, statusChip, tableStatusClass, orderStatusClass, paymentStatusClass, reservationStatusClass } from './js/utils.js?v=2.7.0';
import { api } from './js/api.js?v=2.7.0';
import { renderReservationsGrid } from './js/views/reservationsView.js?v=2.7.0';
import { renderOrdersGrid, generatePayOSQRUrl, getOrderTableInfo } from './js/views/ordersView.js?v=2.7.0';
import { renderTablesFloorGrid } from './js/views/tablesView.js?v=2.7.0';
import { renderProductsGrid } from './js/views/productsView.js?v=2.7.0';
import { renderUsersGrid } from './js/views/usersView.js?v=2.7.0';
import { renderPaymentsGrid, classifyPaymentMethod, extractPayOSCode } from './js/views/paymentsView.js?v=2.7.0';

const asList = value => (Array.isArray(value) ? value : []);

const VIEW_META = {
  overview: {
    title: 'Dashboard',
    description: 'Theo dõi nhanh tình trạng hệ thống, doanh thu và số lượng bản ghi đang quản lý.'
  },
  users: {
    title: 'Người dùng',
    description: 'Quản lý tài khoản, vai trò, điểm tích lũy và trạng thái đăng nhập.'
  },
  categories: {
    title: 'Danh mục món',
    description: 'Tạo, sửa và xóa nhóm món ăn hiển thị trên menu.'
  },
  products: {
    title: 'Sản phẩm',
    description: 'Quản lý món ăn, giá bán, tồn kho, ảnh và liên kết danh mục.'
  },
  tables: {
    title: 'Bàn ăn',
    description: 'Theo dõi trạng thái bàn, nạp danh sách bàn hàng loạt và cập nhật nhanh trạng thái.'
  },
  reservations: {
    title: 'Đặt bàn',
    description: 'Theo dõi lịch đặt, xác nhận nhận bàn và hủy đặt bàn khi cần.'
  },
  orders: {
    title: 'Đơn hàng',
    description: 'Xem đơn chi tiết, đổi trạng thái, thanh toán và xóa đơn không hợp lệ.'
  },
  reviews: {
    title: 'Đánh giá',
    description: 'Duyệt phản hồi khách hàng và xóa đánh giá không phù hợp.'
  },
  payments: {
    title: 'Thanh toán & Giao dịch',
    description: 'Quản lý lịch sử giao dịch thanh toán, mã giao dịch và phương thức thanh toán.'
  },
  inventory: {
    title: 'Kho Barcode & Định lượng Recipe',
    description: 'Quét mã vạch nhập kho theo lô (MFG/EXP), gợi ý xuất kho FEFO và thiết lập định lượng công thức tự động trừ kho.'
  },
  vouchers: {
    title: 'Khuyến mãi & Voucher',
    description: 'Quản lý các chương trình mã giảm giá theo phần trăm hoặc số tiền cố định.'
  },
  shifts: {
    title: 'Ca Thu ngân, Hủy món PIN & Hóa đơn VAT',
    description: 'Mở/Đóng ca đối soát tiền mặt, duyệt Hủy món/Hao hụt (Void/Waste) bằng mã PIN Quản lý và in hóa đơn VAT 8%.'
  },
  kitchen: {
    title: 'Màn hình Bếp (KDS) & Chế biến món',
    description: 'Theo dõi đơn hàng cần nấu theo thời gian thực, chuyển trạng thái Đang làm / Hoàn thành, báo hết món khẩn cấp và hủy món đột xuất ngay tại khu vực bếp.'
  },
  stats: {
    title: 'Báo cáo Doanh thu, Lợi nhuận P&L & Dự báo',
    description: 'Phân tích doanh thu, giá vốn nguyên liệu (COGS), chi phí hao hụt (Waste), lợi nhuận gộp P&L và dự báo món bán chạy.'
  }
};

const NAV_ICONS = {
  overview: 'fa-gauge-high',
  users: 'fa-users',
  categories: 'fa-folder-open',
  products: 'fa-bowl-food',
  tables: 'fa-table',
  reservations: 'fa-calendar-check',
  orders: 'fa-receipt',
  payments: 'fa-credit-card',
  reviews: 'fa-star',
  inventory: 'fa-boxes-stacked',
  vouchers: 'fa-ticket',
  shifts: 'fa-cash-register',
  kitchen: 'fa-fire-burner',
  stats: 'fa-chart-line'
};

const ENTITY_CONFIGS = {
  users: {
    endpoint: '/api/users',
    searchKey: 'search',
    createLabel: 'Thêm người dùng',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    fields: [
      { name: 'fullName', label: 'Họ tên', type: 'text', required: true },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'phone', label: 'Số điện thoại', type: 'text', required: true },
      { name: 'username', label: 'Tên đăng nhập', type: 'text', required: true },
      { name: 'password', label: 'Mật khẩu', type: 'password', requiredOnCreate: true, helper: 'Bỏ trống khi chỉnh sửa người dùng hiện tại.' },
      { name: 'avatar', label: 'Avatar', type: 'image' },
      { name: 'points', label: 'Điểm tích lũy (chỉ áp dụng CUSTOMER)', type: 'number', min: 0, max: 100000000, helper: 'Chỉ cộng dồn xét hạng cho Khách hàng (tối đa 100.000.000 điểm).' },
      { name: 'tier', label: 'Hạng thành viên (CUSTOMER)', type: 'select', options: ['MEMBER', 'SILVER', 'GOLD', 'VIP'] },
      { name: 'role', label: 'Vai trò', type: 'select', options: ['CUSTOMER', 'HOST', 'STAFF', 'KITCHEN', 'ADMIN'] },
      { name: 'pinCode', label: 'Mã PIN Quản lý (Duyệt hủy món UC23.3)', type: 'text', placeholder: 'VD: 123456' },
      { name: 'status', label: 'Trạng thái', type: 'select', options: ['ACTIVE', 'BLOCKED'] }
    ],
    columns: [
      { label: 'Họ tên', render: row => row.fullName || '-' },
      { label: 'Tài khoản', render: row => row.username || '-' },
      { label: 'Liên hệ', render: row => [row.phone, row.email].filter(Boolean).join(' • ') || '-' },
      { label: 'Vai trò', render: row => statusChip(row.role, row.role) },
      { label: 'Hạng thẻ', render: row => String(row.role || '').toUpperCase() === 'CUSTOMER' ? statusChip(row.tier || 'MEMBER', row.tier || 'MEMBER') : '<span class="muted">—</span>' },
      { label: 'Trạng thái', render: row => statusChip(row.status, row.status) },
      { label: 'Điểm', render: row => String(row.role || '').toUpperCase() === 'CUSTOMER' ? formatNumber(row.points ?? 0) : '<span class="muted">—</span>' }
    ],
    payload: row => ({
      fullName: row.fullName || '',
      email: row.email || '',
      phone: row.phone || '',
      username: row.username || '',
      avatar: row.avatar || '',
      points: row.points ?? 0,
      tier: row.tier || 'MEMBER',
      pinCode: row.pinCode || '',
      role: row.role || 'CUSTOMER',
      status: row.status || 'ACTIVE'
    })
  },
  categories: {
    endpoint: '/api/categories',
    searchKey: 'search',
    createLabel: 'Thêm danh mục',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    fields: [
      { name: 'name', label: 'Tên danh mục', type: 'text', required: true },
      { name: 'description', label: 'Mô tả', type: 'textarea' },
      { name: 'image', label: 'Ảnh', type: 'image' }
    ],
    columns: [
      { label: 'Tên', render: row => row.name || '-' },
      { label: 'Mô tả', render: row => row.description || '-' },
      { label: 'Ảnh', render: row => row.image ? `<span class="badge-inline">Có ảnh</span>` : '<span class="muted">Chưa có</span>' },
      { label: 'Số món', render: row => formatNumber(row.productCount ?? 0) }
    ],
    payload: row => ({
      name: row.name || '',
      description: row.description || '',
      image: row.image || ''
    })
  },
  products: {
    endpoint: '/api/products',
    searchKey: 'search',
    createLabel: 'Thêm sản phẩm',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    fields: [
      { name: 'name', label: 'Tên món', type: 'text', required: true },
      { name: 'description', label: 'Mô tả', type: 'textarea' },
      { name: 'price', label: 'Giá bán (₫)', type: 'number', required: true, min: 0, step: '0.01' },
      { name: 'costPrice', label: 'Giá vốn nguyên liệu dự kiến (₫ - Tính P&L)', type: 'number', min: 0, step: '0.01' },
      { name: 'stock', label: 'Số lượng tồn kho (suất)', type: 'number', min: 0 },
      { name: 'isAvailable', label: 'Đang bán', type: 'checkbox' },
      { name: 'isSecretMenu', label: '👑 Món thuộc Menu ẩn VIP (Chỉ khách hạng VIP thấy - UC25)', type: 'checkbox' },
      { name: 'category_id', label: 'Danh mục', type: 'select', options: state => (state.data.categories || []).map(category => ({ value: category.id, label: `${category.name} (#${category.id})` })) },
      { name: 'image', label: 'Ảnh', type: 'image' }
    ],
    columns: [
      { label: 'Tên món', render: row => `${row.name || '-'}${row.isSecretMenu ? ' 👑' : ''}` },
      { label: 'Danh mục', render: row => categoryLabel(row.category_id) },
      { label: 'Giá bán', render: row => formatCurrency(row.price) },
      { label: 'Tồn kho', render: row => formatNumber(row.stock ?? 0) },
      { label: 'Sẵn sàng', render: row => statusChip(row.isAvailable ? 'AVAILABLE' : 'BLOCKED', row.isAvailable ? 'Có' : 'Không') }
    ],
    payload: row => ({
      name: row.name || '',
      description: row.description || '',
      price: row.price ?? 0,
      costPrice: row.costPrice ?? 0,
      stock: row.stock ?? 0,
      isAvailable: row.isAvailable !== false,
      isSecretMenu: Boolean(row.isSecretMenu),
      category_id: row.category_id || state.data.categories?.[0]?.id || '',
      image: row.image || ''
    })
  },
  tables: {
    endpoint: '/api/tables',
    searchKey: 'search',
    createLabel: 'Thêm bàn ăn',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    fields: [
      { name: 'tableNumber', label: 'Số bàn', type: 'number', required: true, min: 1 },
      { name: 'capacity', label: 'Sức chứa (người)', type: 'number', required: true, min: 1, value: 4 },
      { name: 'qrCode', label: 'Mã QR Code Bàn', type: 'text', helper: 'Ví dụ: T1-001 (Bỏ trống tự tạo)' },
      { name: 'status', label: 'Trạng thái', type: 'select', options: ['AVAILABLE', 'OCCUPIED', 'BOOKED', 'CLEANING'] }
    ],
    columns: [
      { label: 'Số bàn', render: row => `#${row.tableNumber ?? row.id}` },
      { label: 'QR Code', render: row => row.qrCode || '-' },
      { label: 'Sức chứa', render: row => formatNumber(row.capacity ?? 0) },
      { label: 'Trạng thái', render: row => statusChip(tableStatusClass(row.calculatedStatus || row.status), row.calculatedStatus || row.status) },
      { label: 'Khách', render: row => row.guestCount ? formatNumber(row.guestCount) : '-' },
      { label: 'Thời gian dùng', render: row => row.timeUsed || '-' }
    ]
  },
  reservations: {
    endpoint: '/api/reservations',
    searchKey: 'search',
    createLabel: 'Thêm đặt bàn',
    allowCreate: true,
    allowEdit: false,
    allowDelete: false,
    customCreateMode: 'reservation',
    columns: [
      { label: 'Khách', render: row => row.guestName || '-' },
      { label: 'SĐT', render: row => row.guestPhone || '-' },
      { label: 'Thời gian', render: row => formatDateTime(row.reservationTime) },
      { label: 'Số khách', render: row => formatNumber(row.numberOfGuests ?? 0) },
      { label: 'Bàn', render: row => row.table?.tableNumber ? `#${row.table.tableNumber}` : row.table_id ? `#${row.table_id}` : '-' },
      { label: 'Trạng thái', render: row => RESERVATION_STATUS_MAP[String(row.status || 'PENDING').toUpperCase()] || statusChip(reservationStatusClass(row.status), row.status) }
    ]
  },
  orders: {
    endpoint: '/api/orders',
    searchKey: 'search',
    createLabel: 'Tạo đơn hàng',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    customCreateMode: 'order',
    columns: [
      { label: 'Mã đơn', render: row => `#${row.id}` },
      { label: 'Khách', render: row => row.User?.fullName || row.user_id ? `${row.User?.fullName || 'Khách'} (#${row.user_id})` : 'Khách vãng lai' },
      { 
        label: 'Bàn', 
        render: row => {
          const tInfo = getOrderTableInfo(row, state.data.tables);
          return `<span class="badge-inline" style="background:#e0f2fe; color:#004ac6; font-weight:700"><i class="fa-solid ${tInfo.isTakeaway ? 'fa-bag-shopping' : 'fa-chair'}"></i> ${tInfo.label}</span>`;
        } 
      },
      { label: 'Tổng tiền', render: row => formatCurrency(row.finalPrice ?? row.totalPrice) },
      { label: 'Thanh toán', render: row => statusChip(paymentStatusClass(row.paymentStatus), row.paymentStatus) },
      { label: 'Trạng thái', render: row => statusChip(orderStatusClass(row.status), row.status) }
    ]
  },
  reviews: {
    endpoint: '/api/reviews?page=1&limit=200&includeHidden=true',
    searchKey: 'search',
    createLabel: 'Làm mới danh sách',
    allowCreate: false,
    allowEdit: false,
    allowDelete: true,
    columns: [
      { label: 'Người đánh giá', render: row => row.user?.fullName || row.phone || '-' },
      { label: 'Món', render: row => row.dish_name || '-' },
      { label: 'Nội dung', render: row => row.content || '-' },
      { label: 'Phản hồi Nhà hàng', render: row => row.reply || 'Chưa phản hồi' },
      { label: 'Số sao', render: row => '★'.repeat(row.rating || 0) },
      { label: 'Ngày tạo', render: row => formatDateTime(row.created_at || row.createdAt) }
    ]
  },
  payments: {
    endpoint: '/api/payments',
    searchKey: 'search',
    createLabel: 'Làm mới danh sách',
    allowCreate: false,
    allowEdit: false,
    allowDelete: true,
    columns: [
      { label: 'Mã GD (Hệ thống)', render: row => row.transactionCode || `#PAY-${row.id}` },
      { label: 'Mã PayOS', render: row => {
          const matchNote = row.Order?.note?.match(/\[PAYOS:(\d+)\]/);
          const matchTxn = row.transactionCode?.match(/PAYOS-(\d+)/);
          const code = matchNote ? matchNote[1] : (matchTxn ? matchTxn[1] : null);
          return code ? `<span class="badge-inline" style="background:#e0f2fe; color:#0284c7; font-weight:800"><i class="fa-solid fa-qrcode"></i> ${code}</span>` : '<span class="muted">-</span>';
        }
      },
      { label: 'Mã đơn', render: row => row.Order ? `#${row.Order.id}` : row.order_id ? `#${row.order_id}` : '-' },
      { label: 'Số tiền', render: row => formatCurrency(row.amount) },
      { label: 'Phương thức', render: row => statusChip(row.paymentMethod, row.paymentMethod) },
      { label: 'Trạng thái', render: row => statusChip(row.status === 'SUCCESS' ? 'SUCCESS' : 'FAILED', row.status) },
      { label: 'Khách hàng', render: row => row.Order?.User?.fullName || 'Khách vãng lai' },
      { label: 'Thời gian', render: row => formatDateTime(row.paidAt || row.created_at) }
    ]
  }
};

const app = document.getElementById('app');
const state = {
  token: localStorage.getItem(TOKEN_KEY) || '',
  user: readJson(USER_KEY),
  activeView: 'overview',
  loading: false,
  modal: null,
  toast: [],
  aiForecast: null,
  aiForecastLoading: false,
  aiForecastScenario: '',
  data: {
    users: [],
    categories: [],
    products: [],
    tables: [],
    reservations: [],
    orders: [],
    payments: [],
    reviews: [],
    inventory: [],
    recipes: [],
    vouchers: [],
    currentShift: null,
    pnl: null,
    stats: null
  },
  filters: {
    users: '',
    categories: '',
    products: '',
    tables: '',
    reservations: '',
    orders: '',
    payments: '',
    reviews: ''
  },
  viewModes: {
    products: 'grid',
    categories: 'grid',
    tables: 'floor',
    reservations: 'cards',
    orders: 'cards',
    payments: 'cards',
    users: 'grid',
    reviews: 'cards'
  },
  activeTabs: {
    products: 'ALL',
    tables: 'ALL',
    reservations: 'ALL',
    orders: 'ALL',
    payments: 'ALL',
    users: 'ALL',
    reviews: 'ALL'
  },
  statsQuery: {
    type: 'day',
    date: ''
  }
};

function readJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function categoryLabel(categoryId) {
  const category = (state.data.categories || []).find(item => String(item.id) === String(categoryId));
  return category ? `${category.name} (#${category.id})` : categoryId ? `#${categoryId}` : '-';
}

function toast(type, title, text) {
  if (typeof window.uiToast === 'function') {
    window.uiToast(type, title, text, 3500);
    return;
  }
  const id = crypto.randomUUID();
  state.toast.push({ id, type, title, text });
  renderToasts();
  window.setTimeout(() => {
    state.toast = state.toast.filter(t => t.id !== id);
    renderToasts();
  }, 3500);
}

async function uploadImage(file) {
  const formData = new FormData();
  formData.append('image', file);
  const result = await api('/api/upload/image', { method: 'POST', body: formData });
  return result.imageUrl;
}

function getRoleRoute(role) {
  const normalized = String(role || '').toUpperCase();
  if (normalized === 'ADMIN') return 'admin';
  if (normalized === 'STAFF') return 'staff';
  if (normalized === 'KITCHEN') return 'kitchen';
  if (normalized === 'HOST') return 'host';
  return null;
}

function redirectByRole(role) {
  const route = getRoleRoute(role);
  const currentPath = window.location.pathname.split('/').pop()?.toLowerCase() || '';

  if (route === 'staff' && !currentPath.endsWith('staff.html')) {
    window.location.assign('./staff.html');
    return true;
  }

  if (route === 'host' && !currentPath.endsWith('host.html')) {
    window.location.assign('./host.html');
    return true;
  }

  if (route === 'kitchen' && !currentPath.endsWith('kitchen.html')) {
    window.location.assign('./kitchen.html');
    return true;
  }

  if (route === 'admin' && currentPath && !currentPath.endsWith('index.html')) {
    window.location.assign('./index.html');
    return true;
  }

  return false;
}

let adminAutoRefreshTimer = null;
let adminAutoRefreshBusy = false;
let lastKnownMaxIds = { reservation: 0, order: 0, review: 0, contact: 0 };

function captureMaxIds() {
  const getMaxId = list => Array.isArray(list) && list.length
    ? Math.max(...list.map(item => Number(item.id || 0)))
    : 0;
  return {
    reservation: getMaxId(state.data.reservations),
    order: getMaxId(state.data.orders),
    review: getMaxId(state.data.reviews?.data || state.data.reviews),
    contact: getMaxId(state.data.contacts)
  };
}

function isUserInteractingWithForm() {
  if (state.modal || state.loading || state.aiForecastLoading) return true;
  const payModal = document.querySelector('#staff-payment-modal');
  if (payModal && !payModal.classList.contains('hidden')) return true;
  const active = document.activeElement;
  if (active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return true;
  return false;
}

function startAdminAutoRefresh() {
  if (adminAutoRefreshTimer) clearInterval(adminAutoRefreshTimer);
  lastKnownMaxIds = captureMaxIds();

  adminAutoRefreshTimer = setInterval(async () => {
    if (!state.token || document.hidden || adminAutoRefreshBusy || isUserInteractingWithForm()) return;
    adminAutoRefreshBusy = true;
    try {
      const prev = { ...lastKnownMaxIds };
      await loadAllData();
      const next = captureMaxIds();

      if (prev.reservation > 0 && next.reservation > prev.reservation) {
        const newRes = asList(state.data.reservations).find(r => Number(r.id) === next.reservation);
        toast('info', '🔔 Có khách đặt bàn mới!', `Đặt bàn #${next.reservation}${newRes?.customerName ? ` — ${newRes.customerName}` : ''} (${newRes?.guestCount || newRes?.number_of_guests || 2} khách).`);
      }
      if (prev.order > 0 && next.order > prev.order) {
        toast('info', '🔔 Có đơn hàng mới!', `Đơn hàng #${next.order} vừa được gửi lên hệ thống.`);
      }
      if (prev.review > 0 && next.review > prev.review) {
        toast('info', '⭐ Có đánh giá mới!', `Khách hàng vừa gửi đánh giá #${next.review}.`);
      }
      if (prev.contact > 0 && next.contact > prev.contact) {
        const newContact = asList(state.data.contacts).find(c => Number(c.id) === next.contact);
        toast('info', '📩 Có liên hệ / góp ý mới!', newContact?.title || `Khách hàng vừa gửi liên hệ #${next.contact}.`);
      }

      lastKnownMaxIds = next;
      if (!isUserInteractingWithForm()) {
        render();
      }
    } catch (err) {
      if (err?.status === 401) {
        handleAuthError(err);
      }
      // Bỏ qua lỗi mạng tạm thời trong background sync
    } finally {
      adminAutoRefreshBusy = false;
    }
  }, 8000);
}

function stopAdminAutoRefresh() {
  if (adminAutoRefreshTimer) {
    clearInterval(adminAutoRefreshTimer);
    adminAutoRefreshTimer = null;
  }
}

async function boot() {
  if (!state.token) {
    stopAdminAutoRefresh();
    render();
    return;
  }

  const role = String(state.user?.role || '').toUpperCase();
  if (role === 'CUSTOMER') {
    toast('danger', 'Tài khoản không đủ quyền', 'Vui lòng đăng nhập bằng tài khoản quản trị để sử dụng trang quản trị.');
    clearAuth();
    render();
    return;
  }

  if (redirectByRole(role)) {
    return;
  }

  state.loading = true;
  render();

  try {
    await loadAllData();
    if (!['ADMIN', 'STAFF'].includes(role)) {
      toast('danger', 'Tài khoản không đủ quyền', 'Vui lòng đăng nhập bằng tài khoản ADMIN hoặc STAFF để sử dụng trang quản trị.');
      clearAuth();
      render();
      return;
    }
    startAdminAutoRefresh();
    render();
  } catch (error) {
    handleAuthError(error);
  } finally {
    state.loading = false;
    render();
  }
}

async function loadAllData() {
  const role = String(state.user?.role || '').toUpperCase();
  const statsQuery = new URLSearchParams();
  statsQuery.set('type', state.statsQuery.type);
  if (state.statsQuery.date) {
    statsQuery.set('date', state.statsQuery.date);
  }

  const requests = {
    categories: api('/api/categories'),
    products: api('/api/products'),
    tables: api('/api/tables'),
    reservations: api('/api/reservations'),
    orders: api('/api/orders'),
    payments: api('/api/payments'),
    reviews: api('/api/reviews?page=1&limit=200&includeHidden=true'),
    inventory: api('/api/ops/inventory'),
    inventoryTransactions: api('/api/ops/inventory/transactions'),
    recipes: api('/api/ops/recipes'),
    vouchers: api('/api/ops/vouchers?includeSecret=true'),
    currentShift: api('/api/ops/shifts/current'),
    shiftLogs: api('/api/ops/shifts/logs'),
    pnl: api('/api/ops/analytics/pnl'),
    users: api('/api/users'),
    networkInfo: api('/api/system/network-info')
  };

  if (role === 'ADMIN') {
    requests.stats = api(`/api/stats?${statsQuery.toString()}`);
    requests.contacts = api('/api/contact');
  }

  const ARRAY_KEYS = new Set([
    'categories', 'products', 'tables', 'reservations', 'orders',
    'payments', 'inventory', 'inventoryTransactions', 'recipes', 'vouchers', 'users', 'contacts'
  ]);
  let authError = null;

  const entries = await Promise.all(
    Object.entries(requests).map(async ([key, promise]) => {
      try {
        return [key, await promise];
      } catch (error) {
        if (error?.status === 401 && !authError) {
          authError = error;
        }
        return [key, ARRAY_KEYS.has(key) ? [] : { __error: error.message }];
      }
    })
  );

  if (authError) {
    throw authError;
  }

  for (const [key, value] of entries) {
    state.data[key] = ARRAY_KEYS.has(key) ? asList(value) : value;
  }
  if (state.data.networkInfo && state.data.networkInfo.lanHttpOrigin) {
    window.__lanBaseUrl = state.data.networkInfo.lanHttpOrigin;
  }
  if (Array.isArray(state.data.tables)) {
    window.__tablesList = state.data.tables;
  }
  if (Array.isArray(state.data.orders)) {
    window.__ordersList = state.data.orders;
  }
  if (Array.isArray(state.data.reservations)) {
    window.__reservationsList = state.data.reservations;
  }
  if (Array.isArray(state.data.payments)) {
    window.__paymentsList = state.data.payments;
  }
  if (Array.isArray(state.data.users)) {
    window.__usersList = state.data.users;
  }
}

function clearAuth() {
  stopAdminAutoRefresh();
  state.token = '';
  state.user = null;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

function persistAuth(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function handleAuthError(error) {
  if (error?.status === 401 || error?.status === 403) {
    clearAuth();
    toast('danger', 'Phiên đăng nhập hết hạn', 'Vui lòng đăng nhập lại bằng tài khoản quản trị.');
    render();
    return;
  }
  toast('danger', 'Lỗi tải dữ liệu', error.message || 'Không thể tải dữ liệu quản trị.');
}

function render() {
  if (!state.token) {
    app.innerHTML = renderLogin();
    bindLogin();
    renderToasts();
    return;
  }

  const role = String(state.user?.role || '').toUpperCase();
  if (!['ADMIN', 'STAFF', 'HOST', 'KITCHEN'].includes(role)) {
    app.innerHTML = renderNonAdmin();
    bindGlobalEvents();
    renderToasts();
    return;
  }

  const activeEl = document.activeElement;
  const savedSidebarNavScroll = app.querySelector('.admin-sidebar-nav')?.scrollTop || 0;
  const savedSidebarShellScroll = app.querySelector('.admin-sidebar-shell')?.scrollTop || 0;
  let savedFocus = null;
  if (activeEl && activeEl.tagName === 'INPUT' && (activeEl.dataset?.action === 'search-input' || activeEl.id)) {
    savedFocus = {
      id: activeEl.id || '',
      action: activeEl.dataset?.action || '',
      view: activeEl.dataset?.view || '',
      selectionStart: activeEl.selectionStart,
      selectionEnd: activeEl.selectionEnd
    };
  }

  // Phân quyền Sidebar & Dashboard riêng biệt cho từng Role (ADMIN / STAFF / HOST / KITCHEN)
  const ROLE_DASHBOARD_CONFIG = {
    ADMIN: {
      defaultView: 'overview',
      subtitle: 'Quản trị toàn hệ thống (ADMIN)',
      sections: [
        ['Tổng quan', ['overview']],
        ['Quản lý thực đơn', ['products', 'categories']],
        ['Quản lý Kho & Tồn kho', ['inventory']],
        ['Phục vụ, Đặt bàn & Bếp KDS', ['tables', 'reservations', 'orders', 'kitchen']],
        ['Thanh toán & Thu ngân', ['payments', 'shifts', 'vouchers']],
        ['Khách hàng & Đánh giá', ['users', 'reviews']],
        ['Báo cáo & P&L', ['stats']]
      ]
    },
    STAFF: {
      defaultView: 'orders',
      subtitle: 'Thu ngân & Phục vụ POS (STAFF)',
      sections: [
        ['Tổng quan', ['overview']],
        ['Phục vụ & Đặt bàn', ['tables', 'reservations', 'orders']],
        ['Thanh toán & Ca thu ngân', ['payments', 'shifts', 'vouchers']],
        ['Khách hàng & Đánh giá', ['users', 'reviews']]
      ]
    },
    HOST: {
      defaultView: 'reservations',
      subtitle: 'Lễ tân Sảnh & Xếp bàn (HOST)',
      sections: [
        ['Lễ tân & Điều phối bàn', ['reservations', 'tables']],
        ['Tra cứu khách hàng', ['users']]
      ]
    },
    KITCHEN: {
      defaultView: 'kitchen',
      subtitle: 'Bộ phận Bếp KDS (KITCHEN)',
      sections: [
        ['Chế biến & Hủy món', ['kitchen']],
        ['Báo hết món & Kho bếp', ['products', 'inventory']]
      ]
    }
  };

  const roleCfg = ROLE_DASHBOARD_CONFIG[role] || ROLE_DASHBOARD_CONFIG.STAFF;
  const sidebarSections = roleCfg.sections;
  const allowedViews = sidebarSections.flatMap(([, views]) => views);
  if (!allowedViews.includes(state.activeView)) {
    state.activeView = roleCfg.defaultView;
  }

  app.innerHTML = `
    <div class="admin-new-shell">
      <aside class="admin-sidebar-shell">
        <div class="admin-brand-box">
          <div class="admin-brand-badge">
            <div class="admin-brand-logo-wrap">
              <img src="/uploads/logo.png" alt="FutureSushi Logo" class="admin-brand-logo" onerror="this.onerror=null; this.src='uploads/logo.png';" />
            </div>
            <div>
              <h1 class="admin-brand-title">FutureSushi</h1>
              <p class="admin-brand-subtitle">${escapeHtml(roleCfg.subtitle)}</p>
            </div>
          </div>
          <div class="admin-system-status">
            <span class="status-pulse-dot"></span>
            <span>Hệ thống trực tuyến</span>
          </div>
        </div>

        <nav class="admin-sidebar-nav" aria-label="Navigation">
          ${sidebarSections.map(([title, views]) => renderSidebarGroup(title, views)).join('')}
        </nav>

        <div class="admin-sidebar-profile">
          <div class="admin-profile-avatar">${escapeHtml(userInitials(state.user))}</div>
          <div class="admin-profile-copy">
            <div class="admin-profile-name">${escapeHtml(state.user?.fullName || state.user?.username || 'Admin')}</div>
            <div class="admin-profile-role">${escapeHtml(state.user?.role || 'ADMIN')}</div>
          </div>
          <button class="admin-logout-button" data-action="logout" title="Đăng xuất khỏi hệ thống">
            <i class="fa-solid fa-right-from-bracket"></i>
          </button>
        </div>
      </aside>

      <main class="admin-content-shell">
        <header class="admin-topbar-shell">
          <div class="admin-topbar-left">
            <div class="admin-breadcrumb">
              <span>Trang chủ</span>
              <i class="fa-solid fa-chevron-right"></i>
              <strong class="current">${escapeHtml(VIEW_META[state.activeView].title)}</strong>
            </div>
          </div>

          <div class="admin-search-box">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input type="text" placeholder="Tìm kiếm nhanh hệ thống..." value="${escapeHtml(state.filters[state.activeView] || '')}" data-action="search-input" data-view="${state.activeView}" />
          </div>

          <div class="admin-topbar-right">
            <div class="admin-live-clock" title="Dashboard tự động đồng bộ dữ liệu mới mỗi 8 giây (không cần nhấn F5)">
              <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#22c55e; margin-right:5px;"></span>
              <span style="font-size:0.78rem; color:#15803d; font-weight:700; margin-right:6px;">Live</span>
              <i class="fa-regular fa-clock"></i>
              <span>${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            ${(() => {
              const unreadContacts = asList(state.data.contacts).filter(c => !c.isRead).length;
              const pendingOrdersCnt = asList(state.data.orders).filter(o => String(o.status).toUpperCase() === 'PENDING' || asList(o.OrderItems).some(i => String(i.status).toUpperCase() === 'PENDING_APPROVAL')).length;
              const pendingResCnt = asList(state.data.reservations).filter(r => String(r.status).toUpperCase() === 'PENDING').length;
              const lowStockCnt = asList(state.data.products).filter(p => Number(p.stock ?? 0) <= 5 || p.isAvailable === false).length;
              const totalAlerts = unreadContacts + pendingOrdersCnt + pendingResCnt + lowStockCnt;
              return `
                <button type="button" class="admin-noti-btn" data-action="open-contacts-modal" title="Hộp thư Liên hệ & Góp ý khách hàng (${unreadContacts} chưa đọc)" style="border:none; cursor:pointer; position:relative; margin-right:4px">
                  <i class="fa-solid fa-envelope-open-text"></i>
                  ${unreadContacts > 0 ? `<span class="noti-badge" style="display:flex; align-items:center; justify-content:center; min-width:18px; height:18px; padding:0 4px; font-size:0.68rem; font-weight:800; color:#fff; top:-3px; right:-3px; background:#2563eb">${unreadContacts > 99 ? '99+' : unreadContacts}</span>` : ''}
                </button>
                <button type="button" class="admin-noti-btn" data-action="open-notifications-modal" title="Xem trung tâm thông báo hệ thống (${totalAlerts} mục)" style="border:none; cursor:pointer; position:relative">
                  <i class="fa-solid fa-bell"></i>
                  ${totalAlerts > 0 ? `<span class="noti-badge" style="display:flex; align-items:center; justify-content:center; min-width:18px; height:18px; padding:0 4px; font-size:0.68rem; font-weight:800; color:#fff; top:-3px; right:-3px">${totalAlerts > 99 ? '99+' : totalAlerts}</span>` : ''}
                </button>
              `;
            })()}
            <div class="admin-topbar-divider"></div>
            <button class="admin-header-cta" data-action="switch-view" data-view="orders">
              <i class="fa-solid fa-bolt"></i>
              POS Gọi Món
            </button>
          </div>
        </header>

        <section class="admin-main-content">
          ${renderActiveView()}
        </section>
      </main>
    </div>
    ${renderModal()}
    <div class="toast-stack">${state.toast.map(renderToast).join('')}</div>
  `;

  bindGlobalEvents();

  // Khôi phục vị trí thanh cuộn Sidebar (tránh nhảy lên đầu trang khi chuyển mục)
  const newSidebarNav = app.querySelector('.admin-sidebar-nav');
  if (newSidebarNav && savedSidebarNavScroll > 0) newSidebarNav.scrollTop = savedSidebarNavScroll;
  const newSidebarShell = app.querySelector('.admin-sidebar-shell');
  if (newSidebarShell && savedSidebarShellScroll > 0) newSidebarShell.scrollTop = savedSidebarShellScroll;

  if (savedFocus) {
    let restoreEl = null;
    if (savedFocus.id) {
      restoreEl = document.getElementById(savedFocus.id);
    } else if (savedFocus.action === 'search-input') {
      const candidates = app.querySelectorAll(`[data-action="search-input"][data-view="${savedFocus.view}"]`);
      restoreEl = candidates[candidates.length - 1] || candidates[0];
    }
    if (restoreEl) {
      restoreEl.focus();
      try {
        if (typeof savedFocus.selectionStart === 'number') {
          restoreEl.setSelectionRange(savedFocus.selectionStart, savedFocus.selectionEnd);
        }
      } catch (_) {}
    }
  }
}

function renderNonAdmin() {
  return `
    <div class="auth-screen">
      <div class="auth-bg-ambient">
        <div class="auth-blob auth-blob-1"></div>
        <div class="auth-blob auth-blob-2"></div>
      </div>
      <section class="auth-card auth-card-warning" style="text-align:center">
        <div class="auth-warning-icon">
          <i class="fa-solid fa-triangle-exclamation"></i>
        </div>
        <h1 class="auth-title">Tài khoản không đủ quyền</h1>
        <p class="auth-copy">Trang quản trị chỉ mở cho tài khoản nhân sự có vai trò <strong>ADMIN</strong>, <strong>STAFF</strong>, <strong>HOST</strong> hoặc <strong>KITCHEN</strong>. Khách hàng vui lòng quay về trang đặt món.</p>
        <div style="display:flex; gap:0.75rem; justify-content:center; margin-top:1.2rem; flex-wrap:wrap">
          <a href="/customer/index.html" class="btn btn-secondary">
            <i class="fa-solid fa-house"></i> Về trang Khách hàng
          </a>
          <button class="btn btn-primary btn-login-submit" data-action="logout">
            <i class="fa-solid fa-right-from-bracket"></i> Đăng xuất tài khoản
          </button>
        </div>
      </section>
    </div>
  `;
}

function renderLogin() {
  return `
    <div class="auth-screen">
      <div class="auth-bg-ambient">
        <div class="auth-blob auth-blob-1"></div>
        <div class="auth-blob auth-blob-2"></div>
      </div>
      
      <section class="auth-card">
        <div class="auth-brand-logo">
          <img src="/uploads/logo.png" alt="FutureSushi Logo" onerror="this.onerror=null; this.src='uploads/logo.png';" />
        </div>
        
        <div class="auth-header">
          <h1 class="auth-title">Đăng nhập quản trị</h1>
          <p class="auth-copy">Vui lòng nhập tài khoản để truy cập hệ thống FutureSushi</p>
        </div>

        <form class="auth-form" data-form="login">
          <div class="field">
            <label for="account">Tên đăng nhập hoặc Số điện thoại</label>
            <div class="input-wrapper">
              <input id="account" name="account" type="text" autocomplete="username" required placeholder="Tên đăng nhập / SĐT..." />
              <i class="fa-solid fa-user input-icon"></i>
            </div>
          </div>

          <div class="field">
            <label for="password">Mật khẩu</label>
            <div class="input-wrapper">
              <input id="password" name="password" type="password" autocomplete="current-password" required placeholder="Mật khẩu..." />
              <i class="fa-solid fa-lock input-icon"></i>
              <button type="button" class="btn-toggle-password" id="toggle-pw" title="Ẩn/Hiện mật khẩu">
                <i class="fa-solid fa-eye"></i>
              </button>
            </div>
          </div>

          <div class="auth-options">
            <label class="remember-me">
              <input type="checkbox" id="remember" checked />
              <span>Ghi nhớ phiên đăng nhập</span>
            </label>
          </div>

          <button type="submit" class="btn btn-primary btn-login-submit">
            <span>Đăng nhập</span>
            <i class="fa-solid fa-arrow-right"></i>
          </button>

          <div class="auth-footer-security">
            <i class="fa-solid fa-shield-halved"></i> System Secured • FutureSushi Management Suite
          </div>
        </form>
      </section>
    </div>
  `;
}



function renderSidebarGroup(title, views) {
  return `
    <section class="admin-sidebar-section">
      <div class="admin-sidebar-section-title">${escapeHtml(title)}</div>
      ${views.map(view => navItem(view)).join('')}
    </section>
  `;
}

function navItem(view) {
  const active = state.activeView === view ? 'active' : '';
  const labelMap = {
    overview: 'Trang tổng quan',
    users: 'Người dùng',
    categories: 'Danh mục món',
    products: 'Quản lý món ăn',
    tables: 'Quản lý bàn',
    reservations: 'Đặt bàn trước',
    orders: 'Quản lý đơn hàng',
    kitchen: 'Bếp KDS & Chế biến',
    payments: 'Lịch sử thanh toán',
    shifts: 'Ca thu ngân & Hủy PIN',
    vouchers: 'Mã giảm giá (Voucher)',
    inventory: 'Kho Barcode & Recipe',
    reviews: 'Đánh giá & Phản hồi',
    stats: 'Báo cáo & Lợi nhuận P&L'
  };

  let countBadge = '';
  if (view === 'orders') {
    const pending = asList(state.data.orders).filter(o => String(o.status).toUpperCase() === 'PENDING').length;
    if (pending > 0) countBadge = `<span class="nav-badge badge-rose">${pending} mới</span>`;
  } else if (view === 'kitchen') {
    const cooking = asList(state.data.orders).filter(o => ['PENDING', 'CONFIRMED', 'PREPARING'].includes(String(o.status).toUpperCase())).length;
    if (cooking > 0) countBadge = `<span class="nav-badge badge-rose">${cooking} đơn</span>`;
  } else if (view === 'reservations') {
    const pending = asList(state.data.reservations).filter(r => String(r.status).toUpperCase() === 'PENDING').length;
    if (pending > 0) countBadge = `<span class="nav-badge badge-amber">${pending} chờ</span>`;
  } else if (view === 'tables') {
    const occupied = asList(state.data.tables).filter(t => String(t.calculatedStatus || t.status).toUpperCase() === 'OCCUPIED').length;
    if (occupied > 0) countBadge = `<span class="nav-badge badge-blue">${occupied} có khách</span>`;
  }

  return `
    <button class="nav-item ${active}" data-action="switch-view" data-view="${view}">
      <span class="nav-item-main">
        <span class="nav-icon-box"><i class="fa-solid ${NAV_ICONS[view]}"></i></span>
        <span class="nav-label">${labelMap[view]}</span>
      </span>
      ${countBadge}
    </button>
  `;
}

function renderActiveView() {
  if (state.loading) {
    return `
      <section class="panel loading-state">
        <div class="spinner"></div>
        <p>Đang tải dữ liệu quản trị...</p>
      </section>
    `;
  }

  if (state.activeView === 'overview') {
    return renderOverview();
  }

  if (state.activeView === 'stats') {
    return renderStats();
  }

  if (state.activeView === 'inventory') {
    return renderInventoryView();
  }

  if (state.activeView === 'vouchers') {
    return renderVouchersView();
  }

  if (state.activeView === 'shifts') {
    return renderShiftsView();
  }

  if (state.activeView === 'kitchen') {
    return renderKitchenView();
  }

  return renderEntityView(state.activeView);
}

function renderOverview() {
  const stats = state.data.stats || {};
  const orders = asList(state.data.orders);
  const tables = asList(state.data.tables);
  const products = asList(state.data.products);
  const payments = asList(state.data.payments);
  const users = asList(state.data.users);

  const recentOrders = orders.slice(0, 5);

  // L05: Tính toàn bộ KPI từ dữ liệu THẬT (không dùng số cố định +15.4%, +8.2%, +12%, 68%)
  const completedOrders = orders.filter(o => String(o.status).toUpperCase() === 'COMPLETED');
  const completedOrdersCount = completedOrders.length;
  const paidCompletedOrders = completedOrders.filter(o => String(o.paymentStatus).toUpperCase() === 'PAID');
  const cancelledOrdersCount = orders.filter(o => String(o.status).toUpperCase() === 'CANCELLED').length;
  const cancellationRate = orders.length > 0 ? ((cancelledOrdersCount / orders.length) * 100).toFixed(1) : '0.0';

  const totalRevenueAll = paidCompletedOrders.reduce((s, o) => s + Number(o.finalPrice ?? o.totalPrice ?? 0), 0);
  const displayRevenue = Number(stats?.totalRevenue || 0) > 0 ? Number(stats.totalRevenue) : totalRevenueAll;

  // So sánh 7 ngày gần nhất vs 7 ngày trước đó để tính % tăng trưởng thật
  const nowMs = Date.now();
  const DAY_MS = 86400000;
  const curStart = nowMs - 7 * DAY_MS;
  const prevStart = nowMs - 14 * DAY_MS;
  const getOrderTs = o => new Date(o.createdAt || o.created_at || 0).getTime();

  const cur7dCompleted = paidCompletedOrders.filter(o => getOrderTs(o) >= curStart);
  const prev7dCompleted = paidCompletedOrders.filter(o => {
    const ts = getOrderTs(o);
    return ts >= prevStart && ts < curStart;
  });
  const cur7dRev = cur7dCompleted.reduce((s, o) => s + Number(o.finalPrice ?? o.totalPrice ?? 0), 0);
  const prev7dRev = prev7dCompleted.reduce((s, o) => s + Number(o.finalPrice ?? o.totalPrice ?? 0), 0);

  const calcGrowthBadge = (curVal, prevVal, unitLabel) => {
    if (prevVal > 0) {
      const pct = ((curVal - prevVal) / prevVal) * 100;
      const sign = pct >= 0 ? '+' : '';
      return {
        cls: pct >= 0 ? 'up' : 'down',
        text: `${sign}${pct.toFixed(1)}% (7n)`,
        title: `So sánh 7 ngày gần nhất vs 7 ngày trước đó`
      };
    }
    return {
      cls: 'neutral',
      text: curVal > 0 ? `7n: ${unitLabel}` : 'Chưa có kỳ trước',
      title: 'Dữ liệu thực tế 7 ngày gần nhất'
    };
  };

  const revGrowth = calcGrowthBadge(cur7dRev, prev7dRev, formatCurrency(cur7dRev));
  const ordGrowth = calcGrowthBadge(cur7dCompleted.length, prev7dCompleted.length, `${cur7dCompleted.length} đơn`);

  // Khách hàng thật (chỉ đếm vai trò CUSTOMER) & Tỷ lệ khách quay lại thật (>= 2 đơn không hủy)
  const customerUsers = users.filter(u => String(u.role || 'CUSTOMER').toUpperCase() === 'CUSTOMER');
  const orderCountByUser = new Map();
  for (const o of orders) {
    if (String(o.status).toUpperCase() === 'CANCELLED') continue;
    if (o.user_id) {
      const uid = String(o.user_id);
      orderCountByUser.set(uid, (orderCountByUser.get(uid) || 0) + 1);
    }
  }
  const uniqueOrderingCustomers = orderCountByUser.size;
  const returningCustomers = [...orderCountByUser.values()].filter(cnt => cnt >= 2).length;
  const returningRate = uniqueOrderingCustomers > 0
    ? ((returningCustomers / uniqueOrderingCustomers) * 100).toFixed(1)
    : '0.0';
  const cur7dNewCustomers = customerUsers.filter(u => new Date(u.createdAt || u.created_at || 0).getTime() >= curStart).length;
  const prev7dNewCustomers = customerUsers.filter(u => {
    const ts = new Date(u.createdAt || u.created_at || 0).getTime();
    return ts >= prevStart && ts < curStart;
  }).length;
  const custGrowth = calcGrowthBadge(cur7dNewCustomers, prev7dNewCustomers, `+${cur7dNewCustomers} mới`);

  // Biểu đồ doanh thu 7 ngày thực tế
  const dailyBuckets = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(nowMs - i * DAY_MS);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    dailyBuckets.push({ key, label, rev: 0, count: 0 });
  }
  for (const o of paidCompletedOrders) {
    const d = new Date(o.createdAt || o.created_at || 0);
    if (isNaN(d)) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const bucket = dailyBuckets.find(b => b.key === key);
    if (bucket) {
      bucket.rev += Number(o.finalPrice ?? o.totalPrice ?? 0);
      bucket.count += 1;
    }
  }
  const maxDailyRev = Math.max(1, ...dailyBuckets.map(b => b.rev));

  // --- Dynamic Alerts Calculation ---
  const lowStockProducts = products.filter(p => (p.stock !== undefined && p.stock !== null && p.stock <= 5) || p.isAvailable === false || String(p.status).toUpperCase() === 'OUT_OF_STOCK');
  const cleaningTables = tables.filter(t => (t.calculatedStatus || t.status) === 'CLEANING');
  const occupiedTables = tables.filter(t => (t.calculatedStatus || t.status) === 'OCCUPIED');
  const readyUnpaidOrders = orders.filter(o => String(o.status).toUpperCase() === 'READY' && String(o.paymentStatus).toUpperCase() !== 'PAID');

  const payosTotalAmount = payments
    .filter(p => String(p.status).toUpperCase() === 'SUCCESS' && classifyPaymentMethod(p) !== 'CASH')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  return `
    <!-- Hero Banner Greeting -->
    <div style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 1.35rem 1.6rem; border-radius: 20px; color: #ffffff; margin-bottom: 1.25rem; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 10px 25px rgba(15,23,42,0.12); flex-wrap: wrap; gap: 1rem;">
      <div>
        <div style="display:flex; align-items:center; gap:0.5rem; margin-bottom:0.25rem">
          <span style="background:rgba(59,130,246,0.2); color:#60a5fa; padding:0.2rem 0.6rem; border-radius:8px; font-size:0.75rem; font-weight:800; text-transform:uppercase; letter-spacing:0.5px">Dashboard Realtime</span>
          <span style="font-size:0.8rem; color:#94a3b8;"><i class="fa-regular fa-calendar-check" style="color:#38bdf8"></i> Hôm nay: ${new Date().toLocaleDateString('vi-VN')}</span>
        </div>
        <h2 style="font-size: 1.4rem; font-weight: 900; margin: 0; color: #ffffff;">Tổng quan Hoạt động Nhà Hàng</h2>
        <p style="font-size: 0.85rem; color: #94a3b8; margin: 0.2rem 0 0 0;">Theo dõi tình trạng tồn kho, sơ đồ bàn, đơn hàng POS & giao dịch PayOS realtime.</p>
      </div>
      <div style="display:flex; gap:0.6rem; flex-wrap:wrap">
        <button class="btn btn-primary" data-action="switch-view" data-view="orders" style="background:linear-gradient(135deg, #2563eb, #1d4ed8); font-weight:800; font-size:0.85rem"><i class="fa-solid fa-plus"></i> Quản lý Đơn POS</button>
        <button class="btn btn-primary" data-action="switch-view" data-view="inventory" style="background:linear-gradient(135deg, #7c3aed, #6d28d9); font-weight:800; font-size:0.85rem"><i class="fa-solid fa-boxes-stacked"></i> Quản lý Kho & Tồn kho (${products.length} món)</button>
        <button class="btn btn-secondary" data-action="switch-view" data-view="tables" style="background:rgba(255,255,255,0.1); color:#fff; border:1px solid rgba(255,255,255,0.2); font-weight:700; font-size:0.85rem"><i class="fa-solid fa-chair"></i> Sơ đồ Bàn (${occupiedTables.length}/${tables.length})</button>
      </div>
    </div>

    <!-- Dynamic Alert Cards Section -->
    <section class="smart-alerts-strip" style="display:grid; gap:0.85rem; margin-bottom:1.25rem">
      
      <!-- Alert 1: Stock Inventory Alert -->
      ${lowStockProducts.length > 0 ? `
        <div style="background: linear-gradient(90deg, #fff7ed 0%, #ffedd5 100%); border: 1px solid #fed7aa; border-radius: 16px; padding: 0.9rem 1.2rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; box-shadow: 0 4px 12px rgba(249,115,22,0.06); flex-wrap: wrap;">
          <div style="display: flex; align-items: center; gap: 0.85rem; flex: 1; min-width: 280px;">
            <span style="background: #f97316; color: white; width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; font-size: 1.1rem; flex-shrink: 0; box-shadow: 0 4px 10px rgba(249,115,22,0.3);"><i class="fa-solid fa-triangle-exclamation"></i></span>
            <div>
              <strong style="color: #9a3412; font-size: 0.92rem; display: block;">
                Cảnh báo tồn kho: Có ${lowStockProducts.length} món sắp hết / tạm ngưng
              </strong>
              <div style="font-size: 0.82rem; color: #c2410c; margin-top: 0.15rem;">
                Món cảnh báo: ${lowStockProducts.slice(0, 3).map(p => `<strong>${escapeHtml(p.name)}</strong> (Tồn: ${p.stock ?? 0})`).join(', ')}${lowStockProducts.length > 3 ? ` và ${lowStockProducts.length - 3} món khác...` : ''}
              </div>
            </div>
          </div>
          <button class="btn btn-warning btn-small" data-action="switch-view" data-view="products" style="font-weight: 800; font-size: 0.82rem; padding: 0.45rem 0.85rem;">
            <i class="fa-solid fa-boxes-stacked"></i> Nạp thêm kho (${lowStockProducts.length} món)
          </button>
        </div>
      ` : `
        <div style="background: linear-gradient(90deg, #f0fdf4 0%, #dcfce7 100%); border: 1px solid #bbf7d0; border-radius: 16px; padding: 0.75rem 1.2rem; display: flex; align-items: center; justify-content: space-between;">
          <div style="display: flex; align-items: center; gap: 0.75rem;">
            <span style="background: #16a34a; color: white; width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; font-size: 0.95rem;"><i class="fa-solid fa-circle-check"></i></span>
            <div>
              <strong style="color: #166534; font-size: 0.88rem;">Kho hàng ổn định: Tất cả thực đơn đều đủ nguyên liệu phục vụ</strong>
            </div>
          </div>
          <button class="btn btn-ghost btn-small" data-action="switch-view" data-view="products" style="font-size:0.78rem; font-weight:700">Xem thực đơn (${products.length} món)</button>
        </div>
      `}

      <!-- Alert 2: Tin nhắn Liên hệ mới từ khách hàng (dành cho Quản trị viên) -->
      ${(() => {
        const unreadContactsList = Array.isArray(state.data.contacts) ? state.data.contacts.filter(c => !c.isRead) : [];
        if (unreadContactsList.length === 0) return '';
        const latestContact = unreadContactsList[0];
        const previewSnippet = String(latestContact?.content || '').replace(/\s+/g, ' ').trim().slice(0, 140);
        return `
        <div style="background: linear-gradient(90deg, #eff6ff 0%, #dbeafe 100%); border: 1px solid #bfdbfe; border-radius: 16px; padding: 0.9rem 1.2rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;">
          <div data-action="open-contacts-modal" style="display: flex; align-items: center; gap: 0.85rem; flex: 1; min-width: 280px; cursor: pointer;" title="Bấm để xem toàn bộ nội dung góp ý khách hàng">
            <span style="background: #2563eb; color: white; width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; font-size: 1.05rem; flex-shrink: 0;"><i class="fa-solid fa-envelope-open-text"></i></span>
            <div>
              <strong style="color: #1e40af; font-size: 0.92rem; display: block;">
                Có ${unreadContactsList.length} liên hệ / góp ý mới từ khách hàng
              </strong>
              <div style="font-size: 0.82rem; color: #1d4ed8; margin-top: 0.15rem; font-weight: 700;">
                Mới nhất: ${escapeHtml(latestContact?.title || '')}
              </div>
              ${previewSnippet ? `<div style="font-size: 0.78rem; color: #334155; margin-top: 0.15rem;">${escapeHtml(previewSnippet)}${String(latestContact?.content || '').length > 140 ? '...' : ''}</div>` : ''}
            </div>
          </div>
          <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center">
            <button type="button" class="btn btn-secondary btn-small" data-action="open-contacts-modal" style="font-weight:700; background:#ffffff; color:#1d4ed8; border-color:#93c5fd">
              <i class="fa-solid fa-eye"></i> Xem nội dung góp ý
            </button>
            <button type="button" class="btn btn-primary btn-small" data-action="dismiss-contact-noti" data-id="${latestContact?.id}" style="font-weight:700;">
              <i class="fa-solid fa-check"></i> Đánh dấu đã đọc
            </button>
          </div>
        </div>
      `;
      })()}

    </section>

    <!-- KPI Summary Cards (100% tính từ dữ liệu thật) -->
    <section class="dashboard-kpis">
      <article class="dashboard-kpi-card">
        <div class="dashboard-kpi-header">
          <span class="dashboard-kpi-icon"><i class="fa-solid fa-money-bill-wave"></i></span>
          <span class="dashboard-kpi-trend ${revGrowth.cls}" title="${escapeHtml(revGrowth.title)}">${escapeHtml(revGrowth.text)}</span>
        </div>
        <div class="dashboard-kpi-label">Doanh thu đã thanh toán</div>
        <div class="dashboard-kpi-value">${formatCurrency(displayRevenue)}</div>
        <div style="font-size:0.75rem; color:#5f748d; margin-top:0.4rem">PayOS / VietQR: <strong style="color:#0284c7">${formatCurrency(payosTotalAmount)}</strong></div>
      </article>

      <article class="dashboard-kpi-card">
        <div class="dashboard-kpi-header">
          <span class="dashboard-kpi-icon"><i class="fa-solid fa-cart-shopping"></i></span>
          <span class="dashboard-kpi-trend ${ordGrowth.cls}" title="${escapeHtml(ordGrowth.title)}">${escapeHtml(ordGrowth.text)}</span>
        </div>
        <div class="dashboard-kpi-label">Đơn hàng hoàn thành</div>
        <div class="dashboard-kpi-value">${formatNumber(completedOrdersCount)} đơn</div>
        <div style="font-size:0.75rem; color:#5f748d; margin-top:0.4rem">Tổng ${formatNumber(orders.length)} đơn • Tỷ lệ hủy: <strong style="color:#b91c1c">${cancellationRate}%</strong></div>
      </article>

      <article class="dashboard-kpi-card">
        <div class="dashboard-kpi-header">
          <span class="dashboard-kpi-icon"><i class="fa-solid fa-chair"></i></span>
          <span class="dashboard-kpi-trend neutral">Live ${tables.length > 0 ? Math.round((occupiedTables.length / tables.length) * 100) : 0}%</span>
        </div>
        <div class="dashboard-kpi-label">Công suất lấp đầy bàn</div>
        <div class="dashboard-kpi-value">${formatNumber(occupiedTables.length)} / ${formatNumber(tables.length)} bàn</div>
        <div style="margin-top:0.4rem; background:#e2e8f0; height:6px; border-radius:10px; overflow:hidden">
          <div style="background:linear-gradient(90deg, #2563eb, #0284c7); height:100%; width:${tables.length > 0 ? (occupiedTables.length / tables.length) * 100 : 0}%"></div>
        </div>
      </article>

      <article class="dashboard-kpi-card">
        <div class="dashboard-kpi-header">
          <span class="dashboard-kpi-icon"><i class="fa-solid fa-people-group"></i></span>
          <span class="dashboard-kpi-trend ${custGrowth.cls}" title="${escapeHtml(custGrowth.title)}">${escapeHtml(custGrowth.text)}</span>
        </div>
        <div class="dashboard-kpi-label">Khách hàng thành viên</div>
        <div class="dashboard-kpi-value">${formatNumber(customerUsers.length)} khách</div>
        <div style="font-size:0.75rem; color:#5f748d; margin-top:0.4rem">Tỷ lệ khách quay lại: <strong>${returningRate}%</strong> (${returningCustomers}/${uniqueOrderingCustomers})</div>
      </article>
    </section>

    <!-- Peak Hours & Revenue Distribution Grid -->
    <section class="dashboard-grid-two">
      <article class="dashboard-panel chart-panel">
        <div class="dashboard-panel-header">
          <div>
            <h3 class="dashboard-panel-title">Doanh thu thực tế 7 ngày gần nhất</h3>
            <p class="dashboard-panel-copy">Tổng hợp trực tiếp từ đơn hàng COMPLETED đã thanh toán (${cur7dCompleted.length} đơn • ${formatCurrency(cur7dRev)})</p>
          </div>
        </div>
        <div style="display:grid; grid-template-columns:repeat(7, minmax(0, 1fr)); gap:0.55rem; align-items:end; height:190px; padding:1rem 0.5rem 0.25rem; border-bottom:1px solid #e2e8f0">
          ${dailyBuckets.map(b => {
            const pct = b.rev > 0 ? Math.max(8, Math.round((b.rev / maxDailyRev) * 100)) : 3;
            return `
              <div style="display:flex; flex-direction:column; align-items:center; justify-content:flex-end; height:100%; gap:0.3rem" title="${b.label}: ${formatCurrency(b.rev)} (${b.count} đơn)">
                <div style="font-size:0.68rem; color:#475569; font-weight:700; white-space:nowrap">${b.rev > 0 ? `${Math.round(b.rev / 1000)}k` : '0'}</div>
                <div style="width:100%; max-width:38px; height:${pct}%; border-radius:8px 8px 3px 3px; background:${b.rev > 0 ? 'linear-gradient(180deg,#2563eb,#38bdf8)' : '#e2e8f0'}; transition:height .3s ease"></div>
              </div>
            `;
          }).join('')}
        </div>
        <div class="dashboard-chart-days" style="grid-template-columns:repeat(7, 1fr); display:grid; text-align:center; margin-top:0.45rem">
          ${dailyBuckets.map(b => `<span>${b.label}</span>`).join('')}
        </div>
      </article>

      <article class="dashboard-panel donut-panel">
        <div class="dashboard-panel-header compact">
          <div>
            <h3 class="dashboard-panel-title">Tình trạng thực đơn</h3>
            <p class="dashboard-panel-copy">Phân bố sản phẩm & Tồn kho</p>
          </div>
        </div>
        <div class="dashboard-donut-wrap">
          <div class="dashboard-donut-ring">
            <div class="dashboard-donut-center">
              <div class="dashboard-donut-number">${formatNumber(products.length)}</div>
              <div class="dashboard-donut-note">Món thực đơn</div>
            </div>
          </div>
        </div>
        <div class="dashboard-donut-legend">
          <div class="dashboard-donut-item"><span class="dot primary"></span><span>Đang phục vụ</span><strong>${formatNumber(products.filter(p => p.isAvailable !== false && (p.stock === undefined || p.stock > 5)).length)}</strong></div>
          <div class="dashboard-donut-item"><span class="dot amber"></span><span>Sắp hết (≤ 5)</span><strong>${formatNumber(lowStockProducts.length)}</strong></div>
        </div>
      </article>
    </section>

    <!-- Recent Orders & Store QR Code Grid -->
    <section class="dashboard-grid-bottom">
      <article class="dashboard-panel table-panel">
        <div class="dashboard-panel-header">
          <div>
            <h3 class="dashboard-panel-title">Đơn hàng gần đây</h3>
            <p class="dashboard-panel-copy">Cập nhật realtime từ POS & Mobile QR</p>
          </div>
          <button class="dashboard-link-btn" data-action="switch-view" data-view="orders">Xem tất cả</button>
        </div>
        <div class="dashboard-table-wrap">
          <table class="dashboard-orders-table">
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Khách hàng</th>
                <th>Vị trí / Bàn</th>
                <th>Thời gian</th>
                <th>Trạng thái</th>
                <th class="right">Tổng tiền</th>
              </tr>
            </thead>
            <tbody>
              ${recentOrders.map(order => {
                const tInfo = getOrderTableInfo(order, tables);
                return `
                <tr>
                  <td><strong style="font-family:monospace">#${escapeHtml(order.id)}</strong></td>
                  <td>${escapeHtml(order.User?.fullName || (order.user_id ? `Khách #${order.user_id}` : 'Khách vãng lai'))}</td>
                  <td><span class="badge-inline" style="background:#e0f2fe; color:#004ac6; font-weight:800"><i class="fa-solid ${tInfo.isTakeaway ? 'fa-bag-shopping' : 'fa-chair'}"></i> ${tInfo.label}</span></td>
                  <td>${escapeHtml(formatDateTime(order.createdAt || order.created_at))}</td>
                  <td>${statusChip(orderStatusClass(order.status), order.status)}</td>
                  <td class="right"><strong style="color:#15803d">${formatCurrency(order.finalPrice ?? order.totalPrice)}</strong></td>
                </tr>
              `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </article>

      <article class="dashboard-panel qr-panel">
        <div class="dashboard-panel-header compact">
          <div>
            <h3 class="dashboard-panel-title">Mã QR Gọi Món Tại Bàn</h3>
          </div>
        </div>
        <div class="dashboard-qr-box">
          <div class="dashboard-qr-code"><i class="fa-solid fa-qrcode"></i></div>
        </div>
        <div class="dashboard-qr-copy">AppDatMon QR Ordering</div>
        <div class="dashboard-qr-helper">Quét để gọi món và thanh toán ngay tại bàn</div>
        <div class="dashboard-qr-actions">
          <button type="button" class="btn btn-primary" data-action="switch-view" data-view="tables">Xem QR từng bàn</button>
          <button type="button" class="btn btn-secondary" data-action="copy-table-url" data-url="${escapeHtml(window.location.origin + '/customer/order.html')}">Sao chép link</button>
        </div>
        <div class="dashboard-qr-status">
          <span>Trạng thái QR Menu</span>
          <span class="dashboard-qr-status-pill">🟢 Online Live</span>
        </div>
      </article>
    </section>

    <!-- BẢNG QUẢN LÝ KHO & XEM SỐ LƯỢNG TỒN KHO TRỰC TIẾP TRÊN DASHBOARD ADMIN -->
    <section class="dashboard-panel" style="margin-top:1.25rem">
      <div class="dashboard-panel-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.8rem">
        <div>
          <h3 class="dashboard-panel-title"><i class="fa-solid fa-boxes-stacked" style="color:#7c3aed; margin-right:0.4rem"></i>Quản lý Kho & Xem Số Lượng Tồn Kho (Món Ăn & Nguyên Liệu)</h3>
          <p class="dashboard-panel-copy">Theo dõi trực tiếp số lượng suất tồn kho của từng món ăn trên thực đơn và nguyên vật liệu trong kho. Bấm "+20 suất" để nạp nhanh tồn kho.</p>
        </div>
        <div style="display:flex; gap:0.5rem">
          <button class="btn btn-primary btn-small" data-action="switch-view" data-view="inventory"><i class="fa-solid fa-barcode"></i> Mở Kho Barcode, FEFO & Recipe</button>
          <button class="btn btn-secondary btn-small" data-action="switch-view" data-view="products"><i class="fa-solid fa-bowl-food"></i> Quản lý Món ăn</button>
        </div>
      </div>

      <div class="dashboard-table-wrap" style="margin-top:0.6rem">
        <table class="dashboard-orders-table">
          <thead>
            <tr>
              <th>Mã món</th>
              <th>Tên món ăn</th>
              <th>Danh mục</th>
              <th>Giá bán</th>
              <th>Số lượng tồn kho</th>
              <th>Trạng thái</th>
              <th class="right">Nạp / Sửa nhanh tồn kho</th>
            </tr>
          </thead>
          <tbody>
            ${products.slice(0, 12).map(p => {
              const stockNum = Number(p.stock ?? 0);
              const isLow = stockNum <= 5;
              return `
                <tr>
                  <td><strong style="font-family:monospace">#${p.id}</strong></td>
                  <td><strong>${escapeHtml(p.name)}</strong> ${p.isSecretMenu ? '<span class="badge-inline" style="background:#fef3c7; color:#b45309; font-size:0.7rem">👑 VIP</span>' : ''}</td>
                  <td>${escapeHtml(categoryLabel(p.category_id))}</td>
                  <td><strong style="color:#004ac6">${formatCurrency(p.price)}</strong></td>
                  <td>
                    <span class="badge-inline" style="background:${stockNum <= 0 ? '#fee2e2' : isLow ? '#ffedd5' : '#dcfce7'}; color:${stockNum <= 0 ? '#dc2626' : isLow ? '#c2410c' : '#15803d'}; font-weight:800; font-size:0.86rem">
                      <i class="fa-solid fa-box"></i> ${formatNumber(stockNum)} suất
                    </span>
                  </td>
                  <td>${statusChip(p.isAvailable !== false && stockNum > 0 ? 'AVAILABLE' : 'BLOCKED', p.isAvailable !== false && stockNum > 0 ? 'Đang bán' : 'Hết / Tạm ngưng')}</td>
                  <td class="right">
                    <div style="display:inline-flex; gap:0.35rem; align-items:center">
                      <button class="btn btn-secondary btn-small" data-action="quick-add-stock" data-id="${p.id}" data-delta="20" title="Cộng nhanh thêm 20 suất vào tồn kho" style="color:#15803d; font-weight:800">+20 suất</button>
                      <button class="btn btn-ghost btn-small" data-action="edit-record" data-view="products" data-id="${p.id}" title="Chỉnh sửa số lượng tồn kho"><i class="fa-solid fa-pen"></i></button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderStats() {
  const stats = state.data.stats || {};
  const pnl = state.data.pnl || {};
  const products = state.data.products || [];
  const topProducts = products.slice(0, 5);
  const forecastList = Array.isArray(pnl.topDishesForecast) ? pnl.topDishesForecast : [];

  return `
    <section class="entity-page-header">
      <div>
        <h3 class="entity-page-title">Báo cáo Doanh thu, Lợi nhuận P&L & Dự báo</h3>
        <p class="entity-page-copy">Phân tích doanh thu, giá vốn nguyên liệu (COGS), chi phí hao hụt (Waste), lợi nhuận gộp P&L và dự báo món ăn bán chạy nhắc kho chuẩn bị.</p>
      </div>
      <div class="entity-page-actions">
        <button class="btn btn-secondary" data-action="stats-reset"><i class="fa-solid fa-rotate-right" style="margin-right:0.4rem"></i>Đặt lại bộ lọc</button>
      </div>
    </section>

    <section class="stats-shell" style="display:grid; gap:1.25rem">
      <!-- BÁO CÁO LỢI NHUẬN P&L (PROFIT & LOSS) -->
      <article class="dashboard-panel">
        <div class="dashboard-panel-header">
          <div>
            <h3 class="dashboard-panel-title"><i class="fa-solid fa-chart-pie" style="color:#2563eb; margin-right:0.4rem"></i>Báo cáo Lợi nhuận (Lời/Lỗ - P&L) Toàn Hệ Thống</h3>
            <p class="dashboard-panel-copy">Tính toán trực tiếp từ Doanh thu thực thu trừ Giá vốn nguyên liệu (COGS) và Chi phí hao hụt bếp (Waste).</p>
          </div>
          <span class="badge-inline" style="background:#dcfce7; color:#15803d; font-weight:800">Tỷ suất lợi nhuận: ${pnl.profitMargin ?? 0}%</span>
        </div>
        <div class="kpi-summary-strip" style="margin-top:0.5rem">
          <div class="kpi-mini-card">
            <div class="kpi-mini-icon blue"><i class="fa-solid fa-sack-dollar"></i></div>
            <div class="kpi-mini-copy">
              <span class="kpi-mini-label">Tổng Doanh Thu Thực Thu</span>
              <span class="kpi-mini-value" style="color:#2563eb">${formatCurrency(pnl.totalRevenue || 0)}</span>
            </div>
          </div>
          <div class="kpi-mini-card">
            <div class="kpi-mini-icon amber"><i class="fa-solid fa-boxes-packing"></i></div>
            <div class="kpi-mini-copy">
              <span class="kpi-mini-label">Giá Vốn Nguyên Liệu (COGS)</span>
              <span class="kpi-mini-value" style="color:#d97706">${formatCurrency(pnl.totalCOGS || 0)}</span>
            </div>
          </div>
          <div class="kpi-mini-card">
            <div class="kpi-mini-icon rose"><i class="fa-solid fa-triangle-exclamation"></i></div>
            <div class="kpi-mini-copy">
              <span class="kpi-mini-label">Chi Phí Hao Hụt Bếp (Waste)</span>
              <span class="kpi-mini-value" style="color:#dc2626">${formatCurrency(pnl.wasteCost || 0)}</span>
            </div>
          </div>
          <div class="kpi-mini-card">
            <div class="kpi-mini-icon green"><i class="fa-solid fa-money-bill-trend-up"></i></div>
            <div class="kpi-mini-copy">
              <span class="kpi-mini-label">Lợi Nhuận Gộp (Gross Profit)</span>
              <span class="kpi-mini-value" style="color:#16a34a">${formatCurrency(pnl.grossProfit || 0)}</span>
            </div>
          </div>
        </div>

        <div style="margin-top:1.25rem; padding:1rem; border-radius:14px; background:linear-gradient(135deg, #f5f3ff 0%, #eff6ff 100%); border:1px solid #ddd6fe;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:1rem; flex-wrap:wrap; margin-bottom:0.85rem;">
            <div>
              <h4 style="margin:0 0 0.25rem; font-size:1rem; color:#4c1d95;">
                <i class="fa-solid fa-wand-magic-sparkles" style="color:#7c3aed; margin-right:0.35rem"></i>
                Trợ lý AI Dự báo món bán chạy ngày mai & Nhắc nhở kho nguyên liệu
              </h4>
              <p style="margin:0; font-size:0.82rem; color:#475569;">
                Phân tích động bằng <strong>Gemini AI</strong> dựa trên lịch sử bán hàng, lịch đặt bàn ngày mai, tồn kho thực tế, hạn sử dụng FEFO và bối cảnh quản lý nhập (thay cho công thức cứng +15%).
              </p>
            </div>
            ${state.aiForecast ? `
              <span class="badge-inline" style="background:${state.aiForecast.provider === 'gemini' ? '#7c3aed' : '#475569'}; color:#fff; font-weight:700;">
                ${state.aiForecast.provider === 'gemini' ? '✨ Gemini AI Live' : '⚙️ Dữ liệu hệ thống'}
              </span>
            ` : ''}
          </div>

          <div style="display:flex; gap:0.6rem; flex-wrap:wrap; margin-bottom:1rem;">
            <input id="aiForecastScenario" type="text" value="${escapeHtml(state.aiForecastScenario || '')}" placeholder="Nhập bối cảnh ngày mai (VD: Cuối tuần, dự báo trời mưa, có đoàn đặt tiệc 20 người, chạy ưu đãi Ramen...)" style="flex:1; min-width:260px; padding:0.6rem 0.85rem; border-radius:10px; border:1px solid #c4b5fd; background:#fff; font-size:0.86rem;" />
            <button type="button" class="btn btn-primary" data-action="run-ai-forecast" ${state.aiForecastLoading ? 'disabled' : ''} style="background:#7c3aed; border-color:#7c3aed; white-space:nowrap;">
              <i class="fa-solid ${state.aiForecastLoading ? 'fa-spinner fa-spin' : 'fa-robot'}" style="margin-right:0.4rem"></i>
              ${state.aiForecastLoading ? 'AI đang phân tích dữ liệu...' : 'Dự báo bằng AI Gemini'}
            </button>
          </div>

          ${state.aiForecast?.forecast ? `
            <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:0.9rem 1rem; margin-bottom:0.9rem;">
              <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.5rem; font-size:0.8rem; color:#64748b; margin-bottom:0.4rem;">
                <span>📅 <strong>Ngày dự báo:</strong> ${escapeHtml(state.aiForecast.forecast.tomorrowLabel || '')}</span>
                <span>🍽️ <strong>Đặt bàn ngày mai:</strong> ${formatNumber(state.aiForecast.forecast.tomorrowReservationsCount || 0)} bàn (${formatNumber(state.aiForecast.forecast.tomorrowBookedGuests || 0)} khách)</span>
              </div>
              <div style="font-size:0.88rem; color:#1e293b; line-height:1.55;">
                <strong>🧠 Nhận định của AI:</strong> ${escapeHtml(state.aiForecast.forecast.summary || '')}
              </div>
            </div>

            ${Array.isArray(state.aiForecast.forecast.inventoryAlerts) && state.aiForecast.forecast.inventoryAlerts.length ? `
              <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:12px; padding:0.8rem 1rem; margin-bottom:0.9rem;">
                <div style="font-weight:700; font-size:0.86rem; color:#92400e; margin-bottom:0.35rem;">
                  <i class="fa-solid fa-warehouse" style="margin-right:0.35rem"></i>Nhắc nhở kho chuẩn bị nguyên liệu cho sáng mai:
                </div>
                <ul style="margin:0; padding-left:1.2rem; display:grid; gap:0.25rem; font-size:0.84rem; color:#78350f;">
                  ${state.aiForecast.forecast.inventoryAlerts.map(a => `<li>${escapeHtml(a)}</li>`).join('')}
                </ul>
              </div>
            ` : ''}

            <div class="table-wrap" style="background:#fff; border-radius:12px;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Món ăn</th>
                    <th>Đã bán gần đây</th>
                    <th>Tồn món hiện tại</th>
                    <th>AI Dự báo ngày mai</th>
                    <th>Xu hướng</th>
                    <th>Khuyến nghị bếp & kho</th>
                  </tr>
                </thead>
                <tbody>
                  ${(state.aiForecast.forecast.dishes || []).length ? state.aiForecast.forecast.dishes.map(d => `
                    <tr>
                      <td><strong>${escapeHtml(d.name)}</strong></td>
                      <td>${formatNumber(d.soldQty || 0)} phần</td>
                      <td>${formatNumber(d.currentStock ?? 0)} phần</td>
                      <td><span class="badge-inline" style="background:#ede9fe; color:#6d28d9; font-weight:800">${formatNumber(d.predictedQty || 0)} phần</span></td>
                      <td><span class="badge-inline" style="background:#dcfce7; color:#15803d; font-weight:700">${escapeHtml(d.trendLabel || 'Động')}</span></td>
                      <td>${escapeHtml(d.prepNote || '')}</td>
                    </tr>
                  `).join('') : `<tr><td colspan="6" style="text-align:center; color:#64748b; padding:1rem">Chưa có đủ dữ liệu đơn hàng để AI dự báo chi tiết.</td></tr>`}
                </tbody>
              </table>
            </div>
          ` : `
            <div class="table-wrap" style="background:#fff; border-radius:12px;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Món ăn bán chạy (Dữ liệu cơ sở)</th>
                    <th>Số lượng đã bán</th>
                    <th>Doanh thu món</th>
                    <th>Gợi ý</th>
                  </tr>
                </thead>
                <tbody>
                  ${forecastList.length ? forecastList.map(d => `
                    <tr>
                      <td><strong>${escapeHtml(d.name)}</strong></td>
                      <td>${formatNumber(d.soldQty)} phần</td>
                      <td><strong style="color:#2563eb">${formatCurrency(d.revenue)}</strong></td>
                      <td style="color:#64748b; font-size:0.82rem;">Bấm <strong>"Dự báo bằng AI Gemini"</strong> bên trên để nhận con số dự báo chính xác theo bối cảnh ngày mai.</td>
                    </tr>
                  `).join('') : `<tr><td colspan="4" style="text-align:center; color:#64748b; padding:1rem">Chưa có dữ liệu đơn hoàn thành để dự báo.</td></tr>`}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </article>

      <article class="dashboard-panel">
        <form class="stats-filters" data-form="stats-filter" style="display:flex; align-items:center; gap:1rem; flex-wrap:wrap">
          <div class="field" style="min-width: 160px; margin:0">
            <label for="statsType">Kiểu thống kê</label>
            <select id="statsType" name="type">
              <option value="day" ${state.statsQuery.type === 'day' ? 'selected' : ''}>Theo ngày</option>
              <option value="month" ${state.statsQuery.type === 'month' ? 'selected' : ''}>Theo tháng</option>
              <option value="year" ${state.statsQuery.type === 'year' ? 'selected' : ''}>Theo năm</option>
            </select>
          </div>
          <div class="field" style="min-width: 220px; margin:0">
            <label for="statsDate">Ngày tham chiếu</label>
            <input id="statsDate" name="date" type="date" value="${escapeHtml(state.statsQuery.date)}" />
          </div>
          <div class="view-actions" style="align-self:end">
            <button type="submit" class="btn btn-primary"><i class="fa-solid fa-filter" style="margin-right:0.4rem"></i>Áp dụng bộ lọc</button>
          </div>
        </form>
      </article>

      <div class="kpi-summary-strip">
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon blue"><i class="fa-solid fa-chart-line"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Loại báo cáo</span>
            <span class="kpi-mini-value" style="text-transform:capitalize">${escapeHtml(stats.type || state.statsQuery.type)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon green"><i class="fa-solid fa-money-bill-trend-up"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng doanh thu kỳ lọc</span>
            <span class="kpi-mini-value">${formatCurrency(stats.totalRevenue || 0)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon amber"><i class="fa-solid fa-box-archive"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng đơn hoàn thành</span>
            <span class="kpi-mini-value">${formatNumber(stats.totalOrders || 0)} đơn</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon purple"><i class="fa-solid fa-calculator"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">TB / Đơn hàng</span>
            <span class="kpi-mini-value">${formatCurrency(stats.totalOrders ? (stats.totalRevenue / stats.totalOrders) : 0)}</span>
          </div>
        </div>
      </div>

      <div class="dashboard-grid-two">
        <article class="dashboard-panel">
          <div class="dashboard-panel-header">
            <div>
              <h3 class="dashboard-panel-title">Chi tiết báo cáo doanh thu</h3>
              <p class="dashboard-panel-copy">Thời gian: ${escapeHtml(formatDateTime(stats.startDate || ''))} — ${escapeHtml(formatDateTime(stats.endDate || ''))}</p>
            </div>
          </div>
          <div class="info-list">
            <div class="info-row">
              <strong>Số đơn hàng hợp lệ</strong>
              <span class="badge-inline" style="background:#e7eeff; color:#004ac6">${formatNumber(stats.totalOrders || 0)} đơn</span>
            </div>
            <div class="info-row">
              <strong>Tổng doanh thu ghi nhận</strong>
              <strong style="color:#2faa66; font-size:1.1rem">${formatCurrency(stats.totalRevenue || 0)}</strong>
            </div>
            <div class="info-row">
              <strong>Mốc thời gian bắt đầu</strong>
              <span>${escapeHtml(formatDateTime(stats.startDate || ''))}</span>
            </div>
            <div class="info-row">
              <strong>Mốc thời gian kết thúc</strong>
              <span>${escapeHtml(formatDateTime(stats.endDate || ''))}</span>
            </div>
          </div>
        </article>

        <article class="dashboard-panel">
          <div class="dashboard-panel-header">
            <div>
              <h3 class="dashboard-panel-title">Món ăn nổi bật</h3>
              <p class="dashboard-panel-copy">Top thực đơn bán chạy trong hệ thống</p>
            </div>
          </div>
          <div class="top-products-list">
            ${topProducts.map((p, idx) => `
              <div class="top-product-item">
                <span class="top-product-rank">#${idx + 1}</span>
                <span class="top-product-name">${escapeHtml(p.name)}</span>
                <span class="top-product-val">${formatCurrency(p.price)}</span>
              </div>
            `).join('')}
          </div>
        </article>
      </div>
    </section>
  `;
}

function renderInventoryView() {
  const inventory = Array.isArray(state.data.inventory) ? state.data.inventory : [];
  const recipes = Array.isArray(state.data.recipes) ? state.data.recipes : [];
  const products = Array.isArray(state.data.products) ? state.data.products : [];
  const today = new Date().toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  const totalDishStock = products.reduce((sum, p) => sum + Number(p.stock ?? 0), 0);
  const lowDishCount = products.filter(p => Number(p.stock ?? 0) <= 5 || p.isAvailable === false).length;
  const totalBatchesCount = inventory.reduce((sum, ing) => sum + ((ing.batches || []).length), 0);

  return `
    <section class="entity-page-header">
      <div>
        <h3 class="entity-page-title">Quản lý Kho: Số Lượng Tồn Kho Món Ăn, Kho Barcode (FEFO) & Định Lượng Recipe</h3>
        <p class="entity-page-copy">Xem và cập nhật trực tiếp số lượng tồn kho từng món ăn, quét Barcode nhập lô nguyên vật liệu (MFG/EXP - FEFO) và thiết lập công thức tự động trừ kho.</p>
      </div>
    </section>

    <!-- 4 KPI TỒN KHO TỔNG QUAN -->
    <div class="kpi-summary-strip" style="margin-bottom:1.25rem">
      <div class="kpi-mini-card">
        <div class="kpi-mini-icon blue"><i class="fa-solid fa-bowl-food"></i></div>
        <div class="kpi-mini-copy">
          <span class="kpi-mini-label">Tổng món thực đơn</span>
          <span class="kpi-mini-value">${formatNumber(products.length)} món</span>
        </div>
      </div>
      <div class="kpi-mini-card">
        <div class="kpi-mini-icon green"><i class="fa-solid fa-boxes-stacked"></i></div>
        <div class="kpi-mini-copy">
          <span class="kpi-mini-label">Tổng số lượng tồn kho món</span>
          <span class="kpi-mini-value">${formatNumber(totalDishStock)} suất</span>
        </div>
      </div>
      <div class="kpi-mini-card">
        <div class="kpi-mini-icon rose"><i class="fa-solid fa-triangle-exclamation"></i></div>
        <div class="kpi-mini-copy">
          <span class="kpi-mini-label">Món sắp hết / Hết kho (≤ 5)</span>
          <span class="kpi-mini-value">${formatNumber(lowDishCount)} món</span>
        </div>
      </div>
      <div class="kpi-mini-card">
        <div class="kpi-mini-icon purple"><i class="fa-solid fa-barcode"></i></div>
        <div class="kpi-mini-copy">
          <span class="kpi-mini-label">Nguyên liệu Barcode & Lô FEFO</span>
          <span class="kpi-mini-value">${formatNumber(inventory.length)} NL (${formatNumber(totalBatchesCount)} lô)</span>
        </div>
      </div>
    </div>

    <!-- BẢNG 1: TỔNG HỢP SUẤT PHỤC VỤ TỐI ĐA & GIÁ VỐN (COGS) TỰ ĐỘNG TỪ KHO NGUYÊN LIỆU + RECIPE -->
    <article class="dashboard-panel" style="margin-bottom:1.25rem">
      <div class="dashboard-panel-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.8rem">
        <div>
          <h3 class="dashboard-panel-title"><i class="fa-solid fa-boxes-stacked" style="color:#2563eb; margin-right:0.4rem"></i>Khả năng Phục vụ & Giá vốn (COGS) Tự Động Từ Kho Nguyên Liệu (${products.length} món)</h3>
          <p class="dashboard-panel-copy">Số suất tối đa và Giá vốn (COGS) mỗi món được hệ thống tự động tính từ <strong>Tồn kho Nguyên liệu (FEFO)</strong> và <strong>Công thức định lượng (Recipe)</strong> bên dưới (không nhập tay tồn món).</p>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Tên món ăn</th>
              <th>Danh mục</th>
              <th>Giá bán</th>
              <th>Giá vốn (COGS)</th>
              <th>Công thức liên kết</th>
              <th>Số suất tối đa (từ kho NL)</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            ${products.map(p => {
              const prodRecipes = recipes.filter(r => Number(r.product_id) === Number(p.id));
              let autoCogs = 0;
              let maxServings = prodRecipes.length > 0 ? Infinity : Number(p.stock ?? 0);
              prodRecipes.forEach(r => {
                const ing = inventory.find(i => Number(i.id) === Number(r.ingredient_id));
                const reqAmt = Number(r.amountRequired || 0);
                if (ing && reqAmt > 0) {
                  autoCogs += reqAmt * Number(ing.costPerUnit || 0);
                  maxServings = Math.min(maxServings, Math.floor(Number(ing.totalQuantity || 0) / reqAmt));
                }
              });
              const displayCogs = autoCogs > 0 ? Math.round(autoCogs) : Number(p.costPrice || Math.round(Number(p.price || 0) * 0.38));
              const stockNum = Number.isFinite(maxServings) ? Math.max(0, maxServings) : Number(p.stock ?? 0);
              const isLow = stockNum <= 5;
              return `
                <tr>
                  <td><strong>#${p.id}</strong></td>
                  <td>
                    <strong>${escapeHtml(p.name)}</strong>
                    ${p.isSecretMenu ? `<span class="badge-inline" style="background:#fef3c7; color:#b45309; font-size:0.72rem; margin-left:0.3rem">👑 Menu ẩn VIP</span>` : ''}
                  </td>
                  <td>${escapeHtml(categoryLabel(p.category_id))}</td>
                  <td><strong style="color:#004ac6">${formatCurrency(p.price)}</strong></td>
                  <td><strong style="color:#d97706">${formatCurrency(displayCogs)}</strong></td>
                  <td style="font-size:0.8rem; color:#475569">
                    ${prodRecipes.length
                      ? prodRecipes.map(r => `${escapeHtml(r.ingredient?.name || ('NL #' + r.ingredient_id))} (${formatNumber(r.amountRequired)} ${escapeHtml(r.ingredient?.unit || 'g')})`).join(', ')
                      : '<span class="muted">Chưa gán Recipe (dùng mặc định)</span>'}
                  </td>
                  <td>
                    <span class="badge-inline" style="background:${stockNum <= 0 ? '#fee2e2' : isLow ? '#ffedd5' : '#dcfce7'}; color:${stockNum <= 0 ? '#dc2626' : isLow ? '#c2410c' : '#15803d'}; font-weight:800; font-size:0.88rem">
                      <i class="fa-solid fa-calculator"></i> ${formatNumber(stockNum)} suất
                    </span>
                  </td>
                  <td>${statusChip(p.isAvailable !== false && stockNum > 0 ? 'AVAILABLE' : 'BLOCKED', p.isAvailable !== false && stockNum > 0 ? 'Đang phục vụ' : 'Tạm hết món')}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </article>

    <!-- THANH ĐIỀU HƯỚNG SLIDER & KHU VỰC TRƯỢT NGANG XEM KHO BARCODE & ĐỊNH LƯỢNG CÔNG THỨC MÓN ĂN -->
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; margin-bottom:0.85rem; background:#ffffff; padding:0.75rem 1.1rem; border-radius:16px; border:1px solid #e2e8f0; box-shadow:0 4px 12px rgba(15,23,42,0.04)">
      <div style="font-size:0.88rem; color:#0f172a; font-weight:700">
        <i class="fa-solid fa-arrows-left-right" style="color:#2563eb; margin-right:0.35rem"></i>
        Trượt ngang (Slide) hoặc bấm nút bên phải để chuyển nhanh giữa <strong>Kho Barcode (FEFO)</strong> và <strong>Định lượng Công thức Món ăn (Recipe)</strong>:
      </div>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap">
        <button type="button" class="btn btn-secondary btn-small" data-action="slide-inventory-panel" data-target="barcode" style="font-weight:800">
          <i class="fa-solid fa-barcode" style="color:#7c3aed"></i> ⬅️ Slide 1: Kho Barcode (FEFO)
        </button>
        <button type="button" class="btn btn-primary btn-small" data-action="slide-inventory-panel" data-target="recipe" style="font-weight:800; background:linear-gradient(135deg,#d97706,#ea580c)">
          <i class="fa-solid fa-flask"></i> Slide 2: Định lượng Công thức (Recipe) ➡️
        </button>
      </div>
    </div>

    <div id="inventoryHorizontalSlider" style="display:flex; gap:1.25rem; overflow-x:auto; scroll-behavior:smooth; scroll-snap-type:x mandatory; padding-bottom:0.85rem; align-items:stretch">
      <!-- Slide 1: Quét Barcode Nhập Kho & Lô hàng FEFO -->
      <article class="dashboard-panel" id="slide-panel-barcode" style="flex:0 0 min(100%, 640px); min-width:520px; scroll-snap-align:start">
        <div class="dashboard-panel-header">
          <div>
            <h3 class="dashboard-panel-title"><i class="fa-solid fa-barcode" style="color:#7c3aed; margin-right:0.4rem"></i>Quét Barcode Nhập Kho Theo Lô (MFG / EXP)</h3>
            <p class="dashboard-panel-copy">Tự động khởi tạo nguyên liệu nếu mã Barcode chưa tồn tại và tạo lô hàng mới.</p>
          </div>
        </div>

        <form data-form="erp-barcode-import" style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:1.25rem; background:#f8fafc; padding:1rem; border-radius:14px; border:1px solid #e2e8f0">
          <div class="field" style="margin:0">
            <label>Mã Barcode / QR</label>
            <input type="text" name="barcode" placeholder="VD: 8930001" required />
          </div>
          <div class="field" style="margin:0">
            <label>Tên nguyên liệu</label>
            <input type="text" name="name" placeholder="VD: Cá hồi Nauy tươi" required />
          </div>
          <div class="field" style="margin:0">
            <label>Số lượng nhập</label>
            <input type="number" name="quantity" min="1" step="0.01" placeholder="VD: 5000" required />
          </div>
          <div class="field" style="margin:0">
            <label>Đơn vị & Giá vốn / đơn vị (₫)</label>
            <div style="display:grid; grid-template-columns:90px 1fr; gap:0.4rem">
              <input type="text" name="unit" value="gram" placeholder="gram" required />
              <input type="number" name="unitCost" min="0" step="0.01" placeholder="Giá vốn (₫)" required />
            </div>
          </div>
          <div class="field" style="margin:0">
            <label>Ngày sản xuất (MFG)</label>
            <input type="date" name="mfgDate" value="${today}" required />
          </div>
          <div class="field" style="margin:0">
            <label>Hạn sử dụng (EXP - FEFO)</label>
            <input type="date" name="expDate" value="${nextWeek}" required />
          </div>
          <div style="grid-column:1/-1">
            <button type="submit" class="btn btn-primary" style="width:100%"><i class="fa-solid fa-plus"></i> Nhập Kho Lô Hàng Mới</button>
          </div>
        </form>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Barcode / Nguyên liệu</th>
                <th>Tổng tồn & Giá vốn</th>
                <th>Các lô FEFO (Hạn sử dụng)</th>
                <th style="text-align:right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              ${inventory.length ? inventory.map(i => {
                const isLowIng = Number(i.totalQuantity || 0) <= Number(i.minThreshold || 0);
                const batches = Array.isArray(i.batches) ? i.batches : [];
                return `
                <tr>
                  <td>
                    <strong>${escapeHtml(i.name)}</strong>
                    <div style="font-size:0.76rem; color:#64748b"><code>${escapeHtml(i.barcode)}</code> • #${i.id} • Ngưỡng báo: ${formatNumber(i.minThreshold || 0)} ${escapeHtml(i.unit)}</div>
                  </td>
                  <td>
                    <strong style="color:${isLowIng ? '#dc2626' : '#004ac6'}">${formatNumber(i.totalQuantity)} ${escapeHtml(i.unit)}</strong>
                    <div style="font-size:0.76rem; color:#d97706; font-weight:700">${formatCurrency(i.costPerUnit || 0)} / ${escapeHtml(i.unit)}</div>
                  </td>
                  <td>
                    ${batches.length ? batches.map(b => `
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:0.4rem; padding:0.25rem 0.45rem; margin-bottom:0.25rem; border-radius:8px; background:${i.fefoSuggestion?.id === b.id ? '#fef2f2' : '#f8fafc'}; border:1px solid ${i.fefoSuggestion?.id === b.id ? '#fecaca' : '#e2e8f0'}; font-size:0.76rem">
                        <span><strong>${escapeHtml(b.batchCode)}</strong> • EXP: ${escapeHtml(b.expDate)} • Còn <strong>${formatNumber(b.quantityRemaining)}</strong> ${escapeHtml(i.unit)}</span>
                        <span style="display:inline-flex; gap:0.25rem; flex-shrink:0">
                          <button type="button" class="btn btn-ghost btn-small" data-action="open-edit-batch" data-id="${b.id}" data-ing-id="${i.id}" style="padding:0.15rem 0.35rem; font-size:0.72rem" title="Sửa lô FEFO"><i class="fa-solid fa-pen"></i></button>
                          <button type="button" class="btn btn-danger btn-small" data-action="delete-batch" data-id="${b.id}" data-label="${escapeHtml(b.batchCode)}" style="padding:0.15rem 0.35rem; font-size:0.72rem" title="Xóa lô FEFO"><i class="fa-solid fa-trash"></i></button>
                        </span>
                      </div>
                    `).join('') : `<span class="muted">Hết lô tồn</span>`}
                  </td>
                  <td style="text-align:right; white-space:nowrap">
                    <button type="button" class="btn btn-secondary btn-small" data-action="open-edit-ingredient" data-id="${i.id}" style="font-weight:700; margin-right:0.25rem" title="Chỉnh sửa nguyên liệu"><i class="fa-solid fa-pen"></i> Sửa</button>
                    <button type="button" class="btn btn-danger btn-small" data-action="delete-ingredient" data-id="${i.id}" data-label="${escapeHtml(i.name)}" style="font-weight:700" title="Xóa nguyên liệu"><i class="fa-solid fa-trash"></i></button>
                  </td>
                </tr>
              `;
              }).join('') : `<tr><td colspan="4" style="text-align:center; padding:1.2rem; color:#64748b">Chưa có nguyên liệu trong kho. Hãy nhập lô đầu tiên bên trên!</td></tr>`}
            </tbody>
          </table>
        </div>
      </article>

      <!-- Slide 2: Định lượng Công thức (Recipe) -->
      <article class="dashboard-panel" id="slide-panel-recipe" style="flex:0 0 min(100%, 640px); min-width:520px; scroll-snap-align:start">
        <div class="dashboard-panel-header">
          <div>
            <h3 class="dashboard-panel-title"><i class="fa-solid fa-flask" style="color:#d97706; margin-right:0.4rem"></i>Định lượng Công thức Món ăn (Recipe)</h3>
            <p class="dashboard-panel-copy">Khi đơn hàng hoàn tất hoặc hủy hao hụt bếp (Waste), hệ thống tự động trừ kho theo định lượng này ưu tiên lô FEFO.</p>
          </div>
        </div>

        <form data-form="erp-recipe-save" style="display:grid; gap:0.75rem; margin-bottom:1.25rem; background:#f8fafc; padding:1rem; border-radius:14px; border:1px solid #e2e8f0">
          <div class="field" style="margin:0">
            <label>Chọn Món ăn</label>
            <select name="product_id" required>
              ${products.map(p => `<option value="${p.id}">#${p.id} • ${escapeHtml(p.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="margin:0">
            <label>Chọn Nguyên liệu trong kho</label>
            <select name="ingredient_id" required>
              ${inventory.length
                ? inventory.map(ing => `<option value="${ing.id}">#${ing.id} • ${escapeHtml(ing.name)} (${escapeHtml(ing.unit)})</option>`).join('')
                : `<option value="">-- Vui lòng nhập nguyên liệu ở cột bên trái trước --</option>`}
            </select>
          </div>
          <div class="field" style="margin:0">
            <label>Định lượng cần cho 1 phần ăn</label>
            <input type="number" name="amountRequired" min="0.1" step="0.1" placeholder="VD: 150 (gram/ml)" required />
          </div>
          <button type="submit" class="btn btn-primary"><i class="fa-solid fa-floppy-disk"></i> Lưu Công Thức Định Lượng</button>
        </form>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Món ăn</th>
                <th>Nguyên liệu</th>
                <th>Định lượng / 1 suất</th>
                <th style="text-align:right">Xóa</th>
              </tr>
            </thead>
            <tbody>
              ${recipes.length ? recipes.map(r => `
                <tr>
                  <td><strong>${escapeHtml(r.product?.name || `Món #${r.product_id}`)}</strong></td>
                  <td>${escapeHtml(r.ingredient?.name || `Nguyên liệu #${r.ingredient_id}`)}</td>
                  <td><span class="badge-inline" style="background:#e0f2fe; color:#0284c7; font-weight:800">${formatNumber(r.amountRequired)} ${escapeHtml(r.ingredient?.unit || 'gram')}</span></td>
                  <td style="text-align:right">
                    <button type="button" class="btn btn-danger btn-small" data-action="delete-recipe" data-id="${r.id}" data-label="${escapeHtml((r.product?.name || 'Món') + ' - ' + (r.ingredient?.name || 'NL'))}" title="Xóa dòng công thức này"><i class="fa-solid fa-trash"></i></button>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="4" style="text-align:center; padding:1.2rem; color:#64748b">Chưa thiết lập định lượng công thức nào.</td></tr>`}
            </tbody>
          </table>
        </div>
      </article>
    </div>

    <!-- L07: Lịch sử Giao dịch Nhập / Xuất Kho FEFO (inventory_transactions) -->
    <article class="dashboard-panel" style="margin-top:1.25rem">
      <div class="dashboard-panel-header">
        <div>
          <h3 class="dashboard-panel-title"><i class="fa-solid fa-clock-rotate-left" style="color:#0284c7; margin-right:0.4rem"></i>Lịch sử Giao dịch Nhập / Xuất Kho FEFO (${asList(state.data.inventoryTransactions).length} bản ghi gần nhất)</h3>
          <p class="dashboard-panel-copy">Ghi nhận tự động mọi lượt nhập lô Barcode, xuất kho FEFO theo đơn hàng và điều chỉnh kiểm kho vào CSDL.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Loại</th>
              <th>Nguyên liệu</th>
              <th>Lô FEFO</th>
              <th>Số lượng</th>
              <th>Ghi chú</th>
              <th>Thời gian</th>
            </tr>
          </thead>
          <tbody>
            ${asList(state.data.inventoryTransactions).length ? asList(state.data.inventoryTransactions).slice(0, 30).map(tx => {
              const isIn = String(tx.type).toUpperCase() === 'IN';
              return `
                <tr>
                  <td><strong>#${tx.id}</strong></td>
                  <td><span class="badge-inline" style="background:${isIn ? '#dcfce7' : '#fee2e2'}; color:${isIn ? '#15803d' : '#b91c1c'}; font-weight:800">${isIn ? '⬇ NHẬP KHO' : '⬆ XUẤT KHO'}</span></td>
                  <td><strong>${escapeHtml(tx.ingredient?.name || `NL #${tx.ingredient_id}`)}</strong></td>
                  <td><code>${escapeHtml(tx.batch?.batchCode || (tx.batch_id ? `#${tx.batch_id}` : '-'))}</code></td>
                  <td><strong style="color:${isIn ? '#15803d' : '#b91c1c'}">${isIn ? '+' : '-'}${formatNumber(tx.quantity)} ${escapeHtml(tx.unit || tx.ingredient?.unit || '')}</strong></td>
                  <td style="font-size:0.82rem; color:#475569">${escapeHtml(tx.note || '')}</td>
                  <td style="font-size:0.8rem; color:#64748b">${formatDateTime(tx.created_at || tx.createdAt || tx.transactionDate)}</td>
                </tr>
              `;
            }).join('') : `<tr><td colspan="7" style="text-align:center; padding:1.1rem; color:#64748b">Chưa có giao dịch nhập/xuất kho nào được ghi nhận.</td></tr>`}
          </tbody>
        </table>
      </div>
    </article>
  `;
}

function renderVouchersView() {
  const vouchers = Array.isArray(state.data.vouchers) ? state.data.vouchers : [];

  return `
    <section class="entity-page-header">
      <div>
        <h3 class="entity-page-title">Quản lý Mã Giảm Giá (Voucher Khuyến Mãi)</h3>
        <p class="entity-page-copy">Tạo và quản lý mã Voucher áp dụng trực tiếp khi khách gọi món QR tại bàn, đặt Web Delivery hoặc tại quầy POS.</p>
      </div>
    </section>

    <div class="dashboard-grid-two" style="align-items:start">
      <article class="dashboard-panel">
        <div class="dashboard-panel-header">
          <div>
            <h3 class="dashboard-panel-title"><i class="fa-solid fa-ticket" style="color:#16a34a; margin-right:0.4rem"></i>Tạo Mã Voucher Mới</h3>
          </div>
        </div>
        <form data-form="erp-voucher-create" style="display:grid; gap:0.85rem">
          <div class="field" style="margin:0">
            <label>Mã Voucher (In hoa)</label>
            <input type="text" name="code" placeholder="VD: SUSHI50K, VIP10" required />
          </div>
          <div class="field" style="margin:0">
            <label>Loại giảm giá</label>
            <select name="discountType">
              <option value="FIXED">Giảm số tiền cố định (VNĐ)</option>
              <option value="PERCENT">Giảm theo phần trăm (%)</option>
            </select>
          </div>
          <div class="field" style="margin:0">
            <label>Giá trị giảm (VNĐ hoặc %)</label>
            <input type="number" name="discountValue" min="1" required placeholder="VD: 50000 hoặc 10" />
          </div>
          <div class="field" style="margin:0">
            <label>Giá trị đơn hàng tối thiểu (₫)</label>
            <input type="number" name="minOrderValue" min="0" value="100000" required />
          </div>
          <div class="field" style="margin:0">
            <label>Hạng thành viên tối thiểu được mở khóa</label>
            <select name="minTier">
              <option value="ALL">Tất cả khách hàng (ALL)</option>
              <option value="MEMBER">Thành viên (MEMBER trở lên)</option>
              <option value="SILVER">Hạng Bạc (SILVER trở lên)</option>
              <option value="GOLD">Hạng Vàng (GOLD trở lên)</option>
              <option value="VIP">Độc quyền Hạng VIP (VIP)</option>
            </select>
          </div>
          <div class="field" style="margin:0">
            <label>Giới hạn tổng số lượt (mỗi tài khoản/SĐT tối đa 1 lần)</label>
            <input type="number" name="usageLimit" min="1" value="100" required />
          </div>
          <div class="field" style="margin:0">
            <label>Chế độ hiển thị Voucher</label>
            <select name="isSecret">
              <option value="false">🌐 Công khai (Hiện trong mục Voucher có sẵn)</option>
              <option value="true">🔒 Mã bí mật (Ẩn khỏi DS có sẵn — chỉ ai biết mã mới nhập dùng được)</option>
            </select>
          </div>
          <button type="submit" class="btn btn-primary"><i class="fa-solid fa-plus"></i> Tạo Mã Giảm Giá</button>
        </form>
      </article>

      <article class="dashboard-panel">
        <div class="dashboard-panel-header">
          <div>
            <h3 class="dashboard-panel-title">Danh sách Voucher đang hoạt động (${vouchers.length})</h3>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Mã Voucher</th>
                <th>Mức giảm</th>
                <th>Hạng tối thiểu</th>
                <th>Hiển thị</th>
                <th>Đơn tối thiểu</th>
                <th>Đã dùng</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              ${vouchers.length ? vouchers.map(v => `
                <tr>
                  <td><strong style="font-family:monospace; color:#004ac6; font-size:0.95rem">${escapeHtml(v.code)}</strong></td>
                  <td><strong style="color:#15803d">${v.discountType === 'PERCENT' ? `${v.discountValue}%` : formatCurrency(v.discountValue)}</strong></td>
                  <td><span class="badge-inline" style="background:#fef3c7; color:#b45309; font-weight:800">${escapeHtml(v.minTier || v.requiredTier || 'ALL')}</span></td>
                  <td>${v.isSecret
                    ? `<span class="badge-inline" style="background:#ede9fe; color:#6d28d9; font-weight:800"><i class="fa-solid fa-user-secret"></i> Bí mật (Ẩn)</span>`
                    : `<span class="badge-inline" style="background:#e0f2fe; color:#0369a1; font-weight:700"><i class="fa-solid fa-globe"></i> Công khai</span>`}</td>
                  <td>${formatCurrency(v.minOrderValue || 0)}</td>
                  <td>${formatNumber(v.usedCount || 0)} / ${formatNumber(v.usageLimit || 100)}</td>
                  <td>${statusChip(v.isActive !== false ? 'SUCCESS' : 'BLOCKED', v.isActive !== false ? 'Đang bật' : 'Ngưng')}</td>
                </tr>
              `).join('') : `<tr><td colspan="7" style="text-align:center; padding:1.2rem; color:#64748b">Chưa có mã giảm giá nào.</td></tr>`}
            </tbody>
          </table>
        </div>
      </article>
    </div>

    <!-- L07: Lịch sử Giao dịch Nhập / Xuất Kho FEFO (inventory_transactions) -->
    <article class="dashboard-panel" style="margin-top:1.25rem">
      <div class="dashboard-panel-header">
        <div>
          <h3 class="dashboard-panel-title"><i class="fa-solid fa-clock-rotate-left" style="color:#0284c7; margin-right:0.4rem"></i>Lịch sử Giao dịch Nhập / Xuất Kho FEFO (${asList(state.data.inventoryTransactions).length} bản ghi gần nhất)</h3>
          <p class="dashboard-panel-copy">Ghi nhận tự động mọi lượt nhập lô Barcode, xuất kho FEFO theo đơn hàng và điều chỉnh kiểm kho vào CSDL.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Loại</th>
              <th>Nguyên liệu</th>
              <th>Lô FEFO</th>
              <th>Số lượng</th>
              <th>Ghi chú</th>
              <th>Thời gian</th>
            </tr>
          </thead>
          <tbody>
            ${asList(state.data.inventoryTransactions).length ? asList(state.data.inventoryTransactions).slice(0, 30).map(tx => {
              const isIn = String(tx.type).toUpperCase() === 'IN';
              return `
                <tr>
                  <td><strong>#${tx.id}</strong></td>
                  <td><span class="badge-inline" style="background:${isIn ? '#dcfce7' : '#fee2e2'}; color:${isIn ? '#15803d' : '#b91c1c'}; font-weight:800">${isIn ? '⬇ NHẬP KHO' : '⬆ XUẤT KHO'}</span></td>
                  <td><strong>${escapeHtml(tx.ingredient?.name || `NL #${tx.ingredient_id}`)}</strong></td>
                  <td><code>${escapeHtml(tx.batch?.batchCode || (tx.batch_id ? `#${tx.batch_id}` : '-'))}</code></td>
                  <td><strong style="color:${isIn ? '#15803d' : '#b91c1c'}">${isIn ? '+' : '-'}${formatNumber(tx.quantity)} ${escapeHtml(tx.unit || tx.ingredient?.unit || '')}</strong></td>
                  <td style="font-size:0.82rem; color:#475569">${escapeHtml(tx.note || '')}</td>
                  <td style="font-size:0.8rem; color:#64748b">${formatDateTime(tx.created_at || tx.createdAt || tx.transactionDate)}</td>
                </tr>
              `;
            }).join('') : `<tr><td colspan="7" style="text-align:center; padding:1.1rem; color:#64748b">Chưa có giao dịch nhập/xuất kho nào được ghi nhận.</td></tr>`}
          </tbody>
        </table>
      </div>
    </article>
  `;
}

function renderShiftsView() {
  const s = state.data.currentShift;
  const orders = Array.isArray(state.data.orders) ? state.data.orders : [];
  const shiftLogsData = state.data.shiftLogs || {};
  const allShifts = Array.isArray(shiftLogsData.shifts) ? shiftLogsData.shifts : (s ? [s] : []);
  const cancelledOrders = Array.isArray(shiftLogsData.cancelledOrders)
    ? shiftLogsData.cancelledOrders
    : orders.filter(o => String(o.status).toUpperCase() === 'CANCELLED');

  return `
    <section class="entity-page-header">
      <div>
        <h3 class="entity-page-title">Quản lý Ca Thu Ngân, Nhật Ký Ca & Hủy Món Bằng Mã PIN</h3>
        <p class="entity-page-copy">Mở/Đóng ca đối soát tiền mặt thực đếm, duyệt hủy món/hao hụt bếp (Void/Waste) bằng mã PIN Quản lý, xem Nhật ký Log ca thu ngân và in hóa đơn GTGT (VAT 8%).</p>
      </div>
    </section>

    <div class="dashboard-grid-two" style="align-items:start; margin-bottom:1.25rem">
      <!-- 1. Quản lý Ca Thu Ngân -->
      <article class="dashboard-panel">
        <div class="dashboard-panel-header">
          <div>
            <h3 class="dashboard-panel-title"><i class="fa-solid fa-cash-register" style="color:#16a34a; margin-right:0.4rem"></i>Quản lý Ca Làm Việc Thu Ngân (Shift)</h3>
          </div>
        </div>

        <div style="margin-bottom:1rem; padding:1rem; border-radius:14px; background:${s && s.status === 'OPEN' ? '#f0fdf4' : '#f8fafc'}; border:1px solid ${s && s.status === 'OPEN' ? '#bbf7d0' : '#e2e8f0'}">
          ${s && s.status === 'OPEN' ? `
            <div style="font-weight:800; color:#15803d; font-size:0.95rem">🟢 CA ĐANG MỞ (#${s.id}) • Nhân viên: ${escapeHtml(s.staff?.fullName || state.user?.fullName || 'Thu ngân')}</div>
            <div style="font-size:0.85rem; color:#166534; margin-top:0.25rem">Tiền quỹ đầu ca: <strong>${formatCurrency(s.openingCash)}</strong> • Mở lúc: ${formatDateTime(s.openedAt)}</div>
            ${s.note ? `<div style="font-size:0.8rem; color:#15803d; margin-top:0.35rem; padding-top:0.35rem; border-top:1px dashed #bbf7d0">📝 <b>Log trong ca:</b> ${escapeHtml(s.note)}</div>` : ''}
          ` : s && s.id ? `
            <div style="font-weight:800; color:#334155; font-size:0.95rem">⚪ Ca gần nhất (#${s.id}) đã đóng</div>
            <div style="font-size:0.84rem; color:#475569; margin-top:0.25rem">
              Kỳ vọng: <strong>${formatCurrency(s.expectedCash)}</strong> • Thực đếm: <strong>${formatCurrency(s.closingCashActual)}</strong> • Chênh lệch: <strong style="color:${Number(s.discrepancy) < 0 ? '#dc2626' : '#15803d'}">${formatCurrency(s.discrepancy)}</strong>
            </div>
            ${s.note ? `<div style="font-size:0.8rem; color:#475569; margin-top:0.35rem">📝 <b>Log ca:</b> ${escapeHtml(s.note)}</div>` : ''}
          ` : `<div style="color:#64748b">⚪ Chưa có ca làm việc nào được mở trong phiên này.</div>`}
        </div>

        <form data-form="erp-shift-open" style="display:grid; grid-template-columns:1fr 1fr auto; gap:0.6rem; margin-bottom:1rem">
          <input type="number" name="openingCash" placeholder="Tiền quỹ đầu ca (VNĐ)" required />
          <input type="text" name="note" placeholder="Ghi chú mở ca" />
          <button type="submit" class="btn btn-primary" style="background:#16a34a">Mở Ca Mới</button>
        </form>

        <form data-form="erp-shift-close" style="display:grid; grid-template-columns:1fr 1fr auto; gap:0.6rem">
          <input type="number" name="closingCashActual" placeholder="Tiền mặt thực đếm cuối ca" required />
          <input type="text" name="note" placeholder="Ghi chú bàn giao ca" />
          <button type="submit" class="btn btn-danger">Đóng Ca & Đối Soát</button>
        </form>
      </article>

      <!-- 2. Hủy món / Hao hụt bằng mã PIN & In Hóa Đơn VAT -->
      <article class="dashboard-panel">
        <div class="dashboard-panel-header">
          <div>
            <h3 class="dashboard-panel-title"><i class="fa-solid fa-ban" style="color:#dc2626; margin-right:0.4rem"></i>Hủy Đơn / Hao Hụt Bếp (Void / Waste - Cần PIN)</h3>
            <p class="dashboard-panel-copy">Mã PIN Quản lý mặc định: <code>123456</code>. Mọi thao tác hủy đều được tự động ghi Log vào Ca thu ngân đang mở.</p>
          </div>
        </div>

        <form data-form="erp-void-waste" style="display:grid; gap:0.75rem; margin-bottom:1.25rem">
          <div class="field" style="margin:0">
            <label>Chọn Đơn hàng cần hủy / báo hao hụt</label>
            <select name="orderId" required>
              ${orders.map(o => `<option value="${o.id}">Đơn #${o.id} • ${escapeHtml(o.User?.fullName || 'Khách vãng lai')} • ${formatCurrency(o.finalPrice ?? o.totalPrice)} (${o.status})</option>`).join('')}
            </select>
          </div>
          <div class="field" style="margin:0">
            <label>Hình thức xử lý</label>
            <select name="isWaste">
              <option value="false">Khách đổi ý / Trả món chưa nấu (Void - Hoàn lại tồn kho)</option>
              <option value="true">Bếp làm hỏng / Đổ bỏ (Waste - Trừ kho Recipe & Ghi nhận hao hụt P&L)</option>
            </select>
          </div>
          <div style="display:grid; grid-template-columns:1fr 180px; gap:0.6rem">
            <input type="text" name="reason" placeholder="Nhập lý do hủy / hao hụt..." required />
            <input type="password" name="managerPin" placeholder="Mã PIN (123456)" required />
          </div>
          <button type="submit" class="btn btn-danger"><i class="fa-solid fa-shield-halved"></i> Xác Nhận Duyệt Bằng Mã PIN Quản Lý</button>
        </form>

        <hr style="border:0; border-top:1px solid #e2e8f0; margin:1rem 0" />

        <div class="dashboard-panel-header compact">
          <div>
            <h3 class="dashboard-panel-title"><i class="fa-solid fa-print" style="color:#2563eb; margin-right:0.4rem"></i>In Hóa Đơn Giá Trị Gia Tăng (VAT 8%)</h3>
          </div>
        </div>
        <div style="display:flex; gap:0.6rem; align-items:center">
          <select id="erp-print-order-id" style="flex:1; padding:0.65rem; border-radius:10px; border:1px solid #cbd5e1; font-weight:700">
            ${orders.map(o => `<option value="${o.id}">Đơn #${o.id} • ${formatCurrency(o.finalPrice ?? o.totalPrice)} (${o.paymentStatus})</option>`).join('')}
          </select>
          <button type="button" class="btn btn-primary" data-action="print-vat-invoice"><i class="fa-solid fa-print"></i> In Hóa Đơn VAT</button>
        </div>
      </article>
    </div>

    <!-- 3. NHẬT KÝ LOG CA THU NGÂN (SHIFT HISTORY LOGS) -->
    <article class="dashboard-panel" style="margin-bottom:1.25rem">
      <div class="dashboard-panel-header">
        <div>
          <h3 class="dashboard-panel-title"><i class="fa-solid fa-clipboard-list" style="color:#004ac6; margin-right:0.4rem"></i>Nhật ký Lịch sử Ca Thu Ngân & Đối Soát Tiền Mặt (${allShifts.length} ca)</h3>
          <p class="dashboard-panel-copy">Lưu vết toàn bộ lịch sử mở ca, đóng ca, chênh lệch tiền mặt và nhật ký hoạt động/hủy đơn phát sinh trong từng ca.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Mã Ca</th>
              <th>Nhân viên trực</th>
              <th>Giờ mở ca</th>
              <th>Giờ đóng ca</th>
              <th>Quỹ đầu ca</th>
              <th>Tiền kỳ vọng</th>
              <th>Thực đếm</th>
              <th>Chênh lệch</th>
              <th>Trạng thái</th>
              <th>Nhật ký / Ghi chú trong ca</th>
            </tr>
          </thead>
          <tbody>
            ${allShifts.length ? allShifts.map(sh => {
              const isOpen = String(sh.status).toUpperCase() === 'OPEN';
              const diff = Number(sh.discrepancy || 0);
              return `
                <tr>
                  <td><strong style="font-family:monospace">#CA-${sh.id}</strong></td>
                  <td><strong>${escapeHtml(sh.staff?.fullName || sh.staff?.username || (sh.staff_id ? `NV #${sh.staff_id}` : 'Admin / Thu ngân'))}</strong></td>
                  <td>${formatDateTime(sh.openedAt)}</td>
                  <td>${sh.closedAt ? formatDateTime(sh.closedAt) : '<span class="muted">Đang trực...</span>'}</td>
                  <td><strong>${formatCurrency(sh.openingCash || 0)}</strong></td>
                  <td>${isOpen ? '<span class="muted">Chờ đóng ca</span>' : `<strong>${formatCurrency(sh.expectedCash || 0)}</strong>`}</td>
                  <td>${isOpen ? '<span class="muted">-</span>' : `<strong>${formatCurrency(sh.closingCashActual || 0)}</strong>`}</td>
                  <td>
                    ${isOpen ? '<span class="muted">-</span>' : `<strong style="color:${diff < 0 ? '#dc2626' : '#15803d'}">${diff > 0 ? '+' : ''}${formatCurrency(diff)}</strong>`}
                  </td>
                  <td>${statusChip(isOpen ? 'SUCCESS' : 'COMPLETED', isOpen ? '🟢 ĐANG MỞ' : '⚪ ĐÃ ĐÓNG')}</td>
                  <td style="max-width:300px; font-size:0.82rem; color:#334155">${escapeHtml(sh.note || 'Không có ghi chú')}</td>
                </tr>
              `;
            }).join('') : `<tr><td colspan="10" style="text-align:center; padding:1.2rem; color:#64748b">Chưa có lịch sử ca thu ngân nào. Hãy mở ca mới ở phía trên!</td></tr>`}
          </tbody>
        </table>
      </div>
    </article>

    <!-- 4. NHẬT KÝ HỦY ĐƠN / HAO HỤT BẾP (VOID & WASTE LOGS) -->
    <article class="dashboard-panel">
      <div class="dashboard-panel-header">
        <div>
          <h3 class="dashboard-panel-title"><i class="fa-solid fa-file-shield" style="color:#dc2626; margin-right:0.4rem"></i>Nhật ký Hủy Đơn & Hao Hụt Bếp (Void / Waste Audit Logs - ${cancelledOrders.length} đơn)</h3>
          <p class="dashboard-panel-copy">Danh sách các đơn hàng đã hủy kèm phân loại Void (hoàn kho) hoặc Waste (hao hụt bếp), lý do hủy và thời gian ghi nhận.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Mã đơn</th>
              <th>Khách hàng</th>
              <th>Bàn / Vị trí</th>
              <th>Món trong đơn</th>
              <th>Phân loại hủy</th>
              <th>Lý do hủy / Hao hụt</th>
              <th>Giá trị đơn</th>
              <th>Thời gian cập nhật</th>
            </tr>
          </thead>
          <tbody>
            ${cancelledOrders.length ? cancelledOrders.map(co => {
              const tInfo = getOrderTableInfo(co, state.data.tables);
              const itemsStr = (co.OrderItems || []).map(i => `${i.Product?.name || 'Món #' + i.product_id} (x${i.quantity})`).join(', ') || '-';
              return `
                <tr>
                  <td><strong style="font-family:monospace">#${co.id}</strong></td>
                  <td><strong>${escapeHtml(co.User?.fullName || 'Khách vãng lai')}</strong></td>
                  <td><span class="badge-inline" style="background:#e0f2fe; color:#004ac6; font-weight:700">${escapeHtml(tInfo.label)}</span></td>
                  <td style="font-size:0.82rem">${escapeHtml(itemsStr)}</td>
                  <td>
                    ${co.isWaste
                      ? `<span class="badge-inline" style="background:#fee2e2; color:#dc2626; font-weight:800"><i class="fa-solid fa-fire"></i> WASTE (Hao hụt bếp)</span>`
                      : `<span class="badge-inline" style="background:#fef3c7; color:#b45309; font-weight:800"><i class="fa-solid fa-rotate-left"></i> VOID (Hoàn kho)</span>`}
                  </td>
                  <td><strong>${escapeHtml(co.cancelReason || co.note || 'Hủy đơn tại quầy')}</strong></td>
                  <td><strong style="color:#dc2626">${formatCurrency(co.finalPrice ?? co.totalPrice)}</strong></td>
                  <td>${formatDateTime(co.updated_at || co.updatedAt || co.created_at)}</td>
                </tr>
              `;
            }).join('') : `<tr><td colspan="8" style="text-align:center; padding:1.2rem; color:#64748b">Chưa có đơn hàng nào bị hủy / hao hụt.</td></tr>`}
          </tbody>
        </table>
      </div>
    </article>
  `;
}

function renderKitchenView() {
  const orders = Array.isArray(state.data.orders) ? state.data.orders : [];
  const products = Array.isArray(state.data.products) ? state.data.products : [];
  const tables = Array.isArray(state.data.tables) ? state.data.tables : [];
  const q = String(state.filters.kitchen || '').trim().toLowerCase();

  const filteredOrders = orders.filter(order => {
    if (!q) return true;
    const tInfo = getOrderTableInfo(order, tables);
    const str = `${order.id} ${tInfo.label} ${order.note || ''} ${order.User?.fullName || ''} ${(order.OrderItems || []).map(i => i.Product?.name || '').join(' ')}`.toLowerCase();
    return str.includes(q);
  });

  // Gom nhóm theo từng lượt gọi (order_id + roundNumber) — Admin chỉ xem giám sát (View-only)
  const roundCards = [];
  for (const order of filteredOrders) {
    if (['COMPLETED', 'CANCELLED'].includes(String(order.status).toUpperCase())) continue;
    const byRound = new Map();
    for (const item of order.OrderItems || []) {
      const ist = String(item.status || 'WAITING').toUpperCase();
      if (['PENDING_APPROVAL', 'SERVED', 'CANCELLED'].includes(ist)) continue;
      const rn = Number(item.roundNumber || 1);
      if (!byRound.has(rn)) byRound.set(rn, []);
      byRound.get(rn).push(item);
    }
    for (const [roundNum, rItems] of byRound.entries()) {
      const sts = rItems.map(i => String(i.status || 'WAITING').toUpperCase());
      const colKey = sts.includes('COOKING') ? 'doing' : sts.includes('WAITING') ? 'todo' : 'done';
      roundCards.push({ order, roundNum, items: rItems, colKey });
    }
  }

  const todoOrders = roundCards.filter(c => c.colKey === 'todo');
  const doingOrders = roundCards.filter(c => c.colKey === 'doing');
  const doneOrders = roundCards.filter(c => c.colKey === 'done');

  const renderKitchenCard = (card) => {
    const { order, roundNum, items: orderItems, colKey } = card;
    const tInfo = getOrderTableInfo(order, tables);
    const customerName = order.User?.fullName || (order.user_id ? `Thành viên #${order.user_id}` : 'Khách vãng lai');

    const itemsHtml = orderItems.map(item => {
      const prodName = item.Product?.name || `Món #${item.product_id}`;
      return `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; padding:0.45rem 0; border-bottom:1.5px dashed rgba(115,118,134,0.14)">
          <div style="min-width:0; flex:1">
            <strong style="color:#0f172a; font-size:0.92rem">${escapeHtml(prodName)}</strong>
            ${item.note ? `<div style="font-size:0.75rem; color:#d97706">📝 ${escapeHtml(item.note)}</div>` : ''}
          </div>
          <div style="display:flex; align-items:center; gap:0.35rem; flex-shrink:0">
            <span class="badge-inline" style="background:#dbe1ff; color:#004ac6; font-weight:800; font-size:0.84rem">x${item.quantity}</span>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:16px; padding:1rem; box-shadow:0 4px 12px rgba(15,23,42,0.04); display:grid; gap:0.55rem">
        <div style="display:flex; justify-content:space-between; align-items:center">
          <strong style="font-size:1.02rem; color:#004ac6"><i class="fa-solid fa-receipt"></i> Đơn #${order.id} · Lượt ${roundNum}</strong>
          ${tInfo.displayBadge}
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.8rem; color:#64748b">
          <span>Khách: <strong>${escapeHtml(customerName)}</strong></span>
          <span><i class="fa-regular fa-clock"></i> ${formatDateTime(order.created_at || order.createdAt)}</span>
        </div>
        <div style="background:#f8fafc; padding:0.55rem 0.75rem; border-radius:12px; border:1px solid #e2e8f0">
          ${itemsHtml || '<div class="muted">Không có chi tiết món</div>'}
        </div>
        ${order.note ? `
          <div style="padding:0.45rem 0.65rem; background:#fff7d6; border-radius:10px; border:1px solid #fef08a; font-size:0.8rem; color:#b45309">
            <i class="fa-solid fa-note-sticky"></i> <strong>Ghi chú:</strong> ${escapeHtml(order.note)}
          </div>
        ` : ''}
        <div style="text-align:center; font-size:0.82rem; color:${colKey === 'done' ? '#15803d' : colKey === 'doing' ? '#be123c' : '#b45309'}; font-weight:700; padding:0.45rem; background:${colKey === 'done' ? '#dcfce7' : colKey === 'doing' ? '#ffe4e6' : '#fef3c7'}; border-radius:10px">
          <i class="fa-regular fa-eye"></i> ${colKey === 'done' ? 'Hoàn thành • Chờ bưng ra bàn' : colKey === 'doing' ? 'Bếp đang chế biến' : 'Đang chờ bếp nhận nấu'}
        </div>
      </div>
    `;
  };

  return `
    <section class="entity-page-header">
      <div>
        <h3 class="entity-page-title"><i class="fa-solid fa-fire-burner" style="color:#e11d48; margin-right:0.4rem"></i>Giám sát Bếp (Kitchen KDS — Chỉ xem)</h3>
        <p class="entity-page-copy">Tài khoản Quản trị (ADMIN) ở chế độ <strong>chỉ xem giám sát tiến độ bếp</strong>. Mọi thao tác chế biến, báo hết món và xác nhận đã phục vụ do bộ phận Bếp (KITCHEN) thực hiện.</p>
      </div>
      <div class="entity-page-actions">
        <span class="badge-inline" style="background:#e2e8f0; color:#334155; font-weight:800; padding:0.45rem 0.85rem"><i class="fa-regular fa-eye"></i> Chế độ Chỉ xem (View-only)</span>
      </div>
    </section>

    <article class="dashboard-panel" style="margin-bottom:1.25rem">
      <div class="dashboard-panel-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.8rem">
        <div>
          <h3 class="dashboard-panel-title"><i class="fa-solid fa-triangle-exclamation" style="color:#dc2626; margin-right:0.35rem"></i>Tình trạng Sẵn sàng Món trên Thực đơn (${products.filter(p => p.isAvailable === false || Number(p.stock) <= 0).length} món đang tạm hết)</h3>
          <p class="dashboard-panel-copy">Theo dõi danh sách món đang tạm hết do Bếp báo hoặc hết nguyên liệu trong kho (chế độ chỉ xem).</p>
        </div>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(230px, 1fr)); gap:0.65rem; max-height:220px; overflow-y:auto; padding-right:0.25rem">
        ${products.map(p => {
          const isOff = p.isAvailable === false || Number(p.stock ?? 0) <= 0;
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; padding:0.55rem 0.75rem; border:1px solid ${isOff ? '#fecaca' : '#e2e8f0'}; background:${isOff ? '#fef2f2' : '#ffffff'}; border-radius:12px">
              <div style="min-width:0">
                <div style="font-weight:700; font-size:0.88rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis">${escapeHtml(p.name)}</div>
                <div style="font-size:0.76rem; color:${isOff ? '#dc2626' : '#16a34a'}; font-weight:700">
                  ${isOff ? 'TẠM HẾT MÓN' : 'Đang phục vụ'} • Tồn suất: ${formatNumber(p.stock ?? 0)}
                </div>
              </div>
              <span class="badge-inline" style="background:${isOff ? '#fee2e2' : '#dcfce7'}; color:${isOff ? '#dc2626' : '#15803d'}; font-weight:800; font-size:0.74rem">${isOff ? 'Hết' : 'Còn'}</span>
            </div>
          `;
        }).join('')}
      </div>
    </article>

    <div style="display:grid; grid-template-columns:repeat(3, minmax(290px, 1fr)); gap:1.1rem; align-items:start; overflow-x:auto; padding-bottom:0.5rem">
      <article class="dashboard-panel" style="background:#f8fafc; border:1px solid #e2e8f0">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.85rem; padding-bottom:0.6rem; border-bottom:2px solid #f59e0b">
          <h3 style="margin:0; font-size:1rem; font-weight:800; color:#b45309"><i class="fa-solid fa-clock"></i> 1. Chờ chế biến (WAITING)</h3>
          <span class="badge-inline" style="background:#fef3c7; color:#b45309; font-weight:800">${todoOrders.length} lượt</span>
        </div>
        <div style="display:grid; gap:0.8rem">
          ${todoOrders.length ? todoOrders.map(c => renderKitchenCard(c)).join('') : `<div style="text-align:center; padding:1.5rem; color:#64748b; font-size:0.86rem">Không có lượt món chờ chế biến</div>`}
        </div>
      </article>

      <article class="dashboard-panel" style="background:#fff1f2; border:1px solid #fecdd3">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.85rem; padding-bottom:0.6rem; border-bottom:2px solid #e11d48">
          <h3 style="margin:0; font-size:1rem; font-weight:800; color:#be123c"><i class="fa-solid fa-fire"></i> 2. Bếp đang làm (COOKING)</h3>
          <span class="badge-inline" style="background:#ffe4e6; color:#be123c; font-weight:800">${doingOrders.length} lượt</span>
        </div>
        <div style="display:grid; gap:0.8rem">
          ${doingOrders.length ? doingOrders.map(c => renderKitchenCard(c)).join('') : `<div style="text-align:center; padding:1.5rem; color:#64748b; font-size:0.86rem">Chưa có món đang nấu</div>`}
        </div>
      </article>

      <article class="dashboard-panel" style="background:#f0fdf4; border:1px solid #bbf7d0">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.85rem; padding-bottom:0.6rem; border-bottom:2px solid #16a34a">
          <h3 style="margin:0; font-size:1rem; font-weight:800; color:#15803d"><i class="fa-solid fa-bell-concierge"></i> 3. Hoàn thành / Chờ bưng (DONE)</h3>
          <span class="badge-inline" style="background:#dcfce7; color:#15803d; font-weight:800">${doneOrders.length} lượt</span>
        </div>
        <div style="display:grid; gap:0.8rem">
          ${doneOrders.length ? doneOrders.map(c => renderKitchenCard(c)).join('') : `<div style="text-align:center; padding:1.5rem; color:#64748b; font-size:0.86rem">Chưa có món hoàn thành chờ bưng</div>`}
        </div>
      </article>
    </div>
  `;
}

function renderEntityView(view) {
  const config = ENTITY_CONFIGS[view];
  const rawRecords = state.data[view];
  const records = getFilteredRecords(view, rawRecords);
  const mode = state.viewModes[view] || 'grid';

  return `
    <section class="entity-page-header">
      <div>
        <h3 class="entity-page-title">${escapeHtml(VIEW_META[view].title)}</h3>
        <p class="entity-page-copy">${escapeHtml(VIEW_META[view].description)}</p>
      </div>
      <div class="entity-page-actions">
        ${(config.allowCreate && !(view === 'orders' && String(state.user?.role || '').toUpperCase() === 'ADMIN')) ? `<button class="btn btn-primary" data-action="create-record" data-view="${view}"><i class="fa-solid fa-plus" style="margin-right:0.4rem"></i>${escapeHtml(config.createLabel)}</button>` : (view === 'orders' || view === 'tables') && String(state.user?.role || '').toUpperCase() === 'ADMIN' ? `<span class="badge-inline" style="background:#e2e8f0; color:#334155; font-weight:800; padding:0.45rem 0.85rem"><i class="fa-regular fa-eye"></i> Chế độ Chỉ xem (Giám sát)</span>` : ''}
      </div>
    </section>

    ${renderViewKpiSummary(view, rawRecords)}

    <section class="entity-toolbar-redesigned">
      ${renderViewFilterTabs(view, rawRecords)}
      
      <div style="display:flex; align-items:center; gap:0.8rem; margin-left:auto">
        <div class="admin-search-box" style="min-width:240px">
          <i class="fa-solid fa-magnifying-glass"></i>
          <input type="search" placeholder="Tìm kiếm nhanh..." value="${escapeHtml(state.filters[view] || '')}" data-action="search-input" data-view="${view}" />
        </div>
        <div class="view-mode-toggle">
          <button class="view-mode-btn ${mode === 'grid' || mode === 'cards' || mode === 'floor' ? 'active' : ''}" data-action="toggle-view-mode" data-view="${view}" data-mode="grid" title="Dạng Thẻ / Sơ đồ">
            <i class="fa-solid fa-border-all"></i>
          </button>
          <button class="view-mode-btn ${mode === 'table' ? 'active' : ''}" data-action="toggle-view-mode" data-view="${view}" data-mode="table" title="Dạng Bảng">
            <i class="fa-solid fa-list"></i>
          </button>
        </div>
      </div>
    </section>

    <section class="entity-content-body">
      ${renderViewContent(view, records, mode)}
    </section>
  `;
}

function renderViewKpiSummary(view, rawData) {
  const list = Array.isArray(rawData) ? rawData : (rawData?.reviews || []);
  if (!list) return '';

  if (view === 'products') {
    const total = list.length;
    const available = list.filter(p => p.isAvailable).length;
    const outOfStock = list.filter(p => (p.stock ?? 0) <= 0).length;
    const avgPrice = total > 0 ? Math.round(list.reduce((acc, p) => acc + Number(p.price || 0), 0) / total) : 0;

    return `
      <div class="kpi-summary-strip">
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon blue"><i class="fa-solid fa-bowl-food"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng món ăn</span>
            <span class="kpi-mini-value">${formatNumber(total)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon green"><i class="fa-solid fa-circle-check"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Đang kinh doanh</span>
            <span class="kpi-mini-value">${formatNumber(available)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon rose"><i class="fa-solid fa-box-open"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Hết tồn kho</span>
            <span class="kpi-mini-value">${formatNumber(outOfStock)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon amber"><i class="fa-solid fa-tag"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Giá trung bình</span>
            <span class="kpi-mini-value">${formatCurrency(avgPrice)}</span>
          </div>
        </div>
      </div>
    `;
  }

  if (view === 'categories') {
    const total = list.length;
    const totalDishes = (state.data.products || []).length;
    return `
      <div class="kpi-summary-strip">
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon blue"><i class="fa-solid fa-folder-open"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng danh mục</span>
            <span class="kpi-mini-value">${formatNumber(total)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon green"><i class="fa-solid fa-utensils"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng số món liên kết</span>
            <span class="kpi-mini-value">${formatNumber(totalDishes)}</span>
          </div>
        </div>
      </div>
    `;
  }

  if (view === 'tables') {
    const total = list.length;
    const available = list.filter(t => String(t.calculatedStatus || t.status).toUpperCase() === 'AVAILABLE').length;
    const occupied = list.filter(t => String(t.calculatedStatus || t.status).toUpperCase() === 'OCCUPIED').length;
    const booked = list.filter(t => String(t.calculatedStatus || t.status).toUpperCase() === 'BOOKED').length;

    return `
      <div class="kpi-summary-strip">
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon blue"><i class="fa-solid fa-table"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng số bàn</span>
            <span class="kpi-mini-value">${formatNumber(total)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon green"><i class="fa-solid fa-circle-dot"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Bàn trống</span>
            <span class="kpi-mini-value">${formatNumber(available)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon amber"><i class="fa-solid fa-user-group"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Đang có khách</span>
            <span class="kpi-mini-value">${formatNumber(occupied)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon purple"><i class="fa-solid fa-bookmark"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Đã đặt trước</span>
            <span class="kpi-mini-value">${formatNumber(booked)}</span>
          </div>
        </div>
      </div>
    `;
  }

  if (view === 'reservations') {
    const total = list.length;
    const pending = list.filter(r => String(r.status).toUpperCase() === 'PENDING').length;
    const confirmed = list.filter(r => String(r.status).toUpperCase() === 'CONFIRMED').length;
    const arrived = list.filter(r => ['ARRIVED', 'CHECKED_IN', 'COMPLETED'].includes(String(r.status).toUpperCase())).length;

    return `
      <div class="kpi-summary-strip">
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon blue"><i class="fa-solid fa-calendar-check"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng lượt đặt</span>
            <span class="kpi-mini-value">${formatNumber(total)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon amber"><i class="fa-solid fa-clock"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Chờ xác nhận</span>
            <span class="kpi-mini-value">${formatNumber(pending)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon green"><i class="fa-solid fa-circle-check"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Đã xác nhận</span>
            <span class="kpi-mini-value">${formatNumber(confirmed)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon purple"><i class="fa-solid fa-person-walking-luggage"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Đã nhận bàn</span>
            <span class="kpi-mini-value">${formatNumber(arrived)}</span>
          </div>
        </div>
      </div>
    `;
  }

  if (view === 'orders') {
    const total = list.length;
    const unpaid = list.filter(o => String(o.paymentStatus).toUpperCase() !== 'PAID').length;
    const preparing = list.filter(o => ['CONFIRMED', 'PREPARING'].includes(String(o.status).toUpperCase())).length;
    const completed = list.filter(o => String(o.status).toUpperCase() === 'COMPLETED').length;

    return `
      <div class="kpi-summary-strip">
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon blue"><i class="fa-solid fa-receipt"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng số đơn</span>
            <span class="kpi-mini-value">${formatNumber(total)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon rose"><i class="fa-solid fa-credit-card"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Chưa thanh toán</span>
            <span class="kpi-mini-value">${formatNumber(unpaid)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon amber"><i class="fa-solid fa-fire-burner"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Đang làm món</span>
            <span class="kpi-mini-value">${formatNumber(preparing)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon green"><i class="fa-solid fa-circle-check"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Đã hoàn thành</span>
            <span class="kpi-mini-value">${formatNumber(completed)}</span>
          </div>
        </div>
      </div>
    `;
  }

  if (view === 'users') {
    const total = list.length;
    const staff = list.filter(u => ['ADMIN', 'STAFF', 'KITCHEN', 'HOST'].includes(String(u.role).toUpperCase())).length;
    const customers = list.filter(u => String(u.role).toUpperCase() === 'CUSTOMER' || !u.role).length;
    const blocked = list.filter(u => String(u.status).toUpperCase() === 'BLOCKED' || String(u.status).toUpperCase() === 'INACTIVE').length;

    return `
      <div class="kpi-summary-strip">
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon blue"><i class="fa-solid fa-users"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng người dùng</span>
            <span class="kpi-mini-value">${formatNumber(total)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon purple"><i class="fa-solid fa-user-shield"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Nhân sự quản lý</span>
            <span class="kpi-mini-value">${formatNumber(staff)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon green"><i class="fa-solid fa-user-tag"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Khách hàng thành viên</span>
            <span class="kpi-mini-value">${formatNumber(customers)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon rose"><i class="fa-solid fa-user-slash"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Bị khóa tài khoản</span>
            <span class="kpi-mini-value">${formatNumber(blocked)}</span>
          </div>
        </div>
      </div>
    `;
  }

  if (view === 'payments') {
    const total = list.length;
    const totalAmount = list.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const cashCount = list.filter(p => classifyPaymentMethod(p) === 'CASH').length;
    const payosCount = list.filter(p => classifyPaymentMethod(p) === 'PAYOS').length;
    const qrTransferCount = list.filter(p => classifyPaymentMethod(p) === 'QR_TRANSFER').length;

    return `
      <div class="kpi-summary-strip">
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon blue"><i class="fa-solid fa-credit-card"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng giao dịch</span>
            <span class="kpi-mini-value">${formatNumber(total)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon green"><i class="fa-solid fa-sack-dollar"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tổng tiền thu</span>
            <span class="kpi-mini-value">${formatCurrency(totalAmount)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon amber"><i class="fa-solid fa-money-bill-wave"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Tiền mặt</span>
            <span class="kpi-mini-value">${formatNumber(cashCount)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon purple"><i class="fa-solid fa-qrcode"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">PayOS / VietQR</span>
            <span class="kpi-mini-value">${formatNumber(payosCount)}</span>
          </div>
        </div>
        <div class="kpi-mini-card">
          <div class="kpi-mini-icon blue"><i class="fa-solid fa-building-columns"></i></div>
          <div class="kpi-mini-copy">
            <span class="kpi-mini-label">Chuyển khoản / QR</span>
            <span class="kpi-mini-value">${formatNumber(qrTransferCount)}</span>
          </div>
        </div>
      </div>
    `;
  }

  return '';
}

function renderViewFilterTabs(view, rawData) {
  const activeTab = state.activeTabs[view] || 'ALL';
  const list = Array.isArray(rawData) ? rawData : (rawData?.reviews || []);
  if (!list) return '';

  let tabs = [];
  if (view === 'products') {
    tabs = [
      { id: 'ALL', label: 'Tất cả món', count: list.length },
      { id: 'AVAILABLE', label: 'Đang bán', count: list.filter(p => p.isAvailable).length },
      { id: 'UNAVAILABLE', label: 'Tạm ngưng', count: list.filter(p => !p.isAvailable).length },
      { id: 'OUT_OF_STOCK', label: 'Hết hàng', count: list.filter(p => (p.stock ?? 0) <= 0).length }
    ];
  } else if (view === 'tables') {
    tabs = [
      { id: 'ALL', label: 'Tất cả bàn', count: list.length },
      { id: 'AVAILABLE', label: 'Bàn trống', count: list.filter(t => String(t.calculatedStatus || t.status).toUpperCase() === 'AVAILABLE').length },
      { id: 'OCCUPIED', label: 'Đang ăn', count: list.filter(t => String(t.calculatedStatus || t.status).toUpperCase() === 'OCCUPIED').length },
      { id: 'BOOKED', label: 'Đã đặt trước', count: list.filter(t => String(t.calculatedStatus || t.status).toUpperCase() === 'BOOKED').length },
      { id: 'CLEANING', label: 'Cần dọn', count: list.filter(t => String(t.calculatedStatus || t.status).toUpperCase() === 'CLEANING').length }
    ];
  } else if (view === 'reservations') {
    tabs = [
      { id: 'ALL', label: 'Tất cả', count: list.length },
      { id: 'PENDING', label: 'Chờ xác nhận ⏳', count: list.filter(r => String(r.status).toUpperCase() === 'PENDING').length },
      { id: 'CONFIRMED', label: 'Đã xác nhận ✅', count: list.filter(r => String(r.status).toUpperCase() === 'CONFIRMED').length },
      { id: 'ARRIVED', label: 'Đã nhận bàn 🚶', count: list.filter(r => ['ARRIVED', 'CHECKED_IN', 'COMPLETED'].includes(String(r.status).toUpperCase())).length },
      { id: 'CANCELLED', label: 'Đã hủy ❌', count: list.filter(r => String(r.status).toUpperCase() === 'CANCELLED').length }
    ];
  } else if (view === 'orders') {
    tabs = [
      { id: 'ALL', label: 'Tất cả đơn', count: list.length },
      { id: 'PENDING', label: 'Chờ xử lý ⏳', count: list.filter(o => String(o.status).toUpperCase() === 'PENDING').length },
      { id: 'PREPARING', label: 'Đang làm món 🍳', count: list.filter(o => ['CONFIRMED', 'PREPARING'].includes(String(o.status).toUpperCase())).length },
      { id: 'READY', label: 'Sẵn sàng 🔔', count: list.filter(o => String(o.status).toUpperCase() === 'READY').length },
      { id: 'COMPLETED', label: 'Hoàn thành ✅', count: list.filter(o => String(o.status).toUpperCase() === 'COMPLETED').length },
      { id: 'UNPAID', label: 'Chưa trả tiền 💳', count: list.filter(o => String(o.paymentStatus).toUpperCase() !== 'PAID').length }
    ];
  } else if (view === 'payments') {
    tabs = [
      { id: 'ALL', label: 'Tất cả GD', count: list.length },
      { id: 'SUCCESS', label: 'Thành công ✅', count: list.filter(p => String(p.status).toUpperCase() === 'SUCCESS').length },
      { id: 'CASH', label: 'Tiền mặt 💵', count: list.filter(p => classifyPaymentMethod(p) === 'CASH').length },
      { id: 'PAYOS', label: 'PayOS / VietQR 📲', count: list.filter(p => classifyPaymentMethod(p) === 'PAYOS').length },
      { id: 'QR_TRANSFER', label: 'Chuyển khoản / QR 🏦', count: list.filter(p => classifyPaymentMethod(p) === 'QR_TRANSFER').length }
    ];
  } else if (view === 'users') {
    tabs = [
      { id: 'ALL', label: 'Tất cả', count: list.length },
      { id: 'ADMIN', label: 'ADMIN', count: list.filter(u => String(u.role).toUpperCase() === 'ADMIN').length },
      { id: 'STAFF', label: 'STAFF', count: list.filter(u => String(u.role).toUpperCase() === 'STAFF').length },
      { id: 'HOST', label: 'HOST', count: list.filter(u => String(u.role).toUpperCase() === 'HOST').length },
      { id: 'KITCHEN', label: 'KITCHEN', count: list.filter(u => String(u.role).toUpperCase() === 'KITCHEN').length },
      { id: 'CUSTOMER', label: 'CUSTOMER', count: list.filter(u => String(u.role).toUpperCase() === 'CUSTOMER' || !u.role).length }
    ];
  } else if (view === 'reviews') {
    tabs = [
      { id: 'ALL', label: 'Tất cả', count: list.length },
      { id: '5', label: '5 Sao ★★★★★', count: list.filter(r => Number(r.rating) === 5).length },
      { id: '4', label: '4 Sao ★★★★', count: list.filter(r => Number(r.rating) === 4).length },
      { id: 'LOW', label: '1 - 3 Sao ★', count: list.filter(r => Number(r.rating) <= 3).length }
    ];
  }

  if (tabs.length === 0) return '<div></div>';

  return `
    <div class="filter-tabs-group">
      ${tabs.map(tab => `
        <button class="filter-tab ${activeTab === tab.id ? 'active' : ''}" data-action="set-filter-tab" data-view="${view}" data-tab="${tab.id}">
          <span>${tab.label}</span>
          <span class="filter-tab-count">${tab.count}</span>
        </button>
      `).join('')}
    </div>
  `;
}

function getFilteredRecords(view, records) {
  let list = Array.isArray(records) ? records : (records?.reviews || []);
  const activeTab = state.activeTabs[view] || 'ALL';
  const query = (state.filters[view] || '').trim().toLowerCase();

  if (activeTab !== 'ALL') {
    if (view === 'products') {
      if (activeTab === 'AVAILABLE') list = list.filter(p => p.isAvailable);
      else if (activeTab === 'UNAVAILABLE') list = list.filter(p => !p.isAvailable);
      else if (activeTab === 'OUT_OF_STOCK') list = list.filter(p => (p.stock ?? 0) <= 0);
    } else if (view === 'tables') {
      list = list.filter(t => String(t.calculatedStatus || t.status).toUpperCase() === activeTab);
    } else if (view === 'reservations') {
      if (activeTab === 'ARRIVED') list = list.filter(r => ['ARRIVED', 'CHECKED_IN', 'COMPLETED'].includes(String(r.status).toUpperCase()));
      else list = list.filter(r => String(r.status).toUpperCase() === activeTab);
    } else if (view === 'orders') {
      if (activeTab === 'PREPARING') list = list.filter(o => ['CONFIRMED', 'PREPARING'].includes(String(o.status).toUpperCase()));
      else if (activeTab === 'UNPAID') list = list.filter(o => String(o.paymentStatus).toUpperCase() !== 'PAID');
      else list = list.filter(o => String(o.status).toUpperCase() === activeTab);
    } else if (view === 'payments') {
      if (activeTab === 'SUCCESS') list = list.filter(p => String(p.status).toUpperCase() === 'SUCCESS');
      else if (activeTab === 'CASH') list = list.filter(p => classifyPaymentMethod(p) === 'CASH');
      else if (activeTab === 'PAYOS') list = list.filter(p => classifyPaymentMethod(p) === 'PAYOS');
      else if (activeTab === 'QR_TRANSFER') list = list.filter(p => classifyPaymentMethod(p) === 'QR_TRANSFER');
      else if (activeTab === 'ONLINE') list = list.filter(p => classifyPaymentMethod(p) !== 'CASH');
    } else if (view === 'users') {
      if (activeTab === 'CUSTOMER') list = list.filter(u => String(u.role).toUpperCase() === 'CUSTOMER' || !u.role);
      else list = list.filter(u => String(u.role).toUpperCase() === activeTab);
    } else if (view === 'reviews') {
      if (activeTab === 'LOW') list = list.filter(r => Number(r.rating) <= 3);
      else list = list.filter(r => String(r.rating) === activeTab);
    }
  }

  if (!query) return list;
  return list.filter(record => {
    if (view === 'orders') {
      const tInfo = getOrderTableInfo(record, state.data.tables);
      const searchStr = `${JSON.stringify(record)} ${tInfo.label} ${tInfo.tableNumber || ''}`.toLowerCase();
      return searchStr.includes(query);
    }
    return JSON.stringify(record).toLowerCase().includes(query);
  });
}

function renderViewContent(view, records, mode) {
  if (records?.__error) {
    return `<div class="error-state"><strong>Lỗi tải dữ liệu</strong><p>${escapeHtml(records.__error)}</p></div>`;
  }

  if (mode === 'table') {
    return renderDataTable(view, records);
  }

  if (view === 'products') return renderProductsGrid(records);
  if (view === 'categories') return renderCategoriesGrid(records);
  const isAdminReadOnly = String(state.user?.role || '').toUpperCase() === 'ADMIN';
  if (view === 'tables') return renderTablesFloorGrid(records, state.activeTabs.tables || 'ALL', state.data.orders, state.data.reservations, { readOnly: isAdminReadOnly });
  if (view === 'reservations') return renderReservationsGrid(records, state.activeTabs.reservations || 'ALL');
  if (view === 'orders') return renderOrdersGrid(records, state.activeTabs.orders || 'ALL', state.data.tables, { readOnly: isAdminReadOnly });
  if (view === 'payments') return renderPaymentsGrid(records, state.activeTabs.payments || 'ALL', state.data.tables);
  if (view === 'users') return renderUsersGrid(records, state.activeTabs.users || 'ALL');
  if (view === 'reviews') return renderReviewsGrid(records);

  return renderDataTable(view, records);
}



function renderCategoriesGrid(records) {
  if (!records || records.length === 0) {
    return `<div class="empty-state"><strong>Chưa có danh mục món nào</strong><p>Bấm Thêm danh mục để tạo mới.</p></div>`;
  }

  return `
    <div class="categories-grid">
      ${records.map(cat => `
        <article class="category-card">
          <div class="category-card-media">
            ${cat.image ? `<img src="${escapeHtml(cat.image)}" alt="${escapeHtml(cat.name)}" />` : `<div class="product-card-placeholder" style="height:100%"><i class="fa-solid fa-folder-open"></i></div>`}
            <span class="category-card-badge">${formatNumber(cat.productCount ?? 0)} Món</span>
          </div>
          <div class="category-card-body">
            <h4 class="category-card-title">${escapeHtml(cat.name)}</h4>
            <p class="category-card-desc">${escapeHtml(cat.description || 'Không có mô tả.')}</p>
            <div class="row-actions" style="margin-top:auto">
              <button class="btn btn-secondary btn-small" data-action="edit-record" data-view="categories" data-id="${cat.id}"><i class="fa-solid fa-pen"></i> Sửa</button>
              <button class="btn btn-danger btn-small" data-action="delete-record" data-view="categories" data-id="${cat.id}"><i class="fa-solid fa-trash"></i> Xóa</button>
            </div>
          </div>
        </article>
      `).join('')}
    </div>
  `;
}



function renderReviewsGrid(records) {
  const list = Array.isArray(records?.reviews) ? records.reviews : records;
  if (!list || list.length === 0) {
    return `<div class="empty-state"><strong>Chưa có phản hồi đánh giá nào</strong></div>`;
  }

  const total = list.length;
  const avgRating = total > 0 ? (list.reduce((acc, r) => acc + (Number(r.rating) || 0), 0) / total).toFixed(1) : '5.0';

  return `
    <div class="reviews-hero-widget">
      <div class="reviews-score-box">
        <div class="reviews-score-big">${avgRating}</div>
        <div>
          <div class="reviews-stars-display">${'★'.repeat(Math.round(Number(avgRating)))}</div>
          <div style="font-weight:600; opacity:0.9; margin-top:0.2rem">Dựa trên ${formatNumber(total)} phản hồi từ khách hàng</div>
        </div>
      </div>
      <div style="text-align:right">
        <span class="badge-inline" style="background:rgba(255,255,255,0.2); color:white">Hệ thống đánh giá món ăn</span>
      </div>
    </div>

    <div class="reviews-grid">
      ${list.map(rev => {
        const name = rev.user?.fullName || rev.phone || 'Khách ẩn danh';
        const initials = userInitials({ fullName: name });
        const ratingStars = '★'.repeat(Number(rev.rating) || 5);
        const isHidden = String(rev.status || 'VISIBLE').toUpperCase() === 'HIDDEN';

        return `
          <article class="review-card" style="display:flex; flex-direction:column; height:100%; ${isHidden ? 'opacity:0.68; border-style:dashed' : ''}">
            <div class="review-card-head">
              <div class="reviewer-info">
                <div class="reviewer-avatar">${initials}</div>
                <div>
                  <div style="font-weight:700">${escapeHtml(name)}</div>
                  <div class="review-stars">${ratingStars}</div>
                </div>
              </div>
              <div style="text-align:right">
                ${statusChip(isHidden ? 'BLOCKED' : 'SUCCESS', isHidden ? 'Đang ẩn' : 'Hiển thị')}
                <div class="muted" style="font-size:0.75rem; margin-top:0.2rem">${formatDateTime(rev.created_at || rev.createdAt)}</div>
              </div>
            </div>

            ${rev.dish_name ? `<span class="review-dish-tag"><i class="fa-solid fa-bowl-food"></i> ${escapeHtml(rev.dish_name)}</span>` : ''}

            <div class="review-content-box">
              "${escapeHtml(rev.content || 'Khách hàng không để lại lời nhắn.')}"
            </div>

            ${rev.reply ? `
              <div style="background:#eff6ff; border-left:3px solid #2563eb; padding:0.75rem 0.9rem; border-radius:10px; font-size:0.84rem; color:#1e293b; margin-bottom:0.75rem">
                <div style="font-weight:800; color:#1d4ed8; font-size:0.78rem; margin-bottom:0.2rem">
                  <i class="fa-solid fa-reply"></i> Phản hồi từ Nhà hàng FutureSushi:
                </div>
                <div>${escapeHtml(rev.reply)}</div>
              </div>
            ` : ''}

            <div class="row-actions" style="margin-top:auto; justify-content:flex-end; gap:0.4rem; flex-wrap:wrap">
              <button class="btn btn-primary btn-small" data-action="reply-review" data-id="${rev.id}" data-reply="${escapeHtml(rev.reply || '')}">
                <i class="fa-solid fa-reply"></i> ${rev.reply ? 'Sửa phản hồi' : 'Phản hồi'}
              </button>
              <button class="btn btn-secondary btn-small" data-action="toggle-review-status" data-id="${rev.id}" data-status="${isHidden ? 'VISIBLE' : 'HIDDEN'}">
                <i class="fa-solid ${isHidden ? 'fa-eye' : 'fa-eye-slash'}"></i> ${isHidden ? 'Hiện lại' : 'Ẩn'}
              </button>
              <button class="btn btn-danger btn-small" data-action="delete-record" data-view="reviews" data-id="${rev.id}">
                <i class="fa-solid fa-trash"></i> Xóa
              </button>
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;
}

function renderDataTable(view, records) {
  if (records?.__error) {
    return `<div class="error-state"><strong>Lỗi tải dữ liệu</strong><p>${escapeHtml(records.__error)}</p></div>`;
  }

  if (!records || records.length === 0) {
    return `<div class="empty-state"><strong>Chưa có dữ liệu</strong><p>Không có bản ghi nào cho mục này.</p></div>`;
  }

  if (view === 'reviews') {
    return renderReviewsTable(records);
  }

  if (view === 'orders') {
    return renderOrdersTable(records);
  }

  if (view === 'users') {
    return renderUsersTable(records);
  }

  if (view === 'payments') {
    return renderPaymentsTable(records);
  }

  const columns = ENTITY_CONFIGS[view].columns;
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            ${columns.map(column => `<th>${escapeHtml(column.label)}</th>`).join('')}
            <th>Thao tác</th>
          </tr>
        </thead>
        <tbody>
          ${records.map(record => renderEntityRow(view, record)).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderUsersTable(records) {
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th><i class="fa-solid fa-user" style="color:#3b82f6"></i> Thành viên</th>
            <th><i class="fa-solid fa-phone" style="color:#64748b"></i> Số điện thoại</th>
            <th><i class="fa-solid fa-user-shield" style="color:#8b5cf6"></i> Vai trò</th>
            <th><i class="fa-solid fa-shield-halved" style="color:#10b981"></i> Trạng thái</th>
            <th style="text-align:right">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          ${records.map(user => {
            const initials = userInitials(user);
            const role = String(user.role || 'CUSTOMER').toUpperCase();
            const isBlocked = String(user.status || 'ACTIVE').toUpperCase() === 'BLOCKED';

            return `
              <tr>
                <td>
                  <div style="display:flex; align-items:center; gap:0.75rem">
                    <div class="user-card-avatar" style="width:40px; height:40px; font-size:0.92rem; border-radius:12px; box-shadow:0 2px 6px rgba(0,0,0,0.06)">
                      ${user.avatar ? `<img src="${escapeHtml(user.avatar)}" alt="${escapeHtml(user.fullName)}" />` : initials}
                    </div>
                    <div>
                      <strong style="display:block; font-size:0.95rem; color:#0f172a">${escapeHtml(user.fullName || 'Người dùng')}</strong>
                      <small style="color:#64748b">@${escapeHtml(user.username || 'user')}</small>
                    </div>
                  </div>
                </td>
                <td><i class="fa-solid fa-phone" style="font-size:0.78rem; color:#94a3b8; margin-right:0.3rem"></i> ${escapeHtml(user.phone || '-')}</td>
                <td>${statusChip(role, role)}</td>
                <td>${statusChip(isBlocked ? 'blocked' : 'active', isBlocked ? 'Bị khóa' : 'Hoạt động')}</td>
                <td style="text-align:right">
                  <div class="row-actions" style="justify-content:flex-end">
                    <button class="btn btn-ghost btn-small" data-action="view-user-detail" data-id="${user.id}"><i class="fa-solid fa-eye"></i> Chi tiết</button>
                    <button class="btn btn-secondary btn-small" data-action="edit-record" data-view="users" data-id="${user.id}" title="Sửa"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn btn-danger btn-small" data-action="delete-record" data-view="users" data-id="${user.id}" title="Xóa"><i class="fa-solid fa-trash"></i></button>
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderPaymentsTable(records) {
  const list = Array.isArray(records) ? records : [];
  if (list.length === 0) {
    return `<div class="empty-state"><strong>Chưa có dữ liệu thanh toán</strong></div>`;
  }

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th><i class="fa-solid fa-hashtag" style="color:#3b82f6"></i> Mã GD System</th>
            <th><i class="fa-solid fa-qrcode" style="color:#0284c7"></i> Mã PayOS</th>
            <th><i class="fa-solid fa-receipt" style="color:#2563eb"></i> Mã đơn</th>
            <th><i class="fa-solid fa-user" style="color:#64748b"></i> Khách hàng</th>
            <th><i class="fa-solid fa-money-bill-wave" style="color:#16a34a"></i> Số tiền</th>
            <th><i class="fa-solid fa-wallet" style="color:#8b5cf6"></i> Phương thức</th>
            <th><i class="fa-solid fa-shield-halved" style="color:#10b981"></i> Trạng thái</th>
            <th><i class="fa-regular fa-clock" style="color:#64748b"></i> Thời gian</th>
            <th style="text-align:right">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(payment => {
            const order = payment.Order || {};
            const customerName = order.User?.fullName || (order.user_id ? `Khách #${order.user_id}` : 'Khách vãng lai');
            const rawMethod = String(payment.paymentMethod || 'CASH').toUpperCase();
            const rawStatus = String(payment.status || 'SUCCESS').toUpperCase();
            
            const category = classifyPaymentMethod(payment);
            const payosCode = category === 'CASH' ? null : extractPayOSCode(payment);

            let methodBadgeHtml = '';
            if (category === 'PAYOS') {
              methodBadgeHtml = `<span class="badge-inline" style="background:linear-gradient(135deg, #0284c7, #2563eb); color:#fff; font-weight:800"><i class="fa-solid fa-qrcode"></i> PayOS / VietQR</span>`;
            } else if (category === 'QR_TRANSFER') {
              methodBadgeHtml = `<span class="badge-inline" style="background:linear-gradient(135deg, #0d9488, #059669); color:#fff; font-weight:800"><i class="fa-solid fa-building-columns"></i> Chuyển khoản / QR</span>`;
            } else {
              methodBadgeHtml = `<span class="badge-inline" style="background:linear-gradient(135deg, #16a34a, #15803d); color:#fff; font-weight:800"><i class="fa-solid fa-money-bill-wave"></i> Tiền mặt</span>`;
            }

            return `
              <tr>
                <td><strong style="font-family:monospace; font-size:0.88rem; color:#0f172a">${escapeHtml(payment.transactionCode || `PAY-${payment.id}`)}</strong></td>
                <td>${payosCode ? `<span class="badge-inline" style="background:#e0f2fe; color:#0284c7; font-weight:800; font-family:monospace"><i class="fa-solid fa-qrcode"></i> #${payosCode}</span>` : '<span class="muted">-</span>'}</td>
                <td><span class="badge-inline" style="background:#eff6ff; color:#1d4ed8; font-weight:800">#${order.id || payment.order_id || '-'}</span></td>
                <td><strong>${escapeHtml(customerName)}</strong></td>
                <td><strong style="color:#15803d; font-size:0.95rem">${formatCurrency(payment.amount)}</strong></td>
                <td>${methodBadgeHtml}</td>
                <td>${statusChip(rawStatus === 'SUCCESS' ? 'SUCCESS' : 'FAILED', rawStatus === 'SUCCESS' ? 'Thành công' : 'Thất bại')}</td>
                <td><span style="font-size:0.82rem; color:#475569">${formatDateTime(payment.paidAt || payment.created_at)}</span></td>
                <td style="text-align:right">
                  <div class="row-actions" style="justify-content:flex-end">
                    <button class="btn btn-ghost btn-small" data-action="toggle-payment-detail" data-id="${payment.id}" title="Xem chi tiết món"><i class="fa-solid fa-eye"></i> Chi tiết</button>
                    <button class="btn btn-danger btn-small" data-action="delete-record" data-view="payments" data-id="${payment.id}" title="Xóa"><i class="fa-solid fa-trash"></i></button>
                  </div>
                </td>
              </tr>
              <tr class="hidden" data-payment-detail="${payment.id}">
                <td colspan="9" style="background:#f8fafc; padding:0.85rem 1.25rem">
                  <div style="font-size:0.82rem; font-weight:800; color:#1e293b; margin-bottom:0.4rem">Món ăn trong hóa đơn:</div>
                  <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:0.5rem">
                    ${(order.OrderItems || []).map(item => `
                      <div style="background:#fff; border:1px solid #e2e8f0; padding:0.4rem 0.6rem; border-radius:8px; display:flex; justify-content:space-between; font-size:0.8rem">
                        <span>${escapeHtml(item.Product?.name || `#${item.product_id}`)} <strong>x${item.quantity}</strong></span>
                        <strong>${formatCurrency(item.totalPrice || 0)}</strong>
                      </div>
                    `).join('') || '<div class="muted">Không có chi tiết sản phẩm</div>'}
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderEntityRow(view, record) {
  const config = ENTITY_CONFIGS[view];
  const cells = config.columns.map(column => `<td>${column.render(record)}</td>`).join('');
  return `
    <tr>
      ${cells}
      <td>
        <div class="row-actions">
          ${config.allowEdit ? `<button class="btn btn-secondary btn-small" data-action="edit-record" data-view="${view}" data-id="${record.id}">Sửa</button>` : ''}
          ${config.allowDelete ? `<button class="btn btn-danger btn-small" data-action="delete-record" data-view="${view}" data-id="${record.id}">Xóa</button>` : ''}
          ${renderCustomRowActions(view, record)}
        </div>
      </td>
    </tr>
  `;
}

function renderCustomRowActions(view, record) {
  if (view === 'tables') {
    return `
      <select class="inline-input" style="width:auto" data-action="table-status-select" data-id="${record.id}">
        ${['AVAILABLE', 'BOOKED', 'OCCUPIED', 'CLEANING'].map(status => `<option value="${status}" ${String(record.status).toUpperCase() === status ? 'selected' : ''}>${status}</option>`).join('')}
      </select>
      <button class="btn btn-secondary btn-small" data-action="save-table-status" data-id="${record.id}">Cập nhật</button>
    `;
  }

  if (view === 'reservations') {
    return `
      <button class="btn btn-secondary btn-small" data-action="reservation-checkin" data-id="${record.id}">Check-in</button>
      <button class="btn btn-ghost btn-small" data-action="reservation-cancel" data-id="${record.id}">Hủy</button>
    `;
  }

  if (view === 'products') {
    return `<span class="badge-inline">#${record.id}</span>`;
  }

  return '';
}

function renderOrdersTable(records) {
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th><i class="fa-solid fa-receipt" style="color:#2563eb"></i> Mã đơn</th>
            <th><i class="fa-solid fa-user" style="color:#64748b"></i> Khách</th>
            <th><i class="fa-solid fa-chair" style="color:#004ac6"></i> Bàn</th>
            <th><i class="fa-solid fa-money-bill-wave" style="color:#16a34a"></i> Tổng tiền</th>
            <th><i class="fa-solid fa-credit-card" style="color:#8b5cf6"></i> Thanh toán</th>
            <th><i class="fa-solid fa-clock-rotate-left" style="color:#f59e0b"></i> Trạng thái</th>
            <th style="text-align:right">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          ${records.map(record => {
            const tInfo = getOrderTableInfo(record, state.data.tables);
            const customerName = record.User?.fullName || record.user_id ? (record.User?.fullName || `#${record.user_id}`) : 'Khách vãng lai';
            return `
            <tr>
              <td><strong style="color:#0f172a; font-family:monospace; font-size:0.9rem">#${record.id}</strong></td>
              <td><strong>${escapeHtml(customerName)}</strong></td>
              <td><span class="badge-inline" style="background:#e0f2fe; color:#004ac6; font-weight:800"><i class="fa-solid ${tInfo.isTakeaway ? 'fa-bag-shopping' : 'fa-chair'}"></i> ${tInfo.label}</span></td>
              <td><strong style="color:#15803d; font-size:0.95rem">${formatCurrency(record.finalPrice ?? record.totalPrice)}</strong></td>
              <td>${statusChip(paymentStatusClass(record.paymentStatus), record.paymentStatus)}</td>
              <td>
                <select class="inline-input" style="width:auto; font-weight:700" data-action="order-status-select" data-id="${record.id}">
                  ${['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'].map(status => `<option value="${status}" ${String(record.status).toUpperCase() === status ? 'selected' : ''}>${status}</option>`).join('')}
                </select>
              </td>
              <td style="text-align:right">
                <div class="row-actions" style="justify-content:flex-end">
                  <button class="btn btn-secondary btn-small" data-action="save-order-status" data-id="${record.id}">Lưu</button>
                  <button class="btn btn-primary btn-small" data-action="open-admin-checkout" data-id="${record.id}" data-table="${tInfo.tableNumber || ''}" data-customer="${escapeHtml(customerName)}" data-amount="${record.finalPrice ?? record.totalPrice}" data-items="${(record.OrderItems || []).length}" data-status="${String(record.status || 'PENDING').toUpperCase()}">Thanh toán</button>
                  <button class="btn btn-danger btn-small" data-action="delete-record" data-view="orders" data-id="${record.id}">Xóa</button>
                  <button class="btn btn-ghost btn-small" data-action="toggle-order-detail" data-id="${record.id}">Chi tiết</button>
                </div>
              </td>
            </tr>
            <tr class="hidden" data-order-detail="${record.id}">
              <td colspan="7" style="background:#f8fafc">
                <div class="mini-card" style="margin:0">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem; padding-bottom:0.4rem; border-bottom:1px dashed #cbd5e1">
                    <h4 class="mini-card-title" style="margin:0">Chi tiết đơn #${record.id}</h4>
                    <span class="badge-inline" style="background:#e0f2fe; color:#004ac6; font-weight:800"><i class="fa-solid ${tInfo.isTakeaway ? 'fa-bag-shopping' : 'fa-chair'}"></i> ${tInfo.label}</span>
                  </div>
                  <p class="mini-card-copy">${escapeHtml(record.note || 'Không có ghi chú')}</p>
                  <div class="info-list" style="margin-top:0.8rem">
                    ${(record.OrderItems || []).map(item => `
                      <div class="info-row">
                        <strong>${escapeHtml(item.Product?.name || `#${item.product_id}`)} x${item.quantity}</strong>
                        <span>${formatCurrency(item.totalPrice || 0)}</span>
                      </div>
                    `).join('')}
                  </div>
                </div>
              </td>
            </tr>
          `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderReviewsTable(records) {
  const list = Array.isArray(records?.reviews) ? records.reviews : records;
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th><i class="fa-solid fa-user" style="color:#3b82f6"></i> Người đánh giá</th>
            <th><i class="fa-solid fa-bowl-food" style="color:#f59e0b"></i> Món ăn</th>
            <th><i class="fa-solid fa-comment" style="color:#64748b"></i> Nội dung đánh giá</th>
            <th><i class="fa-solid fa-reply" style="color:#2563eb"></i> Phản hồi Nhà hàng</th>
            <th><i class="fa-solid fa-star" style="color:#eab308"></i> Số sao</th>
            <th><i class="fa-regular fa-clock" style="color:#64748b"></i> Ngày tạo</th>
            <th style="text-align:right">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(record => {
            const isHidden = String(record.status || 'VISIBLE').toUpperCase() === 'HIDDEN';
            return `
            <tr>
              <td><strong>${escapeHtml(record.user?.fullName || record.phone || 'Khách vãng lai')}</strong></td>
              <td>${record.dish_name ? `<span class="review-dish-tag"><i class="fa-solid fa-bowl-food"></i> ${escapeHtml(record.dish_name)}</span>` : '-'}</td>
              <td><span style="color:#334155; font-style:italic">"${escapeHtml(record.content || 'Khách không để lại nhận xét.')}"</span></td>
              <td>${record.reply ? `<span style="color:#1d4ed8; font-weight:600">${escapeHtml(record.reply)}</span>` : '<span class="muted">Chưa phản hồi</span>'}</td>
              <td><span style="color:#eab308; font-weight:800">${'★'.repeat(record.rating || 0)}</span></td>
              <td><span style="font-size:0.82rem; color:#64748b">${escapeHtml(formatDateTime(record.created_at || record.createdAt))}</span></td>
              <td style="text-align:right">
                <div class="row-actions" style="justify-content:flex-end">
                  <button class="btn btn-primary btn-small" data-action="reply-review" data-id="${record.id}" data-reply="${escapeHtml(record.reply || '')}"><i class="fa-solid fa-reply"></i> Phản hồi</button>
                  <button class="btn btn-secondary btn-small" data-action="toggle-review-status" data-id="${record.id}" data-status="${isHidden ? 'VISIBLE' : 'HIDDEN'}">${isHidden ? 'Hiện' : 'Ẩn'}</button>
                  <button class="btn btn-danger btn-small" data-action="delete-record" data-view="reviews" data-id="${record.id}"><i class="fa-solid fa-trash"></i> Xóa</button>
                </div>
              </td>
            </tr>
          `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderModal() {
  if (!state.modal) return '';
  if (state.modal.kind === 'generic-form') {
    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card" data-action="stop-propagation">
          <div class="modal-head">
            <div>
              <h3 class="modal-title">${escapeHtml(state.modal.title)}</h3>
              <div class="subtle">${escapeHtml(state.modal.subtitle || '')}</div>
            </div>
            <button class="btn btn-ghost btn-small" data-action="close-modal">Đóng</button>
          </div>
          <form class="modal-body" data-form="entity" data-view="${state.modal.view}" data-mode="${state.modal.mode}" data-id="${state.modal.record?.id || ''}">
            ${renderEntityFields(state.modal.view, state.modal.record)}
            <div class="modal-actions">
              <button type="submit" class="btn btn-primary">${state.modal.mode === 'edit' ? 'Lưu thay đổi' : 'Tạo mới'}</button>
              <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  if (state.modal.kind === 'user-detail') {
    return renderUserDetailModal(state.modal.record);
  }

  if (state.modal.kind === 'order-form') {
    return renderOrderModal();
  }

  if (state.modal.kind === 'reservation-form') {
    return renderReservationModal();
  }

  if (state.modal.kind === 'bulk-tables') {
    return renderTableBulkModal();
  }

  if (state.modal.kind === 'table-qr') {
    return renderTableQrModal(state.modal.record);
  }

  if (state.modal.kind === 'order-detail') {
    return renderOrderDetailModal(state.modal.record);
  }

  if (state.modal.kind === 'notifications') {
    return renderNotificationsModal();
  }

  if (state.modal.kind === 'contacts') {
    return renderContactsModal();
  }

  if (state.modal.kind === 'edit-ingredient') {
    return renderEditIngredientModal(state.modal.record);
  }

  if (state.modal.kind === 'edit-batch') {
    return renderEditBatchModal(state.modal.record);
  }

  return '';
}

function renderNotificationsModal() {
  const contacts = Array.isArray(state.data.contacts) ? state.data.contacts : [];
  const unreadContacts = contacts.filter(c => !c.isRead);
  const pendingOrders = asList(state.data.orders).filter(o =>
    String(o.status).toUpperCase() === 'PENDING' ||
    asList(o.OrderItems).some(i => String(i.status).toUpperCase() === 'PENDING_APPROVAL')
  );
  const pendingRes = asList(state.data.reservations).filter(r => String(r.status).toUpperCase() === 'PENDING');
  const lowProducts = asList(state.data.products).filter(p => Number(p.stock ?? 0) <= 5 || p.isAvailable === false);

  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-card" style="max-width:680px; max-height:86vh; overflow-y:auto" data-action="stop-propagation">
        <div class="modal-head">
          <div>
            <h3 class="modal-title"><i class="fa-solid fa-bell" style="color:#2563eb; margin-right:0.4rem"></i>Trung tâm Thông báo & Góp ý</h3>
            <div class="subtle">Theo dõi liên hệ khách hàng, đơn chờ duyệt, đặt bàn mới & cảnh báo tồn kho</div>
          </div>
          <button type="button" class="btn btn-ghost btn-small" data-action="close-modal"><i class="fa-solid fa-xmark"></i> Đóng</button>
        </div>

        <div class="modal-body" style="display:grid; gap:1rem">
          <!-- 1. Góp ý / Liên hệ khách hàng -->
          <div style="background:#f8fafc; border:1px solid #dbeafe; border-radius:14px; padding:0.95rem">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.65rem">
              <strong style="color:#1e40af; font-size:0.92rem"><i class="fa-solid fa-envelope-open-text"></i> Góp ý & Liên hệ khách hàng (${unreadContacts.length} chưa đọc / ${contacts.length} tổng)</strong>
              <div style="display:flex; gap:0.4rem">
                <button type="button" class="btn btn-secondary btn-small" data-action="open-contacts-modal" style="font-weight:700">Xem tất cả hộp thư</button>
                ${unreadContacts.length ? `<button type="button" class="btn btn-primary btn-small" data-action="dismiss-all-contacts" style="font-weight:700">Đọc tất cả</button>` : ''}
              </div>
            </div>
            ${contacts.length ? contacts.slice(0, 5).map(c => `
              <div style="background:${c.isRead ? '#ffffff' : '#eff6ff'}; border:1px solid ${c.isRead ? '#e2e8f0' : '#93c5fd'}; border-radius:12px; padding:0.75rem 0.9rem; margin-bottom:0.55rem">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; flex-wrap:wrap">
                  <strong style="color:#0f172a; font-size:0.86rem">${escapeHtml(c.title || 'Liên hệ khách hàng')}</strong>
                  <span style="font-size:0.74rem; color:#64748b">${formatDateTime(c.createdAt || c.created_at)}</span>
                </div>
                <div style="margin-top:0.4rem; font-size:0.83rem; color:#334155; white-space:pre-line; line-height:1.5">${escapeHtml(c.content || '')}</div>
                ${!c.isRead ? `
                  <div style="margin-top:0.5rem; display:flex; justify-content:flex-end">
                    <button type="button" class="btn btn-primary btn-small" data-action="dismiss-contact-noti" data-id="${c.id}" style="font-size:0.76rem; padding:0.3rem 0.65rem"><i class="fa-solid fa-check"></i> Đánh dấu đã đọc</button>
                  </div>
                ` : `<div style="margin-top:0.35rem; text-align:right; font-size:0.74rem; color:#16a34a; font-weight:700"><i class="fa-solid fa-check-double"></i> Đã đọc</div>`}
              </div>
            `).join('') : '<div class="muted" style="font-size:0.84rem">Chưa có tin nhắn liên hệ nào từ khách hàng.</div>'}
          </div>

          <!-- 2. Đơn hàng & Đặt bàn đang chờ -->
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem">
            <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:14px; padding:0.85rem">
              <strong style="color:#92400e; font-size:0.86rem; display:block; margin-bottom:0.35rem"><i class="fa-solid fa-receipt"></i> Đơn chờ xử lý (${pendingOrders.length})</strong>
              <div style="font-size:0.8rem; color:#78350f; margin-bottom:0.55rem">
                ${pendingOrders.length ? pendingOrders.slice(0, 4).map(o => `• Đơn #${o.id} (${formatCurrency(o.finalPrice || o.totalPrice)})`).join('<br>') : 'Không có đơn chờ.'}
              </div>
              <button type="button" class="btn btn-secondary btn-small" data-action="noti-goto-view" data-view="orders" style="width:100%; font-weight:700">Mở Quản lý đơn hàng</button>
            </div>
            <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:14px; padding:0.85rem">
              <strong style="color:#166534; font-size:0.86rem; display:block; margin-bottom:0.35rem"><i class="fa-solid fa-calendar-check"></i> Đặt bàn chờ duyệt (${pendingRes.length})</strong>
              <div style="font-size:0.8rem; color:#14532d; margin-bottom:0.55rem">
                ${pendingRes.length ? pendingRes.slice(0, 4).map(r => `• #${r.id} ${escapeHtml(r.guestName || 'Khách')} (${r.numberOfGuests}p)`).join('<br>') : 'Không có lịch đặt chờ duyệt.'}
              </div>
              <button type="button" class="btn btn-secondary btn-small" data-action="noti-goto-view" data-view="reservations" style="width:100%; font-weight:700">Mở Quản lý đặt bàn</button>
            </div>
          </div>

          <!-- 3. Cảnh báo tồn kho -->
          <div style="background:${lowProducts.length ? '#fef2f2' : '#f8fafc'}; border:1px solid ${lowProducts.length ? '#fecaca' : '#e2e8f0'}; border-radius:14px; padding:0.85rem">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.4rem">
              <strong style="color:${lowProducts.length ? '#991b1b' : '#334155'}; font-size:0.86rem"><i class="fa-solid fa-boxes-stacked"></i> Cảnh báo tồn kho món (${lowProducts.length})</strong>
              <button type="button" class="btn btn-secondary btn-small" data-action="noti-goto-view" data-view="inventory" style="font-weight:700">Mở Quản lý Kho</button>
            </div>
            <div style="font-size:0.82rem; color:#7f1d1d">
              ${lowProducts.length ? lowProducts.map(p => `<span class="badge-inline" style="background:#fee2e2; color:#dc2626; margin:2px">${escapeHtml(p.name)}: ${Number(p.stock ?? 0)} suất</span>`).join('') : '<span style="color:#15803d">✅ Tất cả món đều đủ tồn kho phục vụ.</span>'}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderContactsModal() {
  const contacts = Array.isArray(state.data.contacts) ? state.data.contacts : [];
  const unreadCount = contacts.filter(c => !c.isRead).length;

  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-card" style="max-width:720px; max-height:86vh; overflow-y:auto" data-action="stop-propagation">
        <div class="modal-head">
          <div>
            <h3 class="modal-title"><i class="fa-solid fa-envelope-open-text" style="color:#2563eb; margin-right:0.4rem"></i>Hộp thư Liên hệ & Góp ý Khách hàng (${contacts.length})</h3>
            <div class="subtle">Chưa đọc: <strong>${unreadCount}</strong> • Hiển thị đầy đủ nội dung góp ý, SĐT và Email khách hàng</div>
          </div>
          <div style="display:flex; gap:0.4rem; align-items:center">
            ${unreadCount > 0 ? `<button type="button" class="btn btn-primary btn-small" data-action="dismiss-all-contacts" style="font-weight:700"><i class="fa-solid fa-check-double"></i> Đọc tất cả</button>` : ''}
            <button type="button" class="btn btn-ghost btn-small" data-action="close-modal"><i class="fa-solid fa-xmark"></i> Đóng</button>
          </div>
        </div>
        <div class="modal-body" style="display:grid; gap:0.8rem">
          ${contacts.length ? contacts.map(c => `
            <article style="background:${c.isRead ? '#ffffff' : '#eff6ff'}; border:1.5px solid ${c.isRead ? '#e2e8f0' : '#60a5fa'}; border-radius:14px; padding:1rem; display:grid; gap:0.5rem">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.6rem; flex-wrap:wrap">
                <div>
                  <strong style="color:#0f172a; font-size:0.95rem">${escapeHtml(c.title || 'Liên hệ từ khách hàng')}</strong>
                  <div style="font-size:0.78rem; color:#64748b; margin-top:2px"><i class="fa-regular fa-clock"></i> ${formatDateTime(c.createdAt || c.created_at)}</div>
                </div>
                <span class="badge-inline" style="background:${c.isRead ? '#dcfce7' : '#dbeafe'}; color:${c.isRead ? '#15803d' : '#1d4ed8'}; font-weight:800">
                  ${c.isRead ? '✓ Đã đọc' : '● Mới'}
                </span>
              </div>
              <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:0.75rem 0.9rem; font-size:0.88rem; color:#1e293b; white-space:pre-line; line-height:1.6">${escapeHtml(c.content || 'Không có nội dung')}</div>
              ${!c.isRead ? `
                <div style="display:flex; justify-content:flex-end">
                  <button type="button" class="btn btn-primary btn-small" data-action="dismiss-contact-noti" data-id="${c.id}" style="font-weight:700">
                    <i class="fa-solid fa-check"></i> Đánh dấu đã đọc
                  </button>
                </div>
              ` : ''}
            </article>
          `).join('') : `<div class="empty-state"><strong>Chưa có góp ý / liên hệ nào từ khách hàng</strong></div>`}
        </div>
      </div>
    </div>
  `;
}

function renderEditIngredientModal(ing) {
  if (!ing) return '';
  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-card" style="max-width:520px" data-action="stop-propagation">
        <div class="modal-head">
          <div>
            <h3 class="modal-title"><i class="fa-solid fa-pen-to-square" style="color:#2563eb; margin-right:0.4rem"></i>Chỉnh sửa Nguyên liệu #${ing.id}</h3>
            <div class="subtle">Thay đổi sẽ tự động tính lại Số suất tối đa & Giá vốn (COGS) các món liên quan</div>
          </div>
          <button type="button" class="btn btn-ghost btn-small" data-action="close-modal">Đóng</button>
        </div>
        <form class="modal-body" data-form="erp-ingredient-edit" data-id="${ing.id}" style="display:grid; gap:0.85rem">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem">
            <div class="field" style="margin:0">
              <label>Mã Barcode</label>
              <input type="text" name="barcode" value="${escapeHtml(ing.barcode || '')}" required />
            </div>
            <div class="field" style="margin:0">
              <label>Đơn vị tính</label>
              <input type="text" name="unit" value="${escapeHtml(ing.unit || 'gram')}" required />
            </div>
          </div>
          <div class="field" style="margin:0">
            <label>Tên nguyên liệu</label>
            <input type="text" name="name" value="${escapeHtml(ing.name || '')}" required />
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:0.75rem">
            <div class="field" style="margin:0">
              <label>Tổng tồn kho</label>
              <input type="number" name="totalQuantity" min="0" step="0.01" value="${Number(ing.totalQuantity || 0)}" required />
            </div>
            <div class="field" style="margin:0">
              <label>Giá vốn / ĐV (₫)</label>
              <input type="number" name="costPerUnit" min="0" step="0.01" value="${Number(ing.costPerUnit || 0)}" required />
            </div>
            <div class="field" style="margin:0">
              <label>Ngưỡng cảnh báo</label>
              <input type="number" name="minThreshold" min="0" step="0.01" value="${Number(ing.minThreshold || 0)}" required />
            </div>
          </div>
          <div class="modal-actions">
            <button type="submit" class="btn btn-primary"><i class="fa-solid fa-floppy-disk"></i> Lưu thay đổi</button>
            <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderEditBatchModal(batch) {
  if (!batch) return '';
  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-card" style="max-width:480px" data-action="stop-propagation">
        <div class="modal-head">
          <div>
            <h3 class="modal-title"><i class="fa-solid fa-boxes-packing" style="color:#7c3aed; margin-right:0.4rem"></i>Chỉnh sửa Lô FEFO #${batch.id}</h3>
            <div class="subtle">Tổng tồn nguyên liệu cha sẽ tự cộng lại từ các lô FEFO</div>
          </div>
          <button type="button" class="btn btn-ghost btn-small" data-action="close-modal">Đóng</button>
        </div>
        <form class="modal-body" data-form="erp-batch-edit" data-id="${batch.id}" style="display:grid; gap:0.85rem">
          <div class="field" style="margin:0">
            <label>Mã lô hàng (Batch Code)</label>
            <input type="text" name="batchCode" value="${escapeHtml(batch.batchCode || '')}" required />
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem">
            <div class="field" style="margin:0">
              <label>Số lượng còn lại</label>
              <input type="number" name="quantityRemaining" min="0" step="0.01" value="${Number(batch.quantityRemaining || 0)}" required />
            </div>
            <div class="field" style="margin:0">
              <label>Giá vốn lô (₫/đơn vị)</label>
              <input type="number" name="unitCost" min="0" step="0.01" value="${Number(batch.unitCost || 0)}" required />
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem">
            <div class="field" style="margin:0">
              <label>Ngày sản xuất (MFG)</label>
              <input type="date" name="mfgDate" value="${escapeHtml(batch.mfgDate || '')}" required />
            </div>
            <div class="field" style="margin:0">
              <label>Hạn sử dụng (EXP)</label>
              <input type="date" name="expDate" value="${escapeHtml(batch.expDate || '')}" required />
            </div>
          </div>
          <div class="modal-actions">
            <button type="submit" class="btn btn-primary"><i class="fa-solid fa-floppy-disk"></i> Lưu lô hàng</button>
            <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderOrderDetailModal(order) {
  if (!order) return '';
  const tInfo = getOrderTableInfo(order, state.data.tables || []);
  const customerName = order.User?.fullName || (order.user_id ? `Thành viên #${order.user_id}` : 'Khách vãng lai');
  const items = order.OrderItems || [];
  const itemStatusMap = {
    PENDING_APPROVAL: { text: 'Chờ duyệt chuyển Bếp', bg: '#fef3c7', fg: '#b45309' },
    WAITING: { text: 'Chờ bếp nấu', bg: '#e0f2fe', fg: '#0369a1' },
    COOKING: { text: 'Đang nấu', bg: '#ffe4e6', fg: '#be123c' },
    DONE: { text: 'Đã xong • Chờ bưng', bg: '#dcfce7', fg: '#15803d' },
    SERVED: { text: 'Đã phục vụ', bg: '#f1f5f9', fg: '#475569' },
    CANCELLED: { text: 'Đã hủy', bg: '#fee2e2', fg: '#dc2626' }
  };

  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-card" data-action="stop-propagation" style="max-width:600px">
        <div class="modal-head">
          <div>
            <h3 class="modal-title"><i class="fa-solid fa-receipt text-accent" style="margin-right:0.4rem"></i>Chi tiết Đơn hàng #${order.id}</h3>
            <div class="subtle">${escapeHtml(tInfo.label)} • Khách: <strong>${escapeHtml(customerName)}</strong> • ${formatDateTime(order.created_at || order.createdAt)}</div>
          </div>
          <button type="button" class="btn btn-ghost btn-small" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="modal-body" style="display:grid; gap:0.9rem; padding:1rem 0">
          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.5rem; padding:0.75rem 1rem; border-radius:12px; background:#f8fafc; border:1px solid #e2e8f0; font-size:0.86rem">
            <span>Trạng thái đơn: <strong>${escapeHtml(order.status)}</strong></span>
            <span>Thanh toán: <strong style="color:${order.paymentStatus === 'PAID' ? '#15803d' : '#d97706'}">${order.paymentStatus === 'PAID' ? 'Đã thanh toán' : 'Chưa thanh toán'}</strong></span>
            ${order.voucherCode ? `<span>Voucher: <strong style="color:#7c3aed">${escapeHtml(order.voucherCode)}</strong></span>` : ''}
          </div>
          <div style="display:grid; gap:0.5rem; max-height:300px; overflow-y:auto">
            ${items.map(it => {
              const st = itemStatusMap[String(it.status || 'WAITING').toUpperCase()] || itemStatusMap.WAITING;
              return `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; padding:0.65rem 0.85rem; border:1px solid #e2e8f0; border-radius:12px; background:#fff">
                  <div>
                    <div style="font-weight:700; color:#0f172a">
                      <span class="badge-inline" style="background:#f1f5f9; color:#334155; font-size:0.72rem; margin-right:4px">Lượt ${Number(it.roundNumber || 1)}</span>
                      ${escapeHtml(it.Product?.name || `Món #${it.product_id}`)} × ${it.quantity}
                    </div>
                    ${it.note ? `<div style="font-size:0.76rem; color:#d97706; margin-top:2px">📝 ${escapeHtml(it.note)}</div>` : ''}
                  </div>
                  <div style="text-align:right; flex-shrink:0">
                    <div style="font-weight:800; color:#004ac6">${formatCurrency(it.totalPrice || 0)}</div>
                    <span class="badge-inline" style="background:${st.bg}; color:${st.fg}; font-size:0.7rem; font-weight:700">${st.text}</span>
                  </div>
                </div>
              `;
            }).join('') || '<div class="muted">Đơn chưa có chi tiết món ăn.</div>'}
          </div>
          ${order.note ? `<div style="padding:0.6rem 0.85rem; border-radius:10px; background:#fffbeb; border:1px solid #fde68a; font-size:0.83rem; color:#92400e"><strong>📝 Ghi chú:</strong> ${escapeHtml(order.note)}</div>` : ''}
          <div style="padding:0.85rem 1rem; border-radius:12px; background:#f8fafc; border:1px solid #cbd5e1; display:grid; gap:0.35rem; font-size:0.88rem">
            <div style="display:flex; justify-content:space-between"><span>Tạm tính:</span><strong>${formatCurrency(order.totalPrice || 0)}</strong></div>
            <div style="display:flex; justify-content:space-between; color:#15803d"><span>Giảm giá (Hạng thẻ / Voucher):</span><strong>-${formatCurrency(order.discountAmount || 0)}</strong></div>
            <div style="display:flex; justify-content:space-between; font-size:1.05rem; border-top:1px dashed #cbd5e1; padding-top:0.4rem; margin-top:0.2rem">
              <strong>Tổng thanh toán:</strong><strong style="color:#004ac6">${formatCurrency(order.finalPrice ?? order.totalPrice ?? 0)}</strong>
            </div>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-primary" data-action="close-modal">Đóng</button>
        </div>
      </div>
    </div>
  `;
}

function renderTableQrModal(tableData) {
  if (!tableData) return '';
  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-card" data-action="stop-propagation" style="max-width:440px; text-align:center">
        <div class="modal-head">
          <div>
            <h3 class="modal-title"><i class="fa-solid fa-qrcode text-accent" style="margin-right:0.4rem"></i>Mã QR Bàn #${escapeHtml(tableData.number)}</h3>
            <div class="subtle">Quét mã QR để truy cập thực đơn và đặt món trực tuyến</div>
          </div>
          <button class="btn btn-ghost btn-small" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
        </div>

        <div class="modal-body" style="padding:1rem 0; display:grid; gap:1.1rem">
          <div style="background:#ffffff; padding:1.4rem; border-radius:22px; border:2px solid #3b82f6; box-shadow:0 10px 30px rgba(0,74,198,0.12)">
            <div style="font-weight:900; font-size:1.15rem; color:#004ac6; margin-bottom:0.2rem; letter-spacing:0.5px">FUTURESUSHI RESTAURANT</div>
            <div style="font-size:0.8rem; color:#64748b; margin-bottom:0.9rem">Hệ Thống Đặt Món Thông Minh Tại Bàn</div>
            <img src="${escapeHtml(tableData.img)}" alt="Mã QR Bàn #${escapeHtml(tableData.number)}" style="width:220px; height:220px; border-radius:14px; margin:0 auto; display:block; border:1px solid #cbd5e1; box-shadow:0 4px 14px rgba(0,0,0,0.06)" />
            <div style="margin-top:0.9rem; font-weight:800; font-size:1.1rem; color:#111c2d">Bàn #${escapeHtml(tableData.number)} • Sức chứa ${escapeHtml(tableData.capacity || 4)} người</div>
            <div style="font-size:0.82rem; color:#64748b; margin-top:0.2rem">Mã định danh: <code>${escapeHtml(tableData.code || `T${tableData.number}`)}</code></div>
            <code style="display:block; margin-top:0.6rem; background:#f1f5f9; padding:0.45rem; border-radius:8px; font-size:0.75rem; word-break:break-all; border:1px solid #e2e8f0">${escapeHtml(tableData.url)}</code>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem">
            <button type="button" class="btn btn-secondary" data-action="copy-table-url" data-url="${escapeHtml(tableData.url)}" style="padding:0.65rem; font-size:0.88rem"><i class="fa-regular fa-copy"></i> Sao chép link</button>
            <a class="btn btn-primary" href="${escapeHtml(tableData.img)}" download="QR_Ban_${tableData.number}.png" target="_blank" style="padding:0.65rem; font-size:0.88rem"><i class="fa-solid fa-download"></i> Tải ảnh QR</a>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem">
            <button type="button" class="btn btn-secondary" onclick="window.print()" style="padding:0.65rem; font-size:0.88rem"><i class="fa-solid fa-print"></i> In mã QR</button>
            <a class="btn btn-ghost" href="${escapeHtml(tableData.url)}" target="_blank" style="padding:0.65rem; font-size:0.88rem; border:1px solid #cbd5e1"><i class="fa-solid fa-arrow-up-right-from-square"></i> Mở Menu Web</a>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderUserDetailModal(user) {
  if (!user) return '';
  const initials = userInitials(user);
  const role = String(user.role || 'CUSTOMER').toUpperCase();
  const isBlocked = String(user.status || 'ACTIVE').toUpperCase() === 'BLOCKED';

  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-card" data-action="stop-propagation" style="max-width:540px">
        <div class="modal-head">
          <div>
            <h3 class="modal-title">Thông tin chi tiết người dùng</h3>
            <div class="subtle">Mã tài khoản #${user.id}</div>
          </div>
          <button class="btn btn-ghost btn-small" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
        </div>

        <div class="modal-body" style="display:grid; gap:1.2rem">
          <div style="display:flex; align-items:center; gap:1.2rem; background:#f8fafc; padding:1.2rem; border-radius:18px; border:1px solid rgba(115,118,134,0.16)">
            <div class="user-card-avatar" style="width:64px; height:64px; font-size:1.5rem">
              ${user.avatar ? `<img src="${escapeHtml(user.avatar)}" alt="${escapeHtml(user.fullName)}" />` : initials}
            </div>
            <div>
              <h4 style="margin:0; font-size:1.2rem; font-weight:800; color:#111c2d">${escapeHtml(user.fullName || 'Người dùng')}</h4>
              <div style="color:#5f748d; font-size:0.88rem; margin-top:0.2rem">@${escapeHtml(user.username || 'user')}</div>
              <div style="display:flex; gap:0.5rem; margin-top:0.5rem">
                ${statusChip(role, role)}
                ${statusChip(isBlocked ? 'blocked' : 'active', isBlocked ? 'Bị khóa' : 'Hoạt động')}
              </div>
            </div>
          </div>

          <div class="info-list">
            <div class="info-row">
              <strong>Số điện thoại</strong>
              <span>${escapeHtml(user.phone || 'Chưa cập nhật')}</span>
            </div>
            <div class="info-row">
              <strong>Email liên hệ</strong>
              <span>${escapeHtml(user.email || 'Chưa cập nhật')}</span>
            </div>
            <div class="info-row">
              <strong>Điểm tích lũy</strong>
              <strong style="color:#b45309">⭐ ${formatNumber(user.points ?? 0)} điểm</strong>
            </div>
            <div class="info-row">
              <strong>Ngày tạo tài khoản</strong>
              <span>${formatDateTime(user.createdAt || user.created_at)}</span>
            </div>
          </div>
        </div>

        <div class="modal-actions" style="margin-top:1rem">
          <button class="btn btn-secondary" data-action="edit-record" data-view="users" data-id="${user.id}"><i class="fa-solid fa-pen"></i> Chỉnh sửa</button>
          <button class="btn btn-primary" data-action="close-modal">Đóng</button>
        </div>
      </div>
    </div>
  `;
}

function renderEntityFields(view, record) {
  const config = ENTITY_CONFIGS[view];
  const payload = config.payload ? config.payload(record || {}) : {};

  return `
    <div class="modal-grid">
      ${config.fields.map(field => renderField(view, field, payload[field.name], record)).join('')}
    </div>
  `;
}

function renderField(view, field, value, record) {
  if (field.onlyOnEdit && !record) return '';
  if (field.requiredOnCreate && record) {
    field = { ...field, required: false };
  }

  if (field.type === 'checkbox') {
    return `
      <div class="field">
        <label>
          <input type="checkbox" name="${field.name}" ${value ? 'checked' : ''} />
          ${escapeHtml(field.label)}
        </label>
        ${field.helper ? `<div class="form-hint">${escapeHtml(field.helper)}</div>` : ''}
      </div>
    `;
  }

  if (field.type === 'select') {
    const options = typeof field.options === 'function' ? field.options(state) : field.options;
    return `
      <div class="field">
        <label for="${field.name}">${escapeHtml(field.label)}</label>
        <select id="${field.name}" name="${field.name}" ${field.required ? 'required' : ''}>
          ${field.placeholder ? `<option value="">${escapeHtml(field.placeholder)}</option>` : ''}
          ${(options || []).map(option => {
            if (typeof option === 'string') {
              return `<option value="${escapeHtml(option)}" ${String(value) === option ? 'selected' : ''}>${escapeHtml(option)}</option>`;
            }
            return `<option value="${escapeHtml(option.value)}" ${String(value) === String(option.value) ? 'selected' : ''}>${escapeHtml(option.label)}</option>`;
          }).join('')}
        </select>
        ${field.helper ? `<div class="form-hint">${escapeHtml(field.helper)}</div>` : ''}
      </div>
    `;
  }

  if (field.type === 'textarea') {
    return `
      <div class="field full">
        <label for="${field.name}">${escapeHtml(field.label)}</label>
        <textarea id="${field.name}" name="${field.name}" placeholder="${escapeHtml(field.placeholder || '')}" ${field.required ? 'required' : ''}>${escapeHtml(value || '')}</textarea>
        ${field.helper ? `<div class="form-hint">${escapeHtml(field.helper)}</div>` : ''}
      </div>
    `;
  }

  if (field.type === 'image') {
    return `
      <div class="field full">
        <label for="${field.name}">${escapeHtml(field.label)}</label>
        <input id="${field.name}" name="${field.name}" type="text" value="${escapeHtml(value || '')}" placeholder="/uploads/... hoặc URL ảnh" />
        <input name="${field.name}File" type="file" accept="image/*" />
        <div class="form-hint">Chọn file để upload tự động hoặc dán trực tiếp URL ảnh.</div>
        ${value ? `<div class="image-preview"><img src="${escapeHtml(value)}" alt="${escapeHtml(field.label)}" /></div>` : ''}
      </div>
    `;
  }

  const inputType = field.type === 'datetime-local' ? 'datetime-local' : field.type;
  const inputValue = field.type === 'password' ? '' : (field.type === 'datetime-local' ? toDatetimeLocal(value) : value ?? '');
  const autoCompleteAttr = field.type === 'password' ? 'autocomplete="new-password"' : '';

  return `
    <div class="field ${field.full ? 'full' : ''}">
      <label for="${field.name}">${escapeHtml(field.label)}</label>
      <input
        id="${field.name}"
        name="${field.name}"
        type="${inputType}"
        value="${escapeHtml(inputValue)}"
        ${autoCompleteAttr}
        ${field.min !== undefined ? `min="${field.min}"` : ''}
        ${field.max !== undefined ? `max="${field.max}"` : ''}
        ${field.step ? `step="${field.step}"` : ''}
        ${field.required ? 'required' : ''}
        placeholder="${escapeHtml(field.placeholder || (field.type === 'password' && record ? 'Để trống nếu giữ nguyên mật khẩu cũ' : ''))}"
      />
      ${field.helper ? `<div class="form-hint">${escapeHtml(field.helper)}</div>` : ''}
    </div>
  `;
}

function toDatetimeLocal(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

function renderOrderModal() {
  const tables = state.data.tables || [];
  const products = state.data.products || [];
  const users = Array.isArray(state.data.users) ? state.data.users : [];
  const vouchers = Array.isArray(state.data.vouchers) ? state.data.vouchers.filter(v => v.isActive !== false && !v.isSecret) : [];
  const orders = Array.isArray(state.data.orders) ? state.data.orders : [];
  const prefill = state.modal?.prefill || {};

  // Kiểm tra bàn được chọn có đang có đơn chưa thanh toán không
  const activeTableOrder = prefill.table_id ? orders.find(o =>
    String(o.table_id) === String(prefill.table_id) &&
    String(o.paymentStatus).toUpperCase() !== 'PAID' &&
    ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'].includes(String(o.status).toUpperCase())
  ) : null;

  const selectedMember = prefill.user_id ? users.find(u => String(u.id) === String(prefill.user_id)) : (activeTableOrder?.user_id ? users.find(u => String(u.id) === String(activeTableOrder.user_id)) : null);
  const initialUserId = selectedMember ? selectedMember.id : (prefill.user_id || '');
  const initialPhone = selectedMember?.phone || prefill.phone || '';

  const defaultItems = [
    { product_id: products[0]?.id || '', quantity: 1, note: '' }
  ];

  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-card" data-action="stop-propagation" style="max-width:760px">
        <div class="modal-head">
          <div>
            <h3 class="modal-title">Tạo / Bổ sung đơn hàng POS (Tìm kiếm Thành viên gần đúng & Chống chồng đơn)</h3>
            <div class="subtle">Gõ Tên hoặc SĐT gần đúng để hiển thị danh sách khách hàng thành viên, click chọn để tự động điền các trường xung quanh. Nếu bàn đang có đơn mở, hệ thống sẽ tự động gộp món & đồng bộ khách hàng vào đơn hiện tại.</div>
          </div>
          <button class="btn btn-ghost btn-small" data-action="close-modal">Đóng</button>
        </div>

        <form class="modal-body" data-form="order-create">
          <div id="posTableActiveOrderBanner" style="display:${activeTableOrder ? 'block' : 'none'}; padding:0.75rem 1rem; border-radius:12px; background:#eff6ff; border:1px solid #bfdbfe; color:#1e40af; font-size:0.84rem; margin-bottom:0.4rem">
            ${activeTableOrder ? `<i class="fa-solid fa-layer-group"></i> <strong>Bàn này đang có Đơn #${activeTableOrder.id} (${activeTableOrder.status} • ${formatCurrency(activeTableOrder.finalPrice ?? activeTableOrder.totalPrice)})</strong> — Món mới và thông tin Thành viên/Vãng lai bạn chọn bên dưới sẽ được <strong>gộp trực tiếp vào Đơn #${activeTableOrder.id}</strong> (không bị tạo đơn chồng)!` : ''}
          </div>

          <div class="modal-grid">
            <div class="field">
              <label for="orderTable">Vị trí Bàn ăn (Tự động đồng bộ khách đặt bàn & đơn đang mở)</label>
              <select id="orderTable" name="table_id" data-action="pos-order-table-change">
                <option value="">Khách mang đi (Takeaway) / Chưa gán bàn</option>
                ${tables.map(table => `<option value="${table.id}" ${String(prefill.table_id) === String(table.id) ? 'selected' : ''}>Bàn #${table.tableNumber} • ${escapeHtml(table.calculatedStatus || table.status)} (${table.capacity || 4} chỗ)</option>`).join('')}
              </select>
            </div>

            <div class="field" style="position:relative">
              <label for="posMemberSearchInput"><i class="fa-solid fa-magnifying-glass" style="color:#2563eb"></i> Tìm kiếm Tên hoặc SĐT gần đúng của Thành viên</label>
              <input id="posMemberSearchInput" type="search" data-action="pos-member-search" value="${escapeHtml(selectedMember ? `${selectedMember.fullName} (${selectedMember.phone})` : '')}" placeholder="Gõ ký tự tên hoặc SĐT gần đúng (VD: Nguyễn, VIP, 090...)" autocomplete="off" />
              <div id="posMemberSuggestList" style="display:none; position:absolute; top:100%; left:0; right:0; z-index:99; max-height:210px; overflow-y:auto; background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; box-shadow:0 12px 28px rgba(15,23,42,0.16); margin-top:4px; padding:0.35rem"></div>
            </div>

            <div class="field">
              <label for="orderCustomerSelect">Khách hàng áp dụng cho đơn (Thành viên / Vãng lai)</label>
              <select id="orderCustomerSelect" name="user_id" data-action="pos-customer-select-change">
                <option value="">👤 Khách vãng lai (Không tích điểm)</option>
                ${users.map(u => `<option value="${u.id}" data-name="${escapeHtml(u.fullName || u.username)}" data-phone="${escapeHtml(u.phone || '')}" data-tier="${escapeHtml(u.tier || 'MEMBER')}" data-points="${Number(u.points || 0)}" data-search="${escapeHtml(`${u.fullName || ''} ${u.phone || ''} ${u.username || ''} ${u.email || ''}`.toLowerCase())}" ${String(initialUserId) === String(u.id) ? 'selected' : ''}>⭐ ${escapeHtml(u.fullName || u.username)} (${escapeHtml(u.phone || '-')}) • Hạng ${escapeHtml(u.tier || 'MEMBER')} • ${formatNumber(u.points || 0)} điểm</option>`).join('')}
              </select>
            </div>

            <div class="field">
              <label for="orderCustomerPhone">Số điện thoại Khách hàng (Tự động cập nhật khi chọn)</label>
              <input id="orderCustomerPhone" name="customerPhone" type="text" value="${escapeHtml(initialPhone)}" placeholder="SĐT thành viên tự động điền hoặc nhập tại đây..." />
            </div>

            <div class="field full" id="posSelectedMemberInfoCard" style="margin-top:-0.25rem">
              ${selectedMember ? `
                <div style="padding:0.65rem 0.9rem; border-radius:12px; background:#f0fdf4; border:1px solid #bbf7d0; color:#166534; font-size:0.84rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem">
                  <div><strong>⭐ Đã chọn Thành viên: ${escapeHtml(selectedMember.fullName)}</strong> • SĐT: <strong>${escapeHtml(selectedMember.phone || '-')}</strong></div>
                  <div>Hạng thẻ: <span class="badge-inline" style="background:#fef3c7; color:#b45309; font-weight:800">${escapeHtml(selectedMember.tier || 'MEMBER')}</span> • Điểm khả dụng: <strong>${formatNumber(selectedMember.points || 0)} điểm</strong></div>
                </div>
              ` : `
                <div style="padding:0.55rem 0.9rem; border-radius:12px; background:#f8fafc; border:1px solid #e2e8f0; color:#64748b; font-size:0.82rem">
                  👤 Đang chọn: <strong>Khách vãng lai</strong> (Gõ Tên hoặc SĐT vào ô Tìm kiếm bên trên để chọn Thành viên tích điểm)
                </div>
              `}
            </div>

            <div class="field">
              <label for="orderVoucherCode">Mã giảm giá (Voucher Khuyến mãi)</label>
              <select id="orderVoucherCode" name="voucherCode">
                <option value="">-- Không dùng Voucher --</option>
                ${vouchers.map(v => `<option value="${escapeHtml(v.code)}">🎟️ ${escapeHtml(v.code)} — Giảm ${v.discountType === 'PERCENT' ? `${v.discountValue}%` : formatCurrency(v.discountValue)} (Đơn từ ${formatCurrency(v.minOrderValue || 0)})</option>`).join('')}
              </select>
            </div>

            <div class="field">
              <label for="orderPoints">Dùng điểm tích lũy của Thành viên (1 điểm = 1₫)</label>
              <input id="orderPoints" name="used_points" type="number" min="0" max="${selectedMember ? Number(selectedMember.points || 0) : 9999999}" step="1000" value="0" />
            </div>

            <div class="field full">
              <label for="orderNote">Ghi chú đơn hàng</label>
              <input id="orderNote" name="note" type="text" placeholder="Ghi chú cho bếp hoặc thu ngân (VD: ít cay...)" />
            </div>
          </div>

          <div>
            <div class="section-head" style="margin-bottom:0.6rem">
              <div>
                <h4 class="section-title" style="font-size:1.08rem">Danh sách món trong đơn</h4>
                <p class="section-description">Chọn món, số lượng và ghi chú riêng cho từng món.</p>
              </div>
              <button type="button" class="btn btn-secondary btn-small" data-action="add-order-item"><i class="fa-solid fa-plus"></i> Thêm món</button>
            </div>
            <div class="card-list" data-order-items>
              ${defaultItems.map((item, index) => renderOrderItemRow(index, item)).join('')}
            </div>
          </div>

          <div class="note-box">💡 Khi thanh toán đơn hàng của Thành viên, hệ thống sẽ tự động cộng điểm tích lũy (+5% giá trị đơn) và tự động xét nâng hạng thẻ (SILVER / GOLD / VIP).</div>

          <div class="modal-actions">
            <button type="submit" class="btn btn-primary"><i class="fa-solid fa-check"></i> Tạo đơn hàng</button>
            <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderOrderItemRow(index, item = {}) {
  const products = state.data.products || [];
  return `
    <div class="item-row" data-order-item="${index}">
      <div class="field">
        <label>Sản phẩm</label>
        <select name="product_id">
          ${products.map(product => `<option value="${product.id}" ${String(item.product_id) === String(product.id) ? 'selected' : ''}>${escapeHtml(product.name)} • ${formatCurrency(product.price)}</option>`).join('')}
        </select>
      </div>
      <div class="field small">
        <label>Số lượng</label>
        <input name="quantity" type="number" min="1" step="1" value="${item.quantity || 1}" />
      </div>
      <div class="field">
        <label>Ghi chú</label>
        <input name="note" type="text" value="${escapeHtml(item.note || '')}" placeholder="Ví dụ: ít cay" />
      </div>
      <button type="button" class="btn btn-danger btn-small" data-action="remove-order-item">Xóa</button>
    </div>
  `;
}

function renderReservationModal() {
  const users = state.data.users || [];
  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-card" data-action="stop-propagation">
        <div class="modal-head">
          <div>
            <h3 class="modal-title">Thêm đặt bàn</h3>
            <div class="subtle">Tạo lịch đặt mới qua endpoint hiện có của backend.</div>
          </div>
          <button class="btn btn-ghost btn-small" data-action="close-modal">Đóng</button>
        </div>

        <form class="modal-body" data-form="reservation-create">
          <div class="modal-grid">
            <div class="field">
              <label for="guestName">Tên khách</label>
              <input id="guestName" name="guestName" type="text" required />
            </div>
            <div class="field">
              <label for="guestPhone">Số điện thoại</label>
              <input id="guestPhone" name="guestPhone" type="text" required />
            </div>
            <div class="field">
              <label for="reservationTime">Thời gian</label>
              <input id="reservationTime" name="reservationTime" type="datetime-local" required />
            </div>
            <div class="field">
              <label for="numberOfGuests">Số khách</label>
              <input id="numberOfGuests" name="numberOfGuests" type="number" min="1" step="1" value="1" required />
            </div>
            <div class="field">
              <label for="user_id">Tài khoản liên kết</label>
              <select id="user_id" name="user_id">
                <option value="">Không liên kết</option>
                ${users.map(user => `<option value="${user.id}">${escapeHtml(user.fullName)} • ${escapeHtml(user.phone)}</option>`).join('')}
              </select>
            </div>
            <div class="field full">
              <label for="note">Ghi chú</label>
              <textarea id="note" name="note"></textarea>
            </div>
          </div>

          <div class="modal-actions">
            <button type="submit" class="btn btn-primary">Tạo đặt bàn</button>
            <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderTableBulkModal() {
  const template = JSON.stringify([
    { tableNumber: 1, qrCode: 'T1-001', capacity: 4, status: 'AVAILABLE' },
    { tableNumber: 2, qrCode: 'T2-002', capacity: 4, status: 'AVAILABLE' }
  ], null, 2);

  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-card" data-action="stop-propagation">
        <div class="modal-head">
          <div>
            <h3 class="modal-title">Nạp bàn hàng loạt</h3>
            <div class="subtle">Backend hiện tại chỉ hỗ trợ bulk create cho bàn, nên form này gửi một mảng JSON.</div>
          </div>
          <button class="btn btn-ghost btn-small" data-action="close-modal">Đóng</button>
        </div>

        <form class="modal-body" data-form="table-bulk-create">
          <div class="note-box">Mỗi phần tử cần có <strong>tableNumber</strong>, <strong>qrCode</strong>, <strong>capacity</strong> và <strong>status</strong>.</div>
          <div class="field full">
            <label for="tableBulkJson">JSON danh sách bàn</label>
            <textarea id="tableBulkJson" name="tableBulkJson">${escapeHtml(template)}</textarea>
          </div>
          <div class="modal-actions">
            <button type="submit" class="btn btn-primary">Nạp dữ liệu</button>
            <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderToast(item) {
  return `
    <div class="toast" style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.6rem">
      <div>
        <h4 class="toast-title">${escapeHtml(item.title)}</h4>
        <p class="toast-text">${escapeHtml(item.text)}</p>
      </div>
      <button type="button" data-action="close-toast" data-id="${escapeHtml(item.id)}" style="background:transparent; border:0; color:inherit; font-size:1rem; cursor:pointer; padding:0 4px" aria-label="Đóng">×</button>
    </div>
  `;
}

function renderToasts() {
  const existing = app.querySelector('.toast-stack');
  if (!existing) return;
  existing.innerHTML = state.toast.map(renderToast).join('');
}

function bindLogin() {
  const form = app.querySelector('[data-form="login"]');
  if (!form) return;

  const toggleBtn = app.querySelector('#toggle-pw');
  const passwordInput = app.querySelector('#password');
  if (toggleBtn && passwordInput) {
    toggleBtn.addEventListener('click', () => {
      const isPassword = passwordInput.type === 'password';
      passwordInput.type = isPassword ? 'text' : 'password';
      const icon = toggleBtn.querySelector('i');
      if (icon) {
        icon.className = isPassword ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
      }
    });
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const formData = new FormData(form);
    const account = String(formData.get('account') || '').trim();
    const password = String(formData.get('password') || '');

    try {
      const result = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ account, password })
      });
      persistAuth(result.token, result.user);
      toast('success', 'Đăng nhập thành công', `Xin chào ${result.user.fullName || result.user.username}`);
      await boot();
    } catch (error) {
      toast('danger', 'Đăng nhập thất bại', error.message || 'Không thể xác thực tài khoản.');
    }
  });
}

function bindGlobalEvents() {
  app.onclick = async event => {
    const target = event.target.closest('[data-action]');
    if (!target) return;

    const action = target.dataset.action;
    const view = target.dataset.view;
    const id = target.dataset.id;

    if (action !== 'close-modal' && action !== 'stop-propagation') {
      event.preventDefault();
    }

    if (action === 'stop-propagation') {
      event.stopPropagation();
      return;
    }

    try {
      switch (action) {
        case 'switch-view':
          state.activeView = view;
          render();
          break;
        case 'logout':
          clearAuth();
          toast('success', 'Đã đăng xuất', 'Phiên quản trị đã được xóa khỏi trình duyệt.');
          render();
          break;
        case 'refresh-all':
          state.loading = true;
          render();
          await loadAllData();
          state.loading = false;
          render();
          break;
        case 'create-record':
          openCreateModal(view);
          break;
        case 'edit-record':
          openEditModal(view, id);
          break;
        case 'delete-record':
          await deleteRecord(view, id);
          break;
        case 'close-modal':
          state.modal = null;
          render();
          break;
        case 'stats-reset':
          state.statsQuery = { type: 'day', date: '' };
          state.loading = true;
          render();
          await loadAllData();
          state.loading = false;
          render();
          break;
        case 'run-ai-forecast': {
          const scenarioInput = app.querySelector('#aiForecastScenario');
          state.aiForecastScenario = scenarioInput ? scenarioInput.value.trim() : state.aiForecastScenario;
          state.aiForecastLoading = true;
          render();
          try {
            const res = await api('/api/chatbot/admin-forecast', {
              method: 'POST',
              body: JSON.stringify({ scenario: state.aiForecastScenario })
            });
            state.aiForecast = res;
            toast('success', 'Dự báo AI hoàn tất', res.provider === 'gemini' ? 'Đã phân tích bằng Gemini AI theo dữ liệu thực tế.' : 'Đã tạo dự báo động từ dữ liệu hệ thống.');
          } catch (err) {
            toast('error', 'Lỗi dự báo AI', err.message || 'Không thể kết nối AI lúc này.');
          } finally {
            state.aiForecastLoading = false;
            render();
          }
          break;
        }
        case 'reservation-confirm':
          await simpleAction(`/api/reservations/${id}/confirm`, { method: 'PUT' }, 'Đã xác nhận đặt bàn thành công');
          break;
        case 'reservation-checkin': {
          const tableSelect = app.querySelector(`select[data-res-table-select="${id}"]`);
          const chosenTableId = tableSelect?.value ? Number(tableSelect.value) : null;
          await simpleAction(`/api/reservations/${id}/check-in`, {
            method: 'PUT',
            body: JSON.stringify({ force: true, table_id: chosenTableId })
          }, 'Đã Check-in nhận bàn thành công');
          break;
        }
        case 'reservation-cancel':
          await simpleAction(`/api/reservations/${id}/cancel`, { method: 'PUT' }, 'Đã hủy đặt bàn');
          break;
        case 'filter-reservation':
          state.activeTabs.reservations = target.dataset.status || 'ALL';
          render();
          break;
        case 'close-toast':
          state.toast = state.toast.filter(t => String(t.id) !== String(id));
          renderToasts();
          break;
        case 'open-order-detail-modal': {
          const ord = (state.data.orders || []).find(o => String(o.id) === String(id));
          if (ord) {
            state.modal = { kind: 'order-detail', record: ord };
            render();
          }
          break;
        }
        case 'reply-review': {
          const currentReply = target.dataset.reply || '';
          const replyText = await window.uiPrompt('Nhập nội dung phản hồi của Nhà hàng FutureSushi cho đánh giá này:', currentReply, { title: 'Phản hồi đánh giá khách hàng' });
          if (replyText === null) break;
          await simpleAction(`/api/reviews/${id}/reply`, {
            method: 'PUT',
            body: JSON.stringify({ reply: replyText })
          }, 'Đã lưu phản hồi của nhà hàng thành công!');
          break;
        }
        case 'toggle-review-status': {
          const nextStatus = target.dataset.status || 'HIDDEN';
          await simpleAction(`/api/reviews/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status: nextStatus })
          }, nextStatus === 'HIDDEN' ? 'Đã ẩn đánh giá' : 'Đã hiển thị lại đánh giá');
          break;
        }
        case 'print-vat-invoice': {
          const orderId = app.querySelector('#erp-print-order-id')?.value;
          if (!orderId) {
            toast('warning', 'Chưa chọn đơn', 'Vui lòng chọn mã đơn hàng cần in hóa đơn VAT.');
            break;
          }
          const order = await api(`/api/orders/${orderId}`);
          const sub = Number(order.totalPrice || 0);
          const disc = Number(order.discountAmount || 0);
          const taxable = Math.max(0, sub - disc);
          const savedVat = Number(order.vatAmount || 0);
          const vat = savedVat > 0 ? savedVat : Math.round(taxable * 0.08);
          const total = taxable + vat;
          const win = window.open('', '_blank', 'width=440,height=680');
          if (win) {
            win.document.write(`
              <html><head><title>Hóa đơn VAT #${order.id}</title>
              <style>body{font-family:monospace;padding:20px;line-height:1.5} table{width:100%;border-collapse:collapse} td,th{padding:4px 0;text-align:left} .right{text-align:right}</style>
              </head><body onload="window.print()">
                <h2 style="text-align:center;margin:0">FUTURESUSHI RESTAURANT</h2>
                <p style="text-align:center;margin:4px 0;font-size:12px">HÓA ĐƠN GIÁ TRỊ GIA TĂNG (VAT 8%)<br/>Mã HĐ: #${order.id} • Ngày: ${new Date(order.created_at || Date.now()).toLocaleString('vi-VN')}</p>
                <hr/>
                <div>Khách hàng: ${escapeHtml(order.User?.fullName || 'Khách vãng lai')}</div>
                <div>Vị trí: ${order.table_id ? 'Bàn #' + order.table_id : 'Mang đi / Giao hàng'}</div>
                <hr/>
                <table>
                  <thead><tr><th>Món ăn</th><th>SL</th><th class="right">Thành tiền</th></tr></thead>
                  <tbody>
                    ${(order.OrderItems || []).map(i => `<tr><td>${escapeHtml(i.Product?.name || 'Món #' + i.product_id)}</td><td>x${i.quantity}</td><td class="right">${formatCurrency(i.totalPrice)}</td></tr>`).join('')}
                  </tbody>
                </table>
                <hr/>
                <div>Tạm tính: <span style="float:right">${formatCurrency(sub)}</span></div>
                <div>Chiết khấu (Hạng thẻ / Điểm / Voucher): <span style="float:right">-${formatCurrency(disc)}</span></div>
                <div>Thuế GTGT (VAT 8%): <span style="float:right">${formatCurrency(vat)}</span></div>
                <h3 style="margin:8px 0">TỔNG THANH TOÁN: <span style="float:right">${formatCurrency(total)}</span></h3>
                <p style="text-align:center;font-size:12px;margin-top:20px">Cảm ơn Quý khách và hẹn gặp lại!</p>
              </body></html>
            `);
            win.document.close();
          }
          break;
        }
        case 'save-table-status': {
          const select = app.querySelector(`[data-action="table-status-select"][data-id="${id}"]`);
          const status = target.dataset.status || select?.value || 'AVAILABLE';
          await simpleAction(`/api/tables/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status })
          }, 'Đã cập nhật trạng thái bàn');
          break;
        }
        case 'order-status-select':
          break;
        case 'save-order-status': {
          const select = app.querySelector(`[data-action="order-status-select"][data-id="${id}"]`);
          const status = select?.value || 'PENDING';
          await simpleAction(`/api/orders/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status })
          }, 'Đã cập nhật trạng thái đơn');
          break;
        }
        case 'open-admin-checkout': {
          const table = target.dataset.table;
          const customer = target.dataset.customer;
          const amount = target.dataset.amount;
          const items = target.dataset.items;
          const status = target.dataset.status;
          openAdminCheckoutModal(id, table, customer, amount, items, status);
          break;
        }
        case 'open-notifications-modal':
          state.modal = { kind: 'notifications' };
          render();
          if (String(state.user?.role || '').toUpperCase() === 'ADMIN') {
            api('/api/contact').then(list => {
              if (Array.isArray(list)) {
                state.data.contacts = list;
                if (state.modal?.kind === 'notifications') render();
              }
            }).catch(() => {});
          }
          break;
        case 'open-contacts-modal':
          state.modal = { kind: 'contacts' };
          render();
          if (String(state.user?.role || '').toUpperCase() === 'ADMIN') {
            api('/api/contact').then(list => {
              if (Array.isArray(list)) {
                state.data.contacts = list;
                if (state.modal?.kind === 'contacts') render();
              }
            }).catch(() => {});
          }
          break;
        case 'noti-goto-view': {
          const targetView = target.dataset.view;
          state.modal = null;
          if (targetView && VIEW_META[targetView]) {
            state.activeView = targetView;
          }
          render();
          break;
        }
        case 'dismiss-all-contacts':
          await simpleAction('/api/notifications/read-all-contacts', { method: 'PUT' }, 'Đã đánh dấu tất cả góp ý khách hàng là đã đọc');
          break;
        case 'dismiss-contact-noti':
          await simpleAction(`/api/notifications/${id}/read`, { method: 'PUT' }, 'Đã đánh dấu đã đọc liên hệ');
          break;
        case 'toggle-payment-detail': {
          const detailBox = app.querySelector(`[data-payment-detail="${id}"]`);
          if (detailBox) detailBox.classList.toggle('hidden');
          break;
        }
        case 'table-status-select':
          break;
        case 'search-input':
          break;
        case 'clear-search':
          state.filters[view] = '';
          render();
          break;
        case 'quick-add-stock': {
          const product = (state.data.products || []).find(p => String(p.id) === String(id));
          const delta = Number(target.dataset.delta || 20);
          if (product) {
            const newStock = Math.max(0, Number(product.stock || 0) + delta);
            await simpleAction(`/api/products/${id}`, {
              method: 'PUT',
              body: JSON.stringify({ ...product, stock: newStock, isAvailable: true })
            }, `Đã nạp thêm +${delta} suất cho "${product.name}" (Tồn mới: ${newStock} suất)`);
          }
          break;
        }
        case 'save-product-stock': {
          const product = (state.data.products || []).find(p => String(p.id) === String(id));
          const stockInput = app.querySelector(`input[data-stock-input="${id}"]`);
          if (product && stockInput) {
            const newStock = Math.max(0, Number(stockInput.value || 0));
            await simpleAction(`/api/products/${id}`, {
              method: 'PUT',
              body: JSON.stringify({ ...product, stock: newStock, isAvailable: newStock > 0 })
            }, `Đã cập nhật tồn kho món "${product.name}" thành ${newStock} suất`);
          }
          break;
        }
        case 'create-order-for-table': {
          state.modal = {
            kind: 'order-form',
            prefill: {
              table_id: target.dataset.tableId || '',
              user_id: target.dataset.userId || '',
              phone: target.dataset.phone || ''
            }
          };
          render();
          break;
        }
        case 'open-edit-ingredient': {
          const ing = (state.data.inventory || []).find(i => String(i.id) === String(id));
          if (ing) {
            state.modal = { kind: 'edit-ingredient', record: ing };
            render();
          }
          break;
        }
        case 'delete-ingredient': {
          const label = target.dataset.label || `#${id}`;
          const ok = await window.uiConfirm(`Bạn chắc chắn muốn xóa nguyên liệu "${label}" cùng toàn bộ lô FEFO và công thức liên quan?`, {
            title: 'Xóa nguyên liệu kho',
            danger: true,
            confirmText: 'Xóa nguyên liệu'
          });
          if (ok) {
            await simpleAction(`/api/ops/inventory/ingredients/${id}`, { method: 'DELETE' }, `Đã xóa nguyên liệu "${label}" khỏi kho`);
          }
          break;
        }
        case 'open-edit-batch': {
          const ingId = target.dataset.ingId;
          const ing = (state.data.inventory || []).find(i => String(i.id) === String(ingId));
          const batch = (ing?.batches || []).find(b => String(b.id) === String(id));
          if (batch) {
            state.modal = { kind: 'edit-batch', record: batch };
            render();
          }
          break;
        }
        case 'delete-batch': {
          const label = target.dataset.label || `#${id}`;
          const ok = await window.uiConfirm(`Xác nhận xóa lô hàng FEFO "${label}"? Tổng tồn nguyên liệu cha sẽ tự cập nhật lại.`, {
            title: 'Xóa lô FEFO',
            danger: true,
            confirmText: 'Xóa lô'
          });
          if (ok) {
            await simpleAction(`/api/ops/inventory/batches/${id}`, { method: 'DELETE' }, `Đã xóa lô "${label}"`);
          }
          break;
        }
        case 'delete-recipe': {
          const label = target.dataset.label || `#${id}`;
          const ok = await window.uiConfirm(`Xóa dòng công thức định lượng "${label}"?`, {
            title: 'Xóa định lượng công thức',
            danger: true,
            confirmText: 'Xóa công thức'
          });
          if (ok) {
            await simpleAction(`/api/ops/recipes/${id}`, { method: 'DELETE' }, `Đã xóa công thức "${label}"`);
          }
          break;
        }
        case 'slide-inventory-panel': {
          const targetSlide = target.dataset.target;
          const panelEl = app.querySelector(targetSlide === 'recipe' ? '#slide-panel-recipe' : '#slide-panel-barcode');
          if (panelEl) {
            panelEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
          }
          break;
        }
        case 'select-pos-member-suggest': {
          const userId = target.dataset.userId;
          const userObj = (state.data.users || []).find(u => String(u.id) === String(userId));
          const selectEl = app.querySelector('#orderCustomerSelect');
          const phoneEl = app.querySelector('#orderCustomerPhone');
          const searchEl = app.querySelector('#posMemberSearchInput');
          const suggestBox = app.querySelector('#posMemberSuggestList');
          const pointsEl = app.querySelector('#orderPoints');
          const infoCard = app.querySelector('#posSelectedMemberInfoCard');

          if (userObj) {
            if (selectEl) selectEl.value = String(userObj.id);
            if (phoneEl) phoneEl.value = userObj.phone || '';
            if (searchEl) searchEl.value = `${userObj.fullName || userObj.username} (${userObj.phone || ''})`;
            if (pointsEl) {
              pointsEl.max = String(Number(userObj.points || 0));
            }
            if (infoCard) {
              infoCard.innerHTML = `
                <div style="padding:0.65rem 0.9rem; border-radius:12px; background:#f0fdf4; border:1px solid #bbf7d0; color:#166534; font-size:0.84rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem">
                  <div><strong>⭐ Đã chọn Thành viên: ${escapeHtml(userObj.fullName || userObj.username)}</strong> • SĐT: <strong>${escapeHtml(userObj.phone || '-')}</strong></div>
                  <div>Hạng thẻ: <span class="badge-inline" style="background:#fef3c7; color:#b45309; font-weight:800">${escapeHtml(userObj.tier || 'MEMBER')}</span> • Điểm khả dụng: <strong>${formatNumber(userObj.points || 0)} điểm</strong></div>
                </div>
              `;
            }
          } else {
            if (selectEl) selectEl.value = '';
            if (phoneEl) phoneEl.value = '';
            if (searchEl) searchEl.value = '';
            if (infoCard) {
              infoCard.innerHTML = `
                <div style="padding:0.55rem 0.9rem; border-radius:12px; background:#f8fafc; border:1px solid #e2e8f0; color:#64748b; font-size:0.82rem">
                  👤 Đang chọn: <strong>Khách vãng lai</strong> (Gõ Tên hoặc SĐT vào ô Tìm kiếm bên trên để chọn Thành viên tích điểm)
                </div>
              `;
            }
          }
          if (suggestBox) suggestBox.style.display = 'none';
          break;
        }
        case 'kitchen-update-status': {
          const nextStatus = target.dataset.status || 'PREPARING';
          await simpleAction(`/api/orders/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status: nextStatus })
          }, `Đã chuyển trạng thái Đơn #${id} sang ${nextStatus}`);
          break;
        }
        case 'kitchen-cancel-item': {
          const orderId = target.dataset.orderId;
          const itemId = target.dataset.itemId;
          const prodName = target.dataset.productName || 'Món ăn';
          const reason = await window.uiPrompt(`Báo hết món đột xuất & hủy món "${prodName}" khỏi Đơn #${orderId}?\nNhập lý do báo hủy (món sẽ chuyển sang Tạm hết trên Menu):`, 'Hết nguyên liệu đột xuất tại Bếp', { title: 'Báo hết & Hủy món', danger: true });
          if (reason !== null) {
            const res = await api(`/api/orders/${orderId}/items/${itemId}/cancel`, {
              method: 'PUT',
              body: JSON.stringify({ reason, markSoldOut: true })
            });
            toast('success', 'Đã hủy món tại Bếp', res.message || `Đã hủy món ${prodName} khỏi Đơn #${orderId}`);
            await reloadAfterMutation();
          }
          break;
        }
        case 'add-order-item':
          addOrderItem();
          break;
        case 'remove-order-item':
          removeOrderItem(target.closest('.item-row'));
          break;
        case 'toggle-view-mode':
          state.viewModes[view] = target.dataset.mode || 'grid';
          render();
          break;
        case 'set-filter-tab':
          state.activeTabs[view] = target.dataset.tab || 'ALL';
          render();
          break;
        case 'toggle-product-available': {
          const product = (state.data.products || []).find(p => String(p.id) === String(id));
          if (product) {
            await simpleAction(`/api/products/${id}`, {
              method: 'PUT',
              body: JSON.stringify({ ...product, isAvailable: !product.isAvailable })
            }, product.isAvailable ? 'Đã ngưng bán món ăn' : 'Đã bật bán món ăn');
          }
          break;
        }
        case 'toggle-user-status': {
          const userObj = (state.data.users || []).find(u => String(u.id) === String(id));
          if (userObj) {
            const newStatus = String(userObj.status).toUpperCase() === 'BLOCKED' ? 'ACTIVE' : 'BLOCKED';
            await simpleAction(`/api/users/${id}`, {
              method: 'PUT',
              body: JSON.stringify({ ...userObj, status: newStatus })
            }, newStatus === 'BLOCKED' ? 'Đã khóa tài khoản người dùng' : 'Đã mở khóa tài khoản');
          }
          break;
        }
        case 'view-user-detail': {
          const userObj = (state.data.users || []).find(u => String(u.id) === String(id));
          if (userObj) {
            state.modal = { kind: 'user-detail', record: userObj };
            render();
          }
          break;
        }
        case 'toggle-order-detail': {
          const detailRow = app.querySelector(`[data-order-detail="${id}"]`);
          if (detailRow) {
            detailRow.classList.toggle('hidden');
          }
          break;
        }
        case 'confirm-order': {
          await simpleAction(`/api/orders/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status: 'CONFIRMED' })
          }, `Đã xác nhận Đơn hàng #${id} và chuyển qua Bếp chế biến!`);
          break;
        }
        case 'cancel-order': {
          const ok = await window.uiConfirm(`Bạn chắc chắn muốn HỦY bỏ Đơn hàng #${id}?`, { title: 'Xác nhận hủy đơn', danger: true, confirmText: 'Hủy đơn' });
          if (ok) {
            await simpleAction(`/api/orders/${id}/status`, {
              method: 'PUT',
              body: JSON.stringify({ status: 'CANCELLED' })
            }, `Đã hủy bỏ Đơn hàng #${id}.`);
          }
          break;
        }
        case 'open-table-qr-modal': {
          const number = target.dataset.number;
          const capacity = target.dataset.capacity || 4;
          const code = target.dataset.code || `T${number}`;
          const url = target.dataset.url;
          const img = target.dataset.img;
          state.modal = {
            kind: 'table-qr',
            record: { number, capacity, code, url, img }
          };
          render();
          break;
        }
        case 'toggle-table-detail': {
          const detailRow = app.querySelector(`[data-table-detail="${id}"]`);
          if (detailRow) {
            detailRow.classList.toggle('hidden');
          }
          break;
        }
        case 'copy-table-url': {
          const url = target.dataset.url;
          if (url) {
            if (navigator?.clipboard?.writeText) {
              navigator.clipboard.writeText(url).then(() => {
                toast('success', 'Đã sao chép liên kết', 'Đường dẫn gọi món bàn đã được sao chép.');
              }).catch(() => {
                window.uiPrompt('Sao chép liên kết gọi món bàn:', url, { title: 'Liên kết gọi món' });
              });
            } else {
              window.uiPrompt('Sao chép liên kết gọi món bàn:', url, { title: 'Liên kết gọi món' });
            }
          }
          break;
        }
        default:
          break;
      }
    } catch (error) {
      toast('danger', 'Thao tác thất bại', error.message || 'Không thể thực hiện thao tác.');
    }
  };

  app.onchange = async event => {
    const target = event.target;
    if (target.matches('[data-action="table-status-select"]')) {
      const id = target.dataset.id;
      const status = target.value;
      try {
        await simpleAction(`/api/tables/${id}/status`, {
          method: 'PUT',
          body: JSON.stringify({ status })
        }, 'Đã cập nhật trạng thái bàn');
      } catch (err) {
        toast('danger', 'Cập nhật thất bại', err.message || 'Không thể đổi trạng thái bàn.');
      }
    } else if (target.matches('[data-action="pos-order-table-change"]')) {
      const tableId = target.value;
      const tableObj = (state.data.tables || []).find(t => String(t.id) === String(tableId));
      const activeTableOrder = tableId ? (state.data.orders || []).find(o =>
        String(o.table_id) === String(tableId) &&
        String(o.paymentStatus).toUpperCase() !== 'PAID' &&
        ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'].includes(String(o.status).toUpperCase())
      ) : null;

      const bannerEl = app.querySelector('#posTableActiveOrderBanner');
      if (bannerEl) {
        if (activeTableOrder) {
          bannerEl.style.display = 'block';
          bannerEl.innerHTML = `<i class="fa-solid fa-layer-group"></i> <strong>Bàn này đang có Đơn #${activeTableOrder.id} (${activeTableOrder.status} • ${formatCurrency(activeTableOrder.finalPrice ?? activeTableOrder.totalPrice)})</strong> — Món mới và thông tin Thành viên/Vãng lai bạn chọn bên dưới sẽ được <strong>gộp trực tiếp vào Đơn #${activeTableOrder.id}</strong> (không bị tạo đơn chồng)!`;
        } else {
          bannerEl.style.display = 'none';
        }
      }

      const resv = tableObj?.activeReservation || (state.data.reservations || []).find(r =>
        String(r.table_id) === String(tableId) &&
        ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(String(r.status).toUpperCase())
      );

      const matchedUserId = resv?.user_id || activeTableOrder?.user_id || '';
      const matchedUser = matchedUserId ? (state.data.users || []).find(u => String(u.id) === String(matchedUserId)) : null;
      const selectEl = app.querySelector('#orderCustomerSelect');
      const phoneEl = app.querySelector('#orderCustomerPhone');
      const searchEl = app.querySelector('#posMemberSearchInput');
      const infoCard = app.querySelector('#posSelectedMemberInfoCard');

      if (matchedUser) {
        if (selectEl) selectEl.value = String(matchedUser.id);
        if (phoneEl) phoneEl.value = matchedUser.phone || '';
        if (searchEl) searchEl.value = `${matchedUser.fullName || matchedUser.username} (${matchedUser.phone || ''})`;
        if (infoCard) {
          infoCard.innerHTML = `
            <div style="padding:0.65rem 0.9rem; border-radius:12px; background:#f0fdf4; border:1px solid #bbf7d0; color:#166534; font-size:0.84rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem">
              <div><strong>⭐ Đã đồng bộ Thành viên từ Bàn: ${escapeHtml(matchedUser.fullName || matchedUser.username)}</strong> • SĐT: <strong>${escapeHtml(matchedUser.phone || '-')}</strong></div>
              <div>Hạng thẻ: <span class="badge-inline" style="background:#fef3c7; color:#b45309; font-weight:800">${escapeHtml(matchedUser.tier || 'MEMBER')}</span> • Điểm khả dụng: <strong>${formatNumber(matchedUser.points || 0)} điểm</strong></div>
            </div>
          `;
        }
      } else if (resv) {
        if (selectEl) selectEl.value = '';
        if (phoneEl) phoneEl.value = resv.guestPhone || '';
        if (searchEl) searchEl.value = '';
      }
    } else if (target.matches('[data-action="pos-customer-select-change"]')) {
      const userId = target.value;
      const userObj = userId ? (state.data.users || []).find(u => String(u.id) === String(userId)) : null;
      const phoneEl = app.querySelector('#orderCustomerPhone');
      const searchEl = app.querySelector('#posMemberSearchInput');
      const pointsEl = app.querySelector('#orderPoints');
      const infoCard = app.querySelector('#posSelectedMemberInfoCard');

      if (userObj) {
        if (phoneEl) phoneEl.value = userObj.phone || '';
        if (searchEl) searchEl.value = `${userObj.fullName || userObj.username} (${userObj.phone || ''})`;
        if (pointsEl) pointsEl.max = String(Number(userObj.points || 0));
        if (infoCard) {
          infoCard.innerHTML = `
            <div style="padding:0.65rem 0.9rem; border-radius:12px; background:#f0fdf4; border:1px solid #bbf7d0; color:#166534; font-size:0.84rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem">
              <div><strong>⭐ Đã chọn Thành viên: ${escapeHtml(userObj.fullName || userObj.username)}</strong> • SĐT: <strong>${escapeHtml(userObj.phone || '-')}</strong></div>
              <div>Hạng thẻ: <span class="badge-inline" style="background:#fef3c7; color:#b45309; font-weight:800">${escapeHtml(userObj.tier || 'MEMBER')}</span> • Điểm khả dụng: <strong>${formatNumber(userObj.points || 0)} điểm</strong></div>
            </div>
          `;
        }
      } else {
        if (phoneEl) phoneEl.value = '';
        if (searchEl) searchEl.value = '';
        if (infoCard) {
          infoCard.innerHTML = `
            <div style="padding:0.55rem 0.9rem; border-radius:12px; background:#f8fafc; border:1px solid #e2e8f0; color:#64748b; font-size:0.82rem">
              👤 Đang chọn: <strong>Khách vãng lai</strong> (Gõ Tên hoặc SĐT vào ô Tìm kiếm bên trên để chọn Thành viên tích điểm)
            </div>
          `;
        }
      }
    }
  };

  app.oninput = event => {
    const target = event.target;
    if (target.matches('[data-action="search-input"]')) {
      state.filters[target.dataset.view] = target.value;
      render();
    } else if (target.matches('[data-action="pos-member-search"]')) {
      const rawKeyword = String(target.value || '').trim().toLowerCase();
      const normKeyword = rawKeyword.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const users = Array.isArray(state.data.users) ? state.data.users : [];
      const suggestBox = app.querySelector('#posMemberSuggestList');

      if (!suggestBox) return;
      if (!rawKeyword) {
        suggestBox.style.display = 'none';
        return;
      }

      const matchedUsers = users.filter(u => {
        const haystack = `${u.fullName || ''} ${u.phone || ''} ${u.username || ''} ${u.email || ''} ${u.tier || ''}`.toLowerCase();
        const normHaystack = haystack.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return haystack.includes(rawKeyword) || normHaystack.includes(normKeyword);
      });

      suggestBox.style.display = 'grid';
      suggestBox.style.gap = '0.3rem';
      suggestBox.innerHTML = `
        <button type="button" data-action="select-pos-member-suggest" data-user-id="" style="text-align:left; padding:0.5rem 0.7rem; border-radius:8px; border:1px solid #e2e8f0; background:#f8fafc; color:#475569; font-size:0.82rem; cursor:pointer; font-weight:700">
          👤 Chọn Khách vãng lai (Không gắn tài khoản thành viên)
        </button>
        ${matchedUsers.length ? matchedUsers.map(u => `
          <button type="button" data-action="select-pos-member-suggest" data-user-id="${u.id}" style="text-align:left; padding:0.55rem 0.75rem; border-radius:8px; border:1px solid #dbeafe; background:#eff6ff; color:#0f172a; font-size:0.83rem; cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:0.5rem">
            <div>
              <strong>⭐ ${escapeHtml(u.fullName || u.username)}</strong>
              <span style="color:#004ac6; font-weight:700; margin-left:0.35rem">📞 ${escapeHtml(u.phone || 'Chưa có SĐT')}</span>
            </div>
            <span class="badge-inline" style="background:#fef3c7; color:#b45309; font-weight:800; font-size:0.75rem">
              Hạng ${escapeHtml(u.tier || 'MEMBER')} • ${formatNumber(u.points || 0)} điểm
            </span>
          </button>
        `).join('') : `<div style="padding:0.6rem; color:#64748b; font-size:0.82rem; text-align:center">Không tìm thấy thành viên nào khớp với "${escapeHtml(target.value)}"</div>`}
      `;
    }
  };

  app.onsubmit = async event => {
    const form = event.target;
    const formName = form.dataset.form;
    if (!formName) return;
    event.preventDefault();

    try {
      if (formName === 'entity') {
        await submitEntityForm(form);
      } else if (formName === 'order-create') {
        await submitOrderForm(form);
      } else if (formName === 'reservation-create') {
        await submitReservationForm(form);
      } else if (formName === 'table-bulk-create') {
        await submitTableBulkForm(form);
      } else if (formName === 'stats-filter') {
        const formData = new FormData(form);
        state.statsQuery = {
          type: String(formData.get('type') || 'day'),
          date: String(formData.get('date') || '')
        };
        state.loading = true;
        render();
        await loadAllData();
        state.loading = false;
        render();
      } else if (formName === 'erp-barcode-import') {
        const payload = Object.fromEntries(new FormData(form));
        const res = await api('/api/ops/inventory/import-barcode', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        toast('success', 'Nhập kho thành công', res.message || 'Đã nhập lô hàng mới vào kho.');
        form.reset();
        await reloadAfterMutation();
      } else if (formName === 'erp-ingredient-edit') {
        const ingId = form.dataset.id;
        const payload = Object.fromEntries(new FormData(form));
        const res = await api(`/api/ops/inventory/ingredients/${ingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        state.modal = null;
        toast('success', 'Cập nhật kho thành công', res.message || 'Đã cập nhật thông tin nguyên liệu.');
        await reloadAfterMutation();
      } else if (formName === 'erp-batch-edit') {
        const batchId = form.dataset.id;
        const payload = Object.fromEntries(new FormData(form));
        const res = await api(`/api/ops/inventory/batches/${batchId}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        state.modal = null;
        toast('success', 'Cập nhật lô FEFO thành công', res.message || 'Đã cập nhật lô hàng.');
        await reloadAfterMutation();
      } else if (formName === 'erp-recipe-save') {
        const payload = Object.fromEntries(new FormData(form));
        const res = await api('/api/ops/recipes', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        toast('success', 'Đã lưu công thức', res.message || 'Đã cập nhật định lượng Recipe.');
        form.reset();
        await reloadAfterMutation();
      } else if (formName === 'erp-voucher-create') {
        const payload = Object.fromEntries(new FormData(form));
        payload.isSecret = payload.isSecret === 'true';
        await api('/api/ops/vouchers', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        toast(
          'success',
          payload.isSecret ? 'Đã tạo Voucher bí mật 🔒' : 'Đã tạo Voucher',
          payload.isSecret
            ? `Mã bí mật ${payload.code} đã được ẩn khỏi danh sách công khai — chỉ khách biết mã mới nhập dùng được.`
            : `Mã giảm giá ${payload.code} đã sẵn sàng sử dụng.`
        );
        form.reset();
        await reloadAfterMutation();
      } else if (formName === 'erp-shift-open') {
        const payload = Object.fromEntries(new FormData(form));
        const res = await api('/api/ops/shifts/open', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        toast('success', 'Mở ca thành công', res.message || 'Đã mở ca thu ngân.');
        form.reset();
        await reloadAfterMutation();
      } else if (formName === 'erp-shift-close') {
        const payload = Object.fromEntries(new FormData(form));
        const res = await api('/api/ops/shifts/close', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        toast('success', 'Đã đóng ca & đối soát', `${res.message} • Chênh lệch: ${formatCurrency(res.data?.discrepancy || 0)}`);
        form.reset();
        await reloadAfterMutation();
      } else if (formName === 'erp-void-waste') {
        const f = Object.fromEntries(new FormData(form));
        const res = await api(`/api/ops/orders/${f.orderId}/void-waste`, {
          method: 'POST',
          body: JSON.stringify({
            managerPin: f.managerPin,
            reason: f.reason,
            isWaste: f.isWaste === 'true'
          })
        });
        toast('success', 'Đã duyệt hủy / hao hụt', res.message || 'Thao tác thành công.');
        form.reset();
        await reloadAfterMutation();
      }
    } catch (error) {
      toast('danger', 'Lưu thất bại', error.message || 'Không thể lưu dữ liệu.');
    }
  };
}

function openCreateModal(view) {
  const config = ENTITY_CONFIGS[view];
  if (config.customCreateMode === 'order') {
    state.modal = { kind: 'order-form' };
  } else if (config.customCreateMode === 'reservation') {
    state.modal = { kind: 'reservation-form' };
  } else if (config.customCreateMode === 'bulk-tables') {
    state.modal = { kind: 'bulk-tables' };
  } else {
    state.modal = {
      kind: 'generic-form',
      view,
      mode: 'create',
      title: config.createLabel,
      subtitle: `Tạo mới dữ liệu cho mục ${VIEW_META[view].title}.`,
      record: null
    };
  }
  render();
}

function openEditModal(view, id) {
  const config = ENTITY_CONFIGS[view];
  const record = (state.data[view] || []).find(item => String(item.id) === String(id));
  if (!record) {
    toast('danger', 'Không tìm thấy bản ghi', 'Bản ghi cần chỉnh sửa không tồn tại.');
    return;
  }

  state.modal = {
    kind: 'generic-form',
    view,
    mode: 'edit',
    title: `Sửa ${VIEW_META[view].title.toLowerCase()}`,
    subtitle: `Cập nhật trực tiếp bản ghi #${record.id}.`,
    record
  };
  render();
}

async function submitEntityForm(form) {
  const view = form.dataset.view;
  const mode = form.dataset.mode;
  const id = form.dataset.id;
  const config = ENTITY_CONFIGS[view];
  const payload = buildPayloadFromForm(form, config.fields, config.payload ? config.payload((mode === 'edit' ? state.data[view].find(item => String(item.id) === String(id)) : null) || {}) : {});
  const filePayload = await hydrateImageFields(form, config.fields, payload);
  const body = normalizePayload(view, filePayload, mode, id);

  const endpoint = mode === 'edit' ? `${config.endpoint}/${id}` : config.endpoint;
  const method = mode === 'edit' ? 'PUT' : 'POST';
  await api(endpoint, { method, body: JSON.stringify(body) });
  toast('success', 'Đã lưu dữ liệu', `${VIEW_META[view].title} đã được cập nhật.`);
  state.modal = null;
  await reloadAfterMutation();
}

function buildPayloadFromForm(form, fields, defaults = {}) {
  const formData = new FormData(form);
  const payload = { ...defaults };

  for (const field of fields) {
    if (field.type === 'image') {
      const textValue = String(formData.get(field.name) || '').trim();
      payload[field.name] = textValue;
      continue;
    }

    if (field.type === 'checkbox') {
      payload[field.name] = formData.has(field.name);
      continue;
    }

    if (field.type === 'select') {
      const raw = formData.get(field.name);
      payload[field.name] = raw === '' || raw === null ? '' : raw;
      continue;
    }

    const rawValue = formData.get(field.name);
    if (rawValue === null || rawValue === '') {
      if (field.requiredOnCreate) {
        continue;
      }
      payload[field.name] = defaults[field.name] ?? '';
      continue;
    }

    if (field.type === 'number') {
      payload[field.name] = Number(rawValue);
    } else {
      payload[field.name] = String(rawValue);
    }
  }

  return payload;
}

async function hydrateImageFields(form, fields, payload) {
  const nextPayload = { ...payload };
  const formData = new FormData(form);
  for (const field of fields.filter(item => item.type === 'image')) {
    const file = formData.get(`${field.name}File`);
    if (file instanceof File && file.size > 0) {
      nextPayload[field.name] = await uploadImage(file);
    }
  }
  return nextPayload;
}

function normalizePayload(view, payload, mode, id) {
  const body = { ...payload };

  if (view === 'users') {
    if (mode === 'edit' && !body.password) {
      delete body.password;
    }
    if (body.points !== undefined) {
      body.points = Number(body.points || 0);
    }
  }

  if (view === 'products') {
    body.price = Number(body.price || 0);
    body.costPrice = Number(body.costPrice || Math.round(Number(body.price || 0) * 0.38));
    body.stock = Number(body.stock || 0);
    body.category_id = Number(body.category_id || 0);
    body.isAvailable = Boolean(body.isAvailable);
    body.isSecretMenu = Boolean(body.isSecretMenu);
  }

  if (view === 'categories') {
    body.name = String(body.name || '').trim();
  }

  if (view === 'reservations') {
    body.numberOfGuests = Number(body.numberOfGuests || 1);
    if (body.user_id === '') delete body.user_id;
  }

  if (view === 'orders') {
    body.table_id = body.table_id ? Number(body.table_id) : null;
    body.used_points = Number(body.used_points || 0);
  }

  if (view === 'tables') {
    body.tableNumber = Number(body.tableNumber || 1);
    body.capacity = Number(body.capacity || 4);
    body.status = String(body.status || 'AVAILABLE');
    if (!body.qrCode) {
      body.qrCode = `T${body.tableNumber}`;
    }
  }

  return body;
}

function submitOrderForm(form) {
  const formData = new FormData(form);
  const itemRows = [...form.querySelectorAll('[data-order-item]')];
  const items = itemRows.map(row => {
    const productId = row.querySelector('[name="product_id"]')?.value;
    const quantity = Number(row.querySelector('[name="quantity"]')?.value || 1);
    const note = row.querySelector('[name="note"]')?.value || '';
    return {
      product_id: Number(productId),
      quantity,
      note
    };
  }).filter(item => item.product_id);

  if (!items.length) {
    throw new Error('Đơn hàng phải có ít nhất một món.');
  }

  const selectedUserId = formData.get('user_id') ? Number(formData.get('user_id')) : null;
  const customerPhone = String(formData.get('customerPhone') || '').trim();
  const voucherCode = String(formData.get('voucherCode') || '').trim().toUpperCase();
  const isMember = Boolean(selectedUserId || customerPhone);

  const body = {
    table_id: formData.get('table_id') ? Number(formData.get('table_id')) : null,
    customerType: isMember ? 'MEMBER' : 'GUEST',
    user_id: selectedUserId,
    customerPhone: customerPhone || null,
    voucherCode: voucherCode || null,
    items,
    note: String(formData.get('note') || ''),
    used_points: Number(formData.get('used_points') || 0)
  };

  return api('/api/orders', {
    method: 'POST',
    body: JSON.stringify(body)
  }).then(() => {
    toast('success', 'Đã tạo đơn hàng', 'Đơn hàng mới đã được gửi tới backend.');
    state.modal = null;
    return reloadAfterMutation();
  });
}

function submitReservationForm(form) {
  const formData = new FormData(form);
  const body = {
    guestName: String(formData.get('guestName') || ''),
    guestPhone: String(formData.get('guestPhone') || ''),
    reservationTime: String(formData.get('reservationTime') || ''),
    numberOfGuests: Number(formData.get('numberOfGuests') || 1),
    note: String(formData.get('note') || '')
  };

  const userId = formData.get('user_id');
  if (userId) {
    body.user_id = Number(userId);
  }

  return api('/api/reservations', {
    method: 'POST',
    body: JSON.stringify(body)
  }).then(() => {
    toast('success', 'Đã tạo đặt bàn', 'Lịch đặt mới đã được lưu thành công.');
    state.modal = null;
    return reloadAfterMutation();
  });
}

function submitTableBulkForm(form) {
  const formData = new FormData(form);
  const raw = String(formData.get('tableBulkJson') || '');
  const tables = safeParseJson(raw);
  if (!Array.isArray(tables)) {
    throw new Error('JSON phải là một mảng các bàn.');
  }

  return api('/api/tables/bulk', {
    method: 'POST',
    body: JSON.stringify(tables)
  }).then(() => {
    toast('success', 'Đã nạp bàn', 'Danh sách bàn đã được đồng bộ vào backend.');
    state.modal = null;
    return reloadAfterMutation();
  });
}

function addOrderItem() {
  const list = app.querySelector('[data-order-items]');
  if (!list) return;
  const index = list.querySelectorAll('[data-order-item]').length;
  const wrapper = document.createElement('div');
  wrapper.innerHTML = renderOrderItemRow(index, { product_id: state.data.products?.[0]?.id || '', quantity: 1, note: '' });
  list.appendChild(wrapper.firstElementChild);
}

function removeOrderItem(row) {
  if (!row) return;
  const list = row.parentElement;
  if (!list || list.querySelectorAll('[data-order-item]').length <= 1) {
    toast('warning', 'Không thể xóa hết món', 'Đơn hàng cần ít nhất một món.');
    return;
  }
  row.remove();
}

async function deleteRecord(view, id) {
  const message = view === 'reviews'
    ? 'Bạn chắc chắn muốn xóa đánh giá này?'
    : `Bạn chắc chắn muốn xóa ${VIEW_META[view].title.toLowerCase()} #${id}?`;

  const confirmed = await window.uiConfirm(message, { title: 'Xác nhận xóa', danger: true, confirmText: 'Xóa bản ghi' });
  if (!confirmed) return;

  const config = ENTITY_CONFIGS[view];
  if (view === 'reviews') {
    await api(`/api/reviews/${id}`, { method: 'DELETE' });
  } else {
    await api(`${config.endpoint}/${id}`, { method: 'DELETE' });
  }

  toast('success', 'Đã xóa bản ghi', `${VIEW_META[view].title} đã được xóa thành công.`);
  await reloadAfterMutation();
}

async function simpleAction(path, options, successMessage) {
  await api(path, options);
  toast('success', 'Hoàn tất', successMessage);
  await reloadAfterMutation();
}

async function reloadAfterMutation() {
  state.loading = true;
  render();
  await loadAllData();
  state.loading = false;
  render();
}

function openAdminCheckoutModal(orderId, tableNumber, customerName, amount, itemsCount, status) {
  const st = String(status || '').toUpperCase();
  if (st && st !== 'READY' && st !== 'COMPLETED') {
    toast('amber', 'Chưa thể thanh toán', `Đơn hàng #${orderId} chưa hoàn thành chế biến! (Trạng thái: ${st}). Vui lòng chờ Bếp nấu xong (READY) trước khi thanh toán.`);
    return;
  }

  state.checkoutOrderId = orderId;
  state.checkoutAmount = Number(amount || 0);

  const tableText = tableNumber ? `Bàn #${tableNumber}` : 'Mang đi / Chưa gán bàn';

  if (document.querySelector('#payment-modal-title')) document.querySelector('#payment-modal-title').textContent = `💳 Thanh toán Đơn hàng #${orderId}`;
  if (document.querySelector('#payment-modal-sub')) document.querySelector('#payment-modal-sub').textContent = `Vị trí: ${tableText} • Khách hàng: ${customerName}`;
  if (document.querySelector('#payment-modal-amount')) document.querySelector('#payment-modal-amount').textContent = formatCurrency(amount);
  if (document.querySelector('#payment-modal-items-count')) document.querySelector('#payment-modal-items-count').textContent = `${itemsCount || 0} món ăn trong đơn hàng`;

  if (document.querySelector('#cash-given-input')) document.querySelector('#cash-given-input').value = '';
  if (document.querySelector('#cash-change-text')) document.querySelector('#cash-change-text').textContent = '0 ₫';

  switchAdminPaymentTab('cash');

  const modalEl = document.querySelector('#staff-payment-modal');
  if (modalEl) modalEl.classList.remove('hidden');
}

function switchAdminPaymentTab(tab) {
  state.paymentTab = tab;
  const cashBtn = document.querySelector('#tab-pay-cash');
  const payosBtn = document.querySelector('#tab-pay-payos');
  const cashPanel = document.querySelector('#panel-pay-cash');
  const payosPanel = document.querySelector('#panel-pay-payos');

  if (tab === 'cash') {
    if (cashBtn) cashBtn.className = 'btn btn-primary';
    if (payosBtn) payosBtn.className = 'btn btn-secondary';
    if (cashPanel) cashPanel.classList.remove('hidden');
    if (payosPanel) payosPanel.classList.add('hidden');
  } else {
    if (cashBtn) cashBtn.className = 'btn btn-secondary';
    if (payosBtn) payosBtn.className = 'btn btn-primary';
    if (cashPanel) cashPanel.classList.add('hidden');
    if (payosPanel) payosPanel.classList.remove('hidden');

    initAdminPayOSCheckout(state.checkoutOrderId);
  }
}

async function initAdminPayOSCheckout(orderId) {
  if (!orderId) return;
  const qrImg = document.querySelector('#payos-qr-image');
  const statusTxt = document.querySelector('#payos-qr-status');
  const codeTxt = document.querySelector('#payos-order-code');
  const webBtn = document.querySelector('#btn-open-payos-url');
  const checkBtn = document.querySelector('#btn-check-payos-status');

  if (statusTxt) statusTxt.textContent = '⏳ Đang tạo mã QR chuyển khoản...';

  const payosData = await generatePayOSQRUrl(orderId, state.checkoutAmount);
  if (qrImg) qrImg.src = payosData.qrUrl;

  if (payosData.provider === 'VIETQR_DIRECT') {
    if (statusTxt) statusTxt.textContent = `🟢 Mã VietQR ${payosData.bankName || 'Vietcombank'} đã sẵn sàng (${formatCurrency(payosData.amount ?? state.checkoutAmount)})`;
    if (codeTxt) codeTxt.textContent = `${payosData.bankName || 'Vietcombank'} • STK: ${payosData.accountNo || ''} • ${payosData.accountName || ''} • ND: ${payosData.description || ''}`;
    if (webBtn) webBtn.style.display = 'none';
    if (checkBtn) checkBtn.style.display = 'none';
  } else {
    if (statusTxt) statusTxt.textContent = `🟢 Mã QR PayOS đã sẵn sàng (Số HĐ: ${payosData.orderCode})`;
    if (codeTxt) codeTxt.textContent = `PAYOS-CODE: ${payosData.orderCode}`;
    if (webBtn && payosData.checkoutUrl) {
      webBtn.href = payosData.checkoutUrl;
      webBtn.style.display = 'inline-flex';
    } else if (webBtn) {
      webBtn.style.display = 'none';
    }
    if (checkBtn) checkBtn.style.display = 'inline-flex';
  }
}

// Global Document Handlers for Admin Payment Modal
document.addEventListener('click', async event => {
  if (event.target.closest('#close-staff-payment-modal')) {
    const modalEl = document.querySelector('#staff-payment-modal');
    if (modalEl) modalEl.classList.add('hidden');
    return;
  }

  if (event.target.closest('#tab-pay-cash')) {
    switchAdminPaymentTab('cash');
    return;
  }
  if (event.target.closest('#tab-pay-payos')) {
    switchAdminPaymentTab('payos');
    return;
  }

  if (event.target.closest('#btn-confirm-cash-paid')) {
    if (!state.checkoutOrderId) return;
    const cashInput = document.querySelector('#cash-given-input');
    const rawVal = cashInput ? String(cashInput.value).trim() : '';
    const amount = Number(state.checkoutAmount || 0);

    if (rawVal === '') {
      toast('danger', 'Chưa nhập tiền khách đưa', 'Vui lòng nhập số tiền khách đưa trước khi xác nhận thanh toán tiền mặt!');
      if (cashInput) cashInput.focus();
      return;
    }

    const given = Number(rawVal);
    if (!Number.isFinite(given) || given < 0) {
      toast('danger', 'Số tiền không hợp lệ', 'Vui lòng nhập số tiền khách đưa hợp lệ!');
      if (cashInput) cashInput.focus();
      return;
    }

    if (given < amount) {
      const shortage = amount - given;
      toast('danger', 'Khách chưa đưa đủ tiền', `Tổng hóa đơn ${formatCurrency(amount)}, khách đưa ${formatCurrency(given)} (còn thiếu ${formatCurrency(shortage)}).`);
      if (cashInput) cashInput.focus();
      return;
    }

    try {
      await api(`/api/orders/${state.checkoutOrderId}/pay`, {
        method: 'PUT',
        body: JSON.stringify({ paymentMethod: 'CASH', cashGiven: given })
      });
      toast('success', 'Thanh toán thành công', `Đơn hàng #${state.checkoutOrderId} đã được thu tiền mặt. Tiền thừa trả khách: ${formatCurrency(given - amount)}`);
      const modalEl = document.querySelector('#staff-payment-modal');
      if (modalEl) modalEl.classList.add('hidden');
      await reloadAfterMutation();
    } catch (err) {
      toast('danger', 'Lỗi thanh toán', err.message || 'Không thể thanh toán tiền mặt');
    }
    return;
  }

  if (event.target.closest('#btn-confirm-transfer-paid')) {
    if (!state.checkoutOrderId) return;
    try {
      await api(`/api/orders/${state.checkoutOrderId}/pay`, {
        method: 'PUT',
        body: JSON.stringify({ paymentMethod: 'PAYOS' })
      });
      toast('success', 'Thanh toán thành công', `Đơn hàng #${state.checkoutOrderId} đã được xác nhận thanh toán PayOS / QR.`);
      const modalEl = document.querySelector('#staff-payment-modal');
      if (modalEl) modalEl.classList.add('hidden');
      await reloadAfterMutation();
    } catch (err) {
      toast('danger', 'Lỗi thanh toán', err.message || 'Không thể thanh toán chuyển khoản');
    }
    return;
  }

  if (event.target.closest('#btn-check-payos-status')) {
    if (!state.checkoutOrderId) return;
    try {
      const res = await api(`/api/payos/order-status/${state.checkoutOrderId}`);
      if (res.status === 'PAID') {
        toast('success', 'PayOS Thành công', res.message || `Đơn hàng #${state.checkoutOrderId} đã được thanh toán qua PayOS!`);
        const modalEl = document.querySelector('#staff-payment-modal');
        if (modalEl) modalEl.classList.add('hidden');
        await reloadAfterMutation();
      } else {
        toast('info', 'Trạng thái thanh toán', res.message || `Trạng thái: ${res.payosStatus || res.status}`);
      }
    } catch (err) {
      toast('danger', 'Lỗi kiểm tra', err.message || 'Không thể kiểm tra PayOS');
    }
    return;
  }
});

document.addEventListener('input', event => {
  if (event.target.id === 'cash-given-input') {
    const rawVal = String(event.target.value || '').trim();
    const amount = Number(state.checkoutAmount || 0);
    const changeEl = document.querySelector('#cash-change-text');
    if (!changeEl) return;
    if (rawVal === '') {
      changeEl.textContent = '0 ₫';
      changeEl.style.color = '#64748b';
      return;
    }
    const given = Number(rawVal);
    if (!Number.isFinite(given) || given < amount) {
      const shortage = Math.max(0, amount - (Number.isFinite(given) ? given : 0));
      changeEl.textContent = `Còn thiếu ${formatCurrency(shortage)}`;
      changeEl.style.color = '#dc2626';
    } else {
      changeEl.textContent = formatCurrency(given - amount);
      changeEl.style.color = '#15803d';
    }
  }
});

const initialViewParam = new URLSearchParams(window.location.search).get('view');
if (initialViewParam && VIEW_META[initialViewParam]) {
  state.activeView = initialViewParam;
}
render();
boot();
