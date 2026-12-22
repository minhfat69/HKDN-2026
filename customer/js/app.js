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


    /*==================================================
                    CHƯA ĐĂNG NHẬP
    ==================================================*/

    if (!user) {

        if (username) {

            username.textContent = "Khách";

        }

        if (loginBtn) {

            loginBtn.textContent = "Đăng nhập";

            loginBtn.href = "login.html";

            loginBtn.onclick = null;

        }

        return;
    }


    /*==================================================
                    ĐÃ ĐĂNG NHẬP
    ==================================================*/

    if (username) {

        username.textContent =
            user.fullName ||
            user.username ||
            "Khách";

    }


    if (loginBtn) {

        loginBtn.textContent =
            "Đăng xuất";

        loginBtn.href = "#";

        loginBtn.onclick = function (event) {

            event.preventDefault();

            logout();

        };

    }

}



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
            await fetch("./header.html");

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
    if (!toggleBtn || !nav) return;

    const closeMenu = () => {
        nav.classList.remove("mobile-open");
        toggleBtn.setAttribute("aria-expanded", "false");
        const icon = toggleBtn.querySelector("i");
        if (icon) icon.className = "fa-solid fa-bars";
    };

    toggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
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
    const nav = document.getElementById("mainNav") || document.querySelector(".header nav");
    if (!nav) return;

    const pathFile = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    const links = nav.querySelectorAll("a");
    links.forEach(a => {
        a.classList.remove("nav-active");
        a.removeAttribute("aria-current");
        const href = (a.getAttribute("href") || "").toLowerCase();
        if (pathFile === "order.html" && a.id === "qrNavLink") {
            a.classList.add("nav-active");
            a.setAttribute("aria-current", "page");
        } else if (href && href !== "#" && (href === pathFile || (pathFile === "" && href === "index.html"))) {
            a.classList.add("nav-active");
            a.setAttribute("aria-current", "page");
        }
    });
}

/*==================================================
                QR BUTTON EVENTS
==================================================*/

