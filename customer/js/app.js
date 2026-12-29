const API_BASE = window.location.origin;
const TOKEN_KEY = 'appdatmon_customer_token';
const USER_KEY = 'appdatmon_customer_user';
const app = document.getElementById('app');

/*==================================================
                AUTH
==================================================*/

function getCurrentUser(){

    return JSON.parse(

        localStorage.getItem(USER_KEY)

        || "null"

    );

}

function isLogin(){

    return !!localStorage.getItem(

        TOKEN_KEY

    );

}


async function login(account,password){

    try{

        const result = await api(

            "/api/auth/login",

            {

                method:"POST",

                body:JSON.stringify({

                    account,

                    password

                })

            }

        );

        localStorage.setItem(

            TOKEN_KEY,

            result.token

        );

        localStorage.setItem(

            USER_KEY,

            JSON.stringify(result.user)

        );

        state.user = result.user;

        state.token = result.token;

        showToast(

            result.message ||

            "Đăng nhập thành công"

        );

        setTimeout(()=>{

            location.href="index.html";

        },500);

    }

    catch(error){

        showToast(

            error.message

        );

    }

}


async function register(data){

    try{

        const result = await api(

            "/api/auth/register",

            {

                method:"POST",

                body:JSON.stringify(data)

            }

        );

        showToast(

            result.message ||

            "Đăng ký thành công"

        );

        setTimeout(()=>{

            location.reload();

        },700);

    }

    catch(error){

        showToast(

            error.message

        );

    }

}


function logout(){

    localStorage.removeItem(

        TOKEN_KEY

    );

    localStorage.removeItem(

        USER_KEY

    );

    state.user = null;

    state.token = "";

    showToast(

        "Đăng xuất thành công"

    );

    setTimeout(()=>{

        location.href="login.html";

    },500);

}

/*==================================================
                    UPDATE HEADER
==================================================*/

function updateHeader() {

    const user = getCurrentUser();

    const username =
        document.getElementById("username");

    const loginBtn =
        document.getElementById("loginBtn");

    const settingsLink =
        document.querySelector(".settings-link");

    const pointsHeader =
        document.getElementById("pointsHeader");


    /*==================================================
                    CHƯA ĐĂNG NHẬP
    ==================================================*/

    if (!user) {

        if (username) {
            username.textContent = "Khách";
            username.style.removeProperty("display");
            username.onclick = null;
        }

        if (pointsHeader) {
            pointsHeader.style.setProperty("display", "none", "important");
        }

        if (settingsLink) {
            settingsLink.style.setProperty("display", "none", "important");
        }

        if (loginBtn) {
            loginBtn.style.removeProperty("display");
            loginBtn.textContent = "Đăng nhập";
            loginBtn.href = "login.html";
            loginBtn.onclick = null;
        }

        return;
    }


    /*==================================================
                    ĐÃ ĐĂNG NHẬP
       Header chỉ giữ Điểm + Cài đặt/Tài khoản gọn đẹp;
       Đăng xuất thực hiện bên trong trang Tài khoản (setting.html)
    ==================================================*/

    if (username) {
        username.textContent =
            user.fullName ||
            user.username ||
            "Khách";
        username.style.cursor = "pointer";
        username.title = "Mở trang tài khoản";
        username.onclick = () => { window.location.href = "setting.html"; };
    }

    if (pointsHeader) {
        pointsHeader.style.removeProperty("display");
    }

    if (settingsLink) {
        settingsLink.style.removeProperty("display");
        settingsLink.title = `Tài khoản: ${user.fullName || user.username || "Thành viên"}`;
    }

    if (loginBtn) {
        loginBtn.style.setProperty("display", "none", "important");
        loginBtn.onclick = null;
    }

}
window.updateHeader = updateHeader;



function requireLogin(){

    if(!isLogin()){

        location.href="login.html";

    }

}



const state = {
  user: JSON.parse(localStorage.getItem(USER_KEY) || 'null'),
  token: localStorage.getItem(TOKEN_KEY) || '',
  authMode: 'login',
  loading: false,
  products: [],
  categories: [],
  table: null,
  cart: [],
  error: '',
  success: '',
  tableQr: '',
  tableInput: '',
  selectedCategory: '',
  searchTerm: ''
};

function showToast(message, type = 'info') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2200);
}

