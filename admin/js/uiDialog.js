// Shared Custom Toast & Dialog System for FutureSuShi Staff / Kitchen / Host / Admin
// Replaces all native window.alert(), window.confirm(), window.prompt()
(function () {
  if (window.uiToast && window.uiConfirm && window.uiPrompt) return;

  const STYLE_ID = 'fs-ui-dialog-style';
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #fs-toast-root {
        position: fixed;
        right: 20px;
        bottom: 20px;
        z-index: 99999;
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-width: 380px;
        width: calc(100vw - 32px);
        pointer-events: none;
      }
      .fs-toast {
        pointer-events: auto;
        background: #0f172a;
        color: #f8fafc;
        border-radius: 14px;
        padding: 12px 14px;
        box-shadow: 0 14px 36px rgba(15, 23, 42, 0.28);
        border-left: 4px solid #3b82f6;
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
        font-family: "Be Vietnam Pro", system-ui, -apple-system, sans-serif;
        animation: fsToastIn 0.22s ease both;
      }
      .fs-toast.success { border-left-color: #22c55e; }
      .fs-toast.danger, .fs-toast.error { border-left-color: #ef4444; }
      .fs-toast.warning, .fs-toast.amber { border-left-color: #f59e0b; }
      .fs-toast-title { font-weight: 800; font-size: 0.88rem; margin: 0 0 2px; color: #fff; }
      .fs-toast-msg { font-size: 0.82rem; color: #cbd5e1; margin: 0; line-height: 1.45; white-space: pre-line; }
      .fs-toast-close {
        background: transparent;
        border: 0;
        color: #94a3b8;
        font-size: 16px;
        line-height: 1;
        cursor: pointer;
        padding: 2px 6px;
        border-radius: 6px;
        flex-shrink: 0;
      }
      .fs-toast-close:hover { background: rgba(255,255,255,0.12); color: #fff; }
      @keyframes fsToastIn {
        from { opacity: 0; transform: translateY(10px) scale(0.98); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      .fs-dialog-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.6);
        backdrop-filter: blur(4px);
        z-index: 99998;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: "Be Vietnam Pro", system-ui, -apple-system, sans-serif;
      }
      .fs-dialog-card {
        background: #ffffff;
        color: #0f172a;
        border-radius: 18px;
        max-width: 440px;
        width: 100%;
        padding: 22px;
        box-shadow: 0 24px 60px rgba(15, 23, 42, 0.3);
        animation: fsToastIn 0.2s ease both;
      }
      .fs-dialog-title { margin: 0 0 8px; font-size: 1.05rem; font-weight: 800; color: #0f172a; }
      .fs-dialog-msg { margin: 0 0 14px; font-size: 0.88rem; color: #475569; line-height: 1.55; white-space: pre-line; }
      .fs-dialog-input {
        width: 100%;
        padding: 10px 12px;
        border-radius: 10px;
        border: 1px solid #cbd5e1;
        font: inherit;
        font-size: 0.9rem;
        margin-bottom: 16px;
        box-sizing: border-box;
      }
      .fs-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; }
      .fs-dialog-btn {
        padding: 9px 16px;
        border-radius: 10px;
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #1e293b;
        font: inherit;
        font-size: 0.86rem;
        font-weight: 700;
        cursor: pointer;
      }
      .fs-dialog-btn.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
      .fs-dialog-btn.danger { background: #dc2626; border-color: #dc2626; color: #fff; }
    `;
    document.head.appendChild(style);
  }

  function getToastRoot() {
    let root = document.getElementById('fs-toast-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'fs-toast-root';
      document.body.appendChild(root);
    }
    return root;
  }

  function escapeText(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  window.uiToast = function uiToast(type = 'info', title = 'Thông báo', message = '', duration = 3500) {
    let tType = type;
    let tTitle = title;
    let tMsg = message;
    let tDuration = duration;
    if (type && typeof type === 'object') {
      tType = type.type || 'info';
      tTitle = type.title || (tType === 'error' || tType === 'danger' ? 'Có lỗi xảy ra' : (tType === 'success' ? 'Thành công' : 'Thông báo'));
      tMsg = type.message || '';
      tDuration = type.duration || 3500;
    }
    const root = getToastRoot();
    const el = document.createElement('div');
    el.className = `fs-toast ${tType}`;
    el.innerHTML = `
      <div style="min-width:0; flex:1">
        ${tTitle ? `<h4 class="fs-toast-title">${escapeText(tTitle)}</h4>` : ''}
        ${tMsg ? `<p class="fs-toast-msg">${escapeText(tMsg)}</p>` : ''}
      </div>
      <button type="button" class="fs-toast-close" aria-label="Đóng thông báo">×</button>
    `;

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      el.remove();
    };

    el.querySelector('.fs-toast-close').addEventListener('click', close);
    root.appendChild(el);
    // Giữ tối đa 4 toast cùng lúc để không đầy màn hình
    while (root.children.length > 4) {
      root.firstElementChild?.remove();
    }
    const timer = window.setTimeout(close, Math.max(1800, Number(tDuration) || 3500));
    return close;
  };

  window.uiConfirm = function uiConfirm(message, opts = {}) {
    const options = typeof message === 'object' ? message : { message, ...opts };
    return new Promise(resolve => {
      const backdrop = document.createElement('div');
      backdrop.className = 'fs-dialog-backdrop';
      backdrop.innerHTML = `
        <div class="fs-dialog-card" role="dialog" aria-modal="true">
          <h3 class="fs-dialog-title">${escapeText(options.title || 'Xác nhận thao tác')}</h3>
          <p class="fs-dialog-msg">${escapeText(options.message || '')}</p>
          <div class="fs-dialog-actions">
            <button type="button" class="fs-dialog-btn" data-role="cancel">${escapeText(options.cancelText || 'Hủy')}</button>
            <button type="button" class="fs-dialog-btn ${options.danger ? 'danger' : 'primary'}" data-role="ok">${escapeText(options.confirmText || 'Xác nhận')}</button>
          </div>
        </div>
      `;
      const done = val => {
        backdrop.remove();
        document.removeEventListener('keydown', onKey);
        resolve(val);
      };
      const onKey = e => { if (e.key === 'Escape') done(false); };
      document.addEventListener('keydown', onKey);
      backdrop.addEventListener('click', e => { if (e.target === backdrop) done(false); });
      backdrop.querySelector('[data-role="cancel"]').addEventListener('click', () => done(false));
      backdrop.querySelector('[data-role="ok"]').addEventListener('click', () => done(true));
      document.body.appendChild(backdrop);
      backdrop.querySelector('[data-role="ok"]').focus();
    });
  };

  window.uiPrompt = function uiPrompt(message, defaultValue = '', opts = {}) {
    const options = typeof message === 'object' ? message : { message, defaultValue, ...opts };
    return new Promise(resolve => {
      const backdrop = document.createElement('div');
      backdrop.className = 'fs-dialog-backdrop';
      backdrop.innerHTML = `
        <div class="fs-dialog-card" role="dialog" aria-modal="true">
          <h3 class="fs-dialog-title">${escapeText(options.title || 'Nhập thông tin')}</h3>
          <p class="fs-dialog-msg">${escapeText(options.message || '')}</p>
          <input class="fs-dialog-input" type="${escapeText(options.inputType || 'text')}" value="${escapeText(options.defaultValue ?? '')}" placeholder="${escapeText(options.placeholder || '')}" ${options.min !== undefined ? `min="${options.min}"` : ''} />
          <div class="fs-dialog-actions">
            <button type="button" class="fs-dialog-btn" data-role="cancel">${escapeText(options.cancelText || 'Hủy')}</button>
            <button type="button" class="fs-dialog-btn ${options.danger ? 'danger' : 'primary'}" data-role="ok">${escapeText(options.confirmText || 'Xác nhận')}</button>
          </div>
        </div>
      `;
      const input = backdrop.querySelector('.fs-dialog-input');
      const done = val => {
        backdrop.remove();
        document.removeEventListener('keydown', onKey);
        resolve(val);
      };
      const onKey = e => {
        if (e.key === 'Escape') done(null);
        if (e.key === 'Enter') { e.preventDefault(); done(input.value); }
      };
      document.addEventListener('keydown', onKey);
      backdrop.addEventListener('click', e => { if (e.target === backdrop) done(null); });
      backdrop.querySelector('[data-role="cancel"]').addEventListener('click', () => done(null));
      backdrop.querySelector('[data-role="ok"]').addEventListener('click', () => done(input.value));
      document.body.appendChild(backdrop);
      input.focus();
      input.select();
    });
  };
})();