document.addEventListener("click", function (e) {

    /* HEADER / FOOTER / INDEX - QUÉT QR */

    const qrTrigger = e.target.closest("#qrNavLink, #openQrBtn, #footerQrLink");
    if (qrTrigger) {
        e.preventDefault();
        // Nếu đang ở trang khác không phải order.html và bấm mục "Quét QR" trên header,
        // hoặc trang hiện tại không nhúng #qrModal -> chuyển thẳng sang order.html#open-qr để bật khung quét ngay
        const isOrderPage = window.location.pathname.toLowerCase().endsWith("order.html");
        const isHeaderNavQr = qrTrigger.id === "qrNavLink";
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
        headerPoints.textContent = tier ? `${Number(pts).toLocaleString("vi-VN")} • ${tier}` : Number(pts).toLocaleString("vi-VN");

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
                font-size: 24px; cursor: pointer;
                box-shadow: 0 8px 24px rgba(214, 40, 40, .42);
                display: flex; align-items: center; justify-content: center;
                transition: transform .2s ease, box-shadow .2s ease;
            }
            #cbw-button:hover {
                transform: scale(1.07);
                box-shadow: 0 12px 28px rgba(214, 40, 40, .55);
            }
            #cbw-panel {
                position: fixed; right: 18px; bottom: 84px; z-index: 9999;
                width: min(355px, calc(100vw - 24px));
                max-height: min(500px, calc(100dvh - 104px));
                display: none; flex-direction: column;
                background: var(--panel, #18181b);
                border: 1px solid var(--line, #34343a);
                border-radius: 16px; overflow: hidden;
                box-shadow: 0 16px 42px rgba(0,0,0,.55);
                font-family: inherit;
            }
            #cbw-panel.open { display: flex; }
            #cbw-header {
                background: linear-gradient(135deg, var(--accent, #d62828), #b91c1c);
                color: #fff; padding: 10px 12px; flex-shrink: 0;
                display: flex; align-items: center; justify-content: space-between;
                font-weight: 600; font-size: 13.5px; gap: 6px;
            }
            #cbw-header-title { display: flex; align-items: center; gap: 6px; min-width: 0; }
            #cbw-header-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
            #cbw-badge {
                font-size: 10px; font-weight: 700; padding: 2px 6px;
                border-radius: 99px; background: rgba(255,255,255,.22);
            }
            #cbw-clear, #cbw-close {
                background: rgba(255,255,255,.12); border: none; color: #fff;
                border-radius: 8px; cursor: pointer; line-height: 1;
                padding: 5px 8px; font-size: 13px;
            }
            #cbw-close { font-size: 17px; padding: 3px 8px; }
            #cbw-clear:hover, #cbw-close:hover { background: rgba(255,255,255,.25); }
            #cbw-quick {
                display: flex; flex-wrap: wrap; gap: 5px; flex-shrink: 0;
                padding: 7px 10px; border-bottom: 1px solid var(--line, #34343a);
                background: rgba(255,255,255,.02);
            }
            .cbw-chip {
                font-size: 11px; padding: 4px 8px; border-radius: 99px;
                background: var(--panel-soft, #222225); color: #e4e4e7;
                border: 1px solid var(--line, #34343a); cursor: pointer;
                transition: .2s;
            }
            .cbw-chip:hover {
                border-color: var(--accent, #d62828);
                color: #fff;
            }
            #cbw-messages {
                flex: 1 1 auto; overflow-y: auto; padding: 10px 12px; display: flex;
                flex-direction: column; gap: 8px; min-height: 110px;
            }
            .cbw-msg {
                max-width: 88%; padding: 8px 11px; border-radius: 12px;
                font-size: 13px; line-height: 1.5; white-space: pre-wrap; word-break: break-word;
            }
            .cbw-msg.user {
                align-self: flex-end;
                background: linear-gradient(135deg, var(--accent, #d62828), var(--accent-light, #ff595e));
                color: #fff; border-bottom-right-radius: 4px;
            }
            .cbw-msg.bot {
                align-self: flex-start;
                background: var(--panel-soft, #222225);
                color: var(--text, #fff);
                border: 1px solid rgba(255,255,255,.07);
                border-bottom-left-radius: 4px;
            }
            .cbw-msg.typing { opacity: .75; font-style: italic; }
            #cbw-inputRow {
                display: flex; align-items: center; gap: 6px; flex-shrink: 0;
                padding: 8px 10px; border-top: 1px solid var(--line, #34343a);
                background: #141417;
            }
            #cbw-input {
                flex: 1; min-width: 0; border: 1px solid var(--line, #34343a); border-radius: 10px;
                background: var(--panel-soft, #222225); color: var(--text, #fff);
                padding: 8px 10px; font-size: 13px; outline: none;
            }
            #cbw-input:focus { border-color: var(--accent, #d62828); }
            #cbw-send {
                border: none; border-radius: 10px;
                background: var(--gold, #f4b400); color: #111;
                padding: 8px 12px; cursor: pointer; font-weight: 700; font-size: 13px;
                flex-shrink: 0;
            }
            #cbw-send:disabled { opacity: .5; cursor: not-allowed; }
            @media (max-height: 460px) {
                #cbw-quick { display: none; }
                #cbw-panel { bottom: 76px; max-height: calc(100dvh - 86px); }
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
                <button type="button" class="cbw-chip" data-q="Thực đơn hôm nay có món gì ngon và giá bao nhiêu?">🍣 Thực đơn</button>
                <button type="button" class="cbw-chip" data-q="Hướng dẫn tôi cách đặt bàn trực tuyến từng bước">📅 Cách đặt bàn</button>
                <button type="button" class="cbw-chip" data-q="Hiện tại có mã giảm giá voucher nào không?">🎟️ Voucher</button>
                <button type="button" class="cbw-chip" data-q="Bây giờ nhà hàng còn bàn trống không?">🪑 Bàn trống</button>
            </div>
            <div id="cbw-messages" role="log" aria-live="polite" aria-relevant="additions"></div>
            <div id="cbw-inputRow">
                <input id="cbw-input" type="text" aria-label="Nhập câu hỏi cho trợ lý AI FutureSuShi" placeholder="Hỏi về món ăn, cách đặt bàn, voucher..." />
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
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                .replace(/`([^`]+)`/g, '<code style="background:rgba(255,255,255,.1);padding:1px 5px;border-radius:4px;">$1</code>')
                .replace(/^\s*\*\s+/gm, '• ');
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
            const greetingName = currentUser?.fullName ? ` ${currentUser.fullName}` : '';
            addMessage('bot', `Xin chào${greetingName}! Mình là trợ lý AI của FutureSuShi 🍣. Bạn cần xem thực đơn, hướng dẫn đặt bàn, kiểm tra bàn trống hay mã giảm giá?`);
            history.forEach(item => {
                if (item && item.role && item.text) {
                    addMessage(item.role === 'user' ? 'user' : 'bot', item.text);
                }
            });
        }

        renderInitialMessages();

        async function sendMessage(presetText) {
            const text = (typeof presetText === 'string' ? presetText : input.value).trim();
            if (!text) return;
            addMessage('user', text);
            input.value = '';
            sendBtn.disabled = true;

            const typingEl = addMessage('bot', 'Đang trả lời...', 'typing');

            try {
                const res = await fetch(`${API_BASE}/api/chatbot/ask`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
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
                addMessage('bot', 'Có lỗi kết nối tới máy chủ, bạn vui lòng thử lại sau hoặc gọi Hotline 0901 234 567 nhé.');
            } finally {
                sendBtn.disabled = false;
                input.focus();
            }
        }

        const setOpen = (open) => {
            panel.classList.toggle('open', open);
            button.setAttribute('aria-expanded', String(open));
            if (open) {
                messagesBox.scrollTop = messagesBox.scrollHeight;
                input.focus();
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