function setMessage(type, message) {
  state.error = type === 'error' ? message : '';
  state.success = type === 'success' ? message : '';
  render();
}

async function api(path, options = {}) {
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(state.token ? { Authorization: `Bearer ${state.token}` } : {})
  };
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Yêu cầu thất bại');
  return data;
}

async function loadInitialData() {
  try {
    const [productsRes, categoriesRes] = await Promise.all([
      api('/api/products?available=true'),
      api('/api/categories')
    ]);
    state.products = productsRes || [];
    state.categories = categoriesRes || [];
  } catch (error) {
    console.error(error);
    showToast('Không thể tải menu. Vui lòng thử lại.');
  }
}

function getTableFromQr() {
  const params = new URLSearchParams(window.location.search);
  const qr = params.get('qr') || params.get('table') || state.tableQr;
  if (qr) {
    return qr;
  }
  return '';
}

async function loadTableByQr(qr) {
  if (!qr) return;
  try {
    state.table = await api(`/api/tables/qr/${encodeURIComponent(qr)}`);
    state.tableInput = qr;
    state.tableQr = qr;
  } catch (error) {
    state.table = null;
    showToast(error.message);
  }
}

async function loadTableFromInput() {
  const qr = state.tableInput.trim();
  if (!qr) {
    showToast('Vui lòng nhập mã QR bàn trước');
    return;
  }
  try {
    await loadTableByQr(qr);
    render();
    showToast(`Đã tải bàn ${state.table?.tableNumber || state.table?.id || qr}`);
  } catch (error) {
    showToast(error.message);
  }
}

function getFilteredProducts() {
  const search = state.searchTerm.trim().toLowerCase();
  return state.products.filter((product) => {
    const matchesCategory = !state.selectedCategory || String(product.category_id) === String(state.selectedCategory);
    const matchesSearch = !search || product.name?.toLowerCase().includes(search) || product.description?.toLowerCase().includes(search);
    return matchesCategory && matchesSearch;
  });
}


function addToCart(product) {
  const existing = state.cart.find(item => item.id === product.id);
  if (existing) {
    existing.quantity += 1;
  } else {
    state.cart.push({ id: product.id, name: product.name, price: Number(product.price), quantity: 1 });
  }
  render();
}

function changeQuantity(productId, delta) {
  const item = state.cart.find(i => i.id === productId);
  if (!item) return;
  item.quantity += delta;
  if (item.quantity <= 0) {
    state.cart = state.cart.filter(i => i.id !== productId);
  }
  render();
}

async function submitOrder() {
  if (!state.table?.id) {
    showToast('Vui lòng quét hoặc chọn bàn trước khi đặt món');
    return;
  }
  if (!state.cart.length) {
    showToast('Giỏ hàng đang trống');
    return;
  }

  try {
    const payload = {
      table_id: state.table.id,
      items: state.cart.map(item => ({ product_id: item.id, quantity: item.quantity })),
      note: 'Đặt món từ giao diện QR'
    };
    const data = await api('/api/orders', { method: 'POST', body: JSON.stringify(payload) });
    state.cart = [];
    render();
    showToast(data.message || 'Đặt món thành công');
  } catch (error) {
    showToast(error.message);
  }
}


/*==================================================
                LOAD COMMON HEADER
==================================================*/

async function loadHeader() {

    const container =
        document.getElementById(
            "header-container"
        );

    if (!container) {
        return;
    }

    try {

        const response =
            await fetch("./header.html?v=2.6.0");

        if (!response.ok) {

            throw new Error(
                "Không thể tải header"
            );

        }

        container.innerHTML =
    await response.text();

updateHeader();
setupMobileNav();
highlightActiveNavLink();

// Load điểm sau khi header đã được render
await loadHeaderPoints();

if (
    typeof setupQrEvents === "function"
) {

    setupQrEvents();

}

    }

    catch (error) {

        console.error(
            "Header error:",
            error
        );

    }

}


/*==================================================
                MOBILE NAV MENU (MP-01)
==================================================*/
function setupMobileNav() {
    const toggleBtn = document.getElementById("mobileMenuToggle");
    const nav = document.getElementById("mainNav") || document.querySelector(".header nav");
    const headerEl = document.querySelector(".header");
    if (!toggleBtn || !nav) return;

    if (headerEl) {
        headerEl.style.overflow = "visible";
    }

    const closeMenu = () => {
        nav.classList.remove("mobile-open");
        toggleBtn.setAttribute("aria-expanded", "false");
        const icon = toggleBtn.querySelector("i");
        if (icon) icon.className = "fa-solid fa-bars";
    };

    toggleBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (headerEl) headerEl.style.overflow = "visible";
        const isOpen = nav.classList.toggle("mobile-open");
        toggleBtn.setAttribute("aria-expanded", String(isOpen));
        const icon = toggleBtn.querySelector("i");
        if (icon) icon.className = isOpen ? "fa-solid fa-xmark" : "fa-solid fa-bars";
    });

    nav.querySelectorAll("a").forEach(link => {
        link.addEventListener("click", closeMenu);
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && nav.classList.contains("mobile-open")) {
            closeMenu();
            toggleBtn.focus();
        }
    });

    document.addEventListener("click", (e) => {
        if (nav.classList.contains("mobile-open") && !nav.contains(e.target) && !toggleBtn.contains(e.target)) {
            closeMenu();
        }
    });
}

/*==================================================
        ACTIVE TAB HIGHLIGHT & SMOOTH TRANSITION
==================================================*/
function highlightActiveNavLink() {
    const navs = [
        document.getElementById("mainNav") || document.querySelector(".header nav"),
        document.getElementById("mobileQuickNav")
    ].filter(Boolean);
    if (!navs.length) return;

    const pathFile = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    navs.forEach(nav => {
        const links = nav.querySelectorAll("a");
        links.forEach(a => {
            a.classList.remove("nav-active");
            a.removeAttribute("aria-current");
            const href = (a.getAttribute("href") || "").toLowerCase().split("#")[0];
            if (pathFile === "order.html" && (a.id === "qrNavLink" || a.id === "mobileQrQuickLink")) {
                a.classList.add("nav-active");
                a.setAttribute("aria-current", "page");
            } else if (href && href !== "#" && (href === pathFile || (pathFile === "" && href === "index.html"))) {
                a.classList.add("nav-active");
                a.setAttribute("aria-current", "page");
            }
        });
    });

    // Tự động cuộn tab đang mở vào giữa thanh điều hướng nhanh trên Mobile
    const activeQuick = document.querySelector("#mobileQuickNav a.nav-active");
    if (activeQuick && typeof activeQuick.scrollIntoView === "function") {
        setTimeout(() => {
            activeQuick.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
        }, 60);
    }
}

/*==================================================
                QR BUTTON EVENTS
==================================================*/

document.addEventListener("click", function (e) {

    /* HEADER / FOOTER / INDEX - QUÉT QR */

    const qrTrigger = e.target.closest("#qrNavLink, #mobileQrQuickLink, #openQrBtn, #footerQrLink");
    if (qrTrigger) {
        e.preventDefault();
        // Nếu đang ở trang khác không phải order.html và bấm mục "Quét QR" trên header/quick-nav,
        // hoặc trang hiện tại không nhúng #qrModal -> chuyển thẳng sang order.html#open-qr để bật khung quét ngay
        const isOrderPage = window.location.pathname.toLowerCase().endsWith("order.html");
        const isHeaderNavQr = qrTrigger.id === "qrNavLink" || qrTrigger.id === "mobileQrQuickLink";
        if ((isHeaderNavQr && !isOrderPage) || typeof openQrScanner !== "function" || !document.getElementById("qrModal")) {
            window.location.href = "order.html#open-qr";
            return;
        }
        openQrScanner(qrTrigger);
        return;
    }

    /* ĐÓNG MODAL */

    const closeBtn = e.target.closest("#closeQrModal");
    if (closeBtn) {
        e.preventDefault();
        if (typeof closeQrScanner === "function") closeQrScanner();
        return;
    }

    /* CLICK NỀN MODAL */

    if (e.target.classList.contains("qr-modal-overlay")) {
        if (typeof closeQrScanner === "function") closeQrScanner();
    }

});


/*==================================================
                    START APP
==================================================*/

document.addEventListener(
    "DOMContentLoaded",
    async () => {
        // MP-07 (Chrome): Nếu mở URL có sẵn ?qr=... hoặc ?table=... trên Trang chủ, chuyển thẳng sang order.html để xác thực bàn & gọi món
        const path = window.location.pathname.toLowerCase();
        const params = new URLSearchParams(window.location.search);
        const qrParam = params.get("qr") || params.get("table") || params.get("tableId");
        if (qrParam && (path.endsWith("/") || path.endsWith("/customer") || path.endsWith("/customer/") || path.endsWith("index.html"))) {
            window.location.href = `order.html?qr=${encodeURIComponent(qrParam)}`;
            return;
        }

        await loadHeader();

        if (window.location.hash === "#open-qr" && typeof openQrScanner === "function") {
            openQrScanner();
            try {
                history.replaceState(null, "", window.location.pathname + window.location.search);
            } catch (_) {}
        }
    }
);


/*==================================================
                LOAD HEADER POINTS
==================================================*/

async function loadHeaderPoints() {

    const headerPoints =
        document.getElementById("headerPoints");

    if (!headerPoints) {
        return;
    }

    headerPoints.textContent = "0";

    const token =
        localStorage.getItem(
            "appdatmon_customer_token"
        );

    if (!token) {
        return;
    }

    try {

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

        // Lỗi 6: Nếu token hết hạn / 401 -> tự dọn phiên đăng nhập cũ
        if (response.status === 401) {
            localStorage.removeItem(TOKEN_KEY);
            localStorage.removeItem(USER_KEY);
            state.token = "";
            state.user = null;
            updateHeader();
            return;
        }

        if (!response.ok) {
            return;
        }

        const data = await response.json();
        const pts = data.points ?? 0;
        const userObj = getCurrentUser();
        const tier = data.tier || userObj?.tier || "";
        const safeTier = String(tier).replace(/[<>&"']/g, "");
        headerPoints.innerHTML = safeTier
            ? `${Number(pts).toLocaleString("vi-VN")}<span class="header-tier-sep"> • ${safeTier}</span>`
            : Number(pts).toLocaleString("vi-VN");

    } catch (error) {
        console.error("Không thể tải điểm header:", error);
        headerPoints.textContent = "0";
    }
}


/*==================================================
            WIDGET CHATBOT AI FUTURESUSHI
  (Lưu lịch sử theo phiên user + Responsive 320x420 + A11y)
==================================================*/
(function () {
    function getChatStorageKey() {
        try {
            const u = JSON.parse(localStorage.getItem(USER_KEY) || "null");
            if (u && u.id) return `appdatmon_chat_history_user_${u.id}`;
        } catch (_) {}
        return "appdatmon_chat_history_guest";
    }

    function loadSavedHistory() {
        try {
            const raw = localStorage.getItem(getChatStorageKey());
            const parsed = JSON.parse(raw || "[]");
            return Array.isArray(parsed) ? parsed.slice(-30) : [];
        } catch (_) {
            return [];
        }
    }

    function saveHistory(list) {
        try {
            localStorage.setItem(getChatStorageKey(), JSON.stringify(list.slice(-30)));
        } catch (_) {}
    }

    function initChatbotWidget() {
        if (document.getElementById('cbw-button')) return;

        const style = document.createElement('style');
        style.textContent = `
            #cbw-button {
                position: fixed; right: 18px; bottom: 18px; z-index: 9999;
                width: 56px; height: 56px; border-radius: 50%;
                background: linear-gradient(135deg, var(--accent, #d62828), var(--accent-light, #ff595e));
                color: #fff; border: 2px solid rgba(255,255,255,.2);
                font-size: 24px; cursor: pointer; touch-action: manipulation;
                box-shadow: 0 8px 24px rgba(214, 40, 40, .42);
                display: flex; align-items: center; justify-content: center;
                transition: transform .2s ease, box-shadow .2s ease;
            }
            #cbw-button:hover {
                transform: scale(1.07);
                box-shadow: 0 12px 28px rgba(214, 40, 40, .55);
            }
            #cbw-panel {
                position: fixed; right: 18px; bottom: 84px; z-index: 10000;
                width: min(375px, calc(100vw - 24px));
                height: min(520px, calc(100dvh - 104px));
                max-height: calc(100dvh - 20px);
                display: none; flex-direction: column;
                background: var(--panel, #18181b);
                border: 1px solid var(--line, #34343a);
                border-radius: 18px; overflow: hidden;
                box-shadow: 0 18px 46px rgba(0,0,0,.6);
                font-family: inherit;
                overscroll-behavior: contain;
            }
            #cbw-panel.open { display: flex; }
            #cbw-header {
                background: linear-gradient(135deg, var(--accent, #d62828), #b91c1c);
                color: #fff; padding: 11px 13px; flex-shrink: 0;
                display: flex; align-items: center; justify-content: space-between;
                font-weight: 700; font-size: 14px; gap: 6px;
            }
            #cbw-header-title { display: flex; align-items: center; gap: 7px; min-width: 0; }
            #cbw-header-actions { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
            #cbw-badge {
                font-size: 10px; font-weight: 700; padding: 2px 7px;
                border-radius: 99px; background: rgba(255,255,255,.22);
            }
            #cbw-clear, #cbw-close {
                background: rgba(255,255,255,.14); border: none; color: #fff;
                border-radius: 8px; cursor: pointer; line-height: 1; touch-action: manipulation;
                padding: 6px 9px; font-size: 13px;
            }
            #cbw-close { font-size: 18px; padding: 4px 9px; }
            #cbw-clear:hover, #cbw-close:hover { background: rgba(255,255,255,.28); }
            #cbw-quick {
                display: flex; flex-wrap: nowrap; overflow-x: auto; gap: 6px; flex-shrink: 0;
                padding: 8px 10px; border-bottom: 1px solid var(--line, #34343a);
                background: rgba(255,255,255,.025);
                -webkit-overflow-scrolling: touch; scrollbar-width: none;
            }
            #cbw-quick::-webkit-scrollbar { display: none; }
            .cbw-chip {
                font-size: 12px; padding: 6px 10px; border-radius: 99px; white-space: nowrap; flex-shrink: 0;
                background: var(--panel-soft, #222225); color: #e4e4e7; touch-action: manipulation;
                border: 1px solid var(--line, #34343a); cursor: pointer; transition: .2s;
            }
            .cbw-chip:hover { border-color: var(--accent, #d62828); color: #fff; }
            #cbw-messages {
                flex: 1 1 auto; overflow-y: auto; padding: 12px; display: flex;
                flex-direction: column; gap: 10px; min-height: 90px;
                overscroll-behavior: contain; -webkit-overflow-scrolling: touch;
            }
            .cbw-msg {
                max-width: 90%; padding: 10px 13px; border-radius: 14px;
                font-size: 13.5px; line-height: 1.58; white-space: pre-wrap; word-break: break-word;
            }
            .cbw-msg.user {
                align-self: flex-end;
                background: linear-gradient(135deg, var(--accent, #d62828), var(--accent-light, #ff595e));
                color: #fff; border-bottom-right-radius: 4px;
            }
            .cbw-msg.bot {
                align-self: flex-start;
                background: var(--panel-soft, #232329);
                color: var(--text, #f4f4f5);
                border: 1px solid rgba(255,255,255,.09);
                border-bottom-left-radius: 4px;
            }
            .cbw-msg.bot strong { color: #fde047; font-weight: 700; }
            .cbw-step-badge {
                display: inline-block; background: rgba(214,40,40,0.25); color: #fca5a5;
                border: 1px solid rgba(214,40,40,0.45); border-radius: 6px;
                padding: 1px 6px; font-weight: 700; font-size: 12px; margin-right: 4px;
            }
            .cbw-msg.typing { opacity: .75; font-style: italic; }
            #cbw-inputRow {
                display: flex; align-items: center; gap: 7px; flex-shrink: 0;
                padding: 9px 10px; border-top: 1px solid var(--line, #34343a);
                background: #141417;
                padding-bottom: max(9px, env(safe-area-inset-bottom));
            }
            /* font-size >= 16px ngăn iOS Safari & Mobile tự động zoom toàn trang khi chạm vào ô nhập */
            #cbw-input {
                flex: 1; min-width: 0; border: 1px solid var(--line, #34343a); border-radius: 11px;
                background: var(--panel-soft, #222225); color: var(--text, #fff);
                padding: 9px 12px; font-size: 16px !important; line-height: 1.35; outline: none;
            }
            #cbw-input:focus { border-color: var(--accent, #d62828); }
            #cbw-send {
                border: none; border-radius: 11px; touch-action: manipulation;
                background: var(--gold, #f4b400); color: #111;
                padding: 10px 14px; cursor: pointer; font-weight: 800; font-size: 14px;
                flex-shrink: 0;
            }
            #cbw-send:disabled { opacity: .5; cursor: not-allowed; }
            @media (max-width: 640px) {
                #cbw-button { right: 14px; bottom: 14px; width: 52px; height: 52px; }
                #cbw-panel {
                    left: 8px; right: 8px; bottom: 8px;
                    width: auto; max-width: none;
                    height: min(78dvh, 520px);
                    max-height: calc(100dvh - 16px);
                    border-radius: 16px;
                }
            }
            @media (max-height: 460px) {
                #cbw-quick { display: none; }
                #cbw-panel { bottom: 6px; max-height: calc(100dvh - 12px); }
            }
        `;
        document.head.appendChild(style);

        const button = document.createElement('button');
        button.id = 'cbw-button';
        button.type = 'button';
        button.title = 'Trợ lý AI FutureSuShi';
        button.setAttribute('aria-label', 'Mở trợ lý AI FutureSuShi');
        button.setAttribute('aria-expanded', 'false');
        button.innerHTML = '🤖';
        document.body.appendChild(button);

        const panel = document.createElement('div');
        panel.id = 'cbw-panel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Hộp thoại Trợ lý AI FutureSuShi');
        panel.innerHTML = `
            <div id="cbw-header">
                <div id="cbw-header-title">
                    <span>🍣 Trợ lý AI FutureSuShi</span>
                    <span id="cbw-badge">AI</span>
                </div>
                <div id="cbw-header-actions">
                    <button type="button" id="cbw-clear" title="Xóa lịch sử chat" aria-label="Xóa lịch sử hội thoại">🗑️</button>
                    <button type="button" id="cbw-close" title="Đóng" aria-label="Đóng hộp thoại chat">×</button>
                </div>
            </div>
            <div id="cbw-quick">
                <button type="button" class="cbw-chip" data-q="Hạng thành viên của tôi là gì và các mốc lên hạng như thế nào?">🏆 Hạng & Điểm</button>
                <button type="button" class="cbw-chip" data-q="Thực đơn hôm nay có món gì ngon và giá bao nhiêu?">🍣 Thực đơn</button>
                <button type="button" class="cbw-chip" data-q="Hướng dẫn tôi cách đặt bàn trực tuyến từng bước">📅 Cách đặt bàn</button>
                <button type="button" class="cbw-chip" data-q="Hiện tại có mã giảm giá voucher nào không?">🎟️ Voucher</button>
                <button type="button" class="cbw-chip" data-q="Bây giờ nhà hàng còn bàn trống không?">🪑 Bàn trống</button>
            </div>
            <div id="cbw-messages" role="log" aria-live="polite" aria-relevant="additions"></div>
            <div id="cbw-inputRow">
                <input id="cbw-input" type="text" enterkeyhint="send" autocomplete="off" aria-label="Nhập câu hỏi cho trợ lý AI FutureSuShi" placeholder="Hỏi về món ăn, hạng thẻ, đặt bàn..." />
                <button type="button" id="cbw-send">Gửi</button>
            </div>
        `;
        document.body.appendChild(panel);

        const messagesBox = panel.querySelector('#cbw-messages');
        const input = panel.querySelector('#cbw-input');
        const sendBtn = panel.querySelector('#cbw-send');
        const closeBtn = panel.querySelector('#cbw-close');
        const clearBtn = panel.querySelector('#cbw-clear');

        let history = loadSavedHistory();

        function formatChatTextSafe(rawText) {
            const escaped = String(rawText || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
            return escaped
                .replace(/^###\s+(.+)$/gm, '<div style="font-weight:800;color:#facc15;margin:4px 0 2px;">$1</div>')
                .replace(/\*\*(Bước\s*\d+:?)\*\*/gi, '<span class="cbw-step-badge">$1</span>')
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                .replace(/\*(.+?)\*/g, '<em style="color:#cbd5e1;">$1</em>')
                .replace(/`([^`]+)`/g, '<code style="background:rgba(255,255,255,.12);color:#fde047;padding:1px 6px;border-radius:5px;font-weight:700;">$1</code>')
                .replace(/^\s*[-*]\s+/gm, '• ')
                .replace(/^---+$/gm, '<hr style="border:0;border-top:1px solid rgba(255,255,255,.12);margin:6px 0;">');
        }

        function addMessage(role, text, extraClass = '') {
            const div = document.createElement('div');
            div.className = `cbw-msg ${role} ${extraClass}`.trim();
            if (role === 'bot' && !extraClass.includes('typing')) {
                div.innerHTML = formatChatTextSafe(text);
            } else {
                div.textContent = text;
            }
            messagesBox.appendChild(div);
            messagesBox.scrollTop = messagesBox.scrollHeight;
            return div;
        }

        function renderInitialMessages() {
            messagesBox.innerHTML = '';
            const currentUser = getCurrentUser();
            const greetingName = currentUser?.fullName ? ` **${currentUser.fullName}**` : '';
            addMessage('bot', `Xin chào${greetingName}! Mình là trợ lý AI của **FutureSuShi** 🍣.\nBạn muốn xem **Thực đơn**, **Hạng thành viên & Điểm**, **Hướng dẫn đặt bàn (08:00–21:00)** hay **Mã giảm giá Voucher**?`);
            history.forEach(item => {
                if (item && item.role && item.text) {
                    addMessage(item.role === 'user' ? 'user' : 'bot', item.text);
                }
            });
        }

        renderInitialMessages();

        // Đồng bộ kích thước khung chat với bàn phím ảo trên Mobile (VisualViewport API)
        function syncChatbotViewport() {
            if (!panel.classList.contains('open')) return;
            const isMobile = window.innerWidth <= 640;
            if (!isMobile || !window.visualViewport) {
                panel.style.top = '';
                panel.style.height = '';
                panel.style.bottom = '';
                return;
            }
            const vv = window.visualViewport;
            const availH = Math.max(240, Math.floor(vv.height - 14));
            const targetH = Math.min(520, availH);
            const topPos = Math.max(6, Math.floor(vv.offsetTop + vv.height - targetH - 7));
            panel.style.bottom = 'auto';
            panel.style.top = `${topPos}px`;
            panel.style.height = `${targetH}px`;
            messagesBox.scrollTop = messagesBox.scrollHeight;
        }

        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', syncChatbotViewport);
            window.visualViewport.addEventListener('scroll', syncChatbotViewport);
        }

        async function sendMessage(presetText) {
            const text = (typeof presetText === 'string' ? presetText : input.value).trim();
            if (!text) return;
            addMessage('user', text);
            input.value = '';
            sendBtn.disabled = true;

            const typingEl = addMessage('bot', 'Đang trả lời...', 'typing');

            try {
                const token = localStorage.getItem(TOKEN_KEY);
                const headers = { 'Content-Type': 'application/json' };
                if (token) headers.Authorization = `Bearer ${token}`;

                const res = await fetch(`${API_BASE}/api/chatbot/ask`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ message: text, history: history.slice(-8) })
                });
                const data = await res.json().catch(() => ({}));
                typingEl.remove();
                const answer = data.answer || data.message || 'Xin lỗi, mình chưa trả lời được câu này.';
                addMessage('bot', answer);
                history.push({ role: 'user', text });
                history.push({ role: 'bot', text: answer });
                saveHistory(history);
            } catch (err) {
                typingEl.remove();
                addMessage('bot', 'Có lỗi kết nối tới máy chủ, bạn vui lòng thử lại sau hoặc gọi Hotline **0909 999 999** nhé.');
            } finally {
                sendBtn.disabled = false;
                if (window.innerWidth > 640) input.focus();
            }
        }

        const setOpen = (open) => {
            panel.classList.toggle('open', open);
            button.setAttribute('aria-expanded', String(open));
            if (open) {
                if (window.innerWidth <= 640) button.style.display = 'none';
                syncChatbotViewport();
                messagesBox.scrollTop = messagesBox.scrollHeight;
                if (window.innerWidth > 640) input.focus();
            } else {
                button.style.display = 'flex';
                panel.style.top = '';
                panel.style.height = '';
                panel.style.bottom = '';
            }
        };

        button.addEventListener('click', () => setOpen(!panel.classList.contains('open')));
        closeBtn.addEventListener('click', () => {
            setOpen(false);
            button.focus();
        });
        clearBtn.addEventListener('click', () => {
            history = [];
            saveHistory(history);
            renderInitialMessages();
        });
        sendBtn.addEventListener('click', () => sendMessage());
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') sendMessage();
            if (e.key === 'Escape') {
                setOpen(false);
                button.focus();
            }
        });
        panel.querySelectorAll('.cbw-chip').forEach(chip => {
            chip.addEventListener('click', () => sendMessage(chip.dataset.q));
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initChatbotWidget);
    } else {
        initChatbotWidget();
    }
})();
