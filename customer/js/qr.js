/*==================================================
        QR SCANNER — LIVE CAMERA + PHOTO FALLBACK + LINK PARSER
==================================================*/

const qrModal = document.getElementById("qrModal");
const closeQrModal = document.getElementById("closeQrModal");
const qrStatus = document.getElementById("qr-status");
const qrReaderElement = document.getElementById("qr-reader");
const qrLinkInput = document.getElementById("qrLinkInput");
const qrLinkBtn = document.getElementById("qrLinkBtn");
const qrFileInput = document.getElementById("qrFileInput");

let html5QrCode = null;
let qrScanning = false;
let qrStarting = false;
let qrProcessing = false;
let qrOpenTimer = null;
let lastQrTrigger = null;

function extractQrCodeValue(rawText) {
    const value = String(rawText || "").trim();
    if (!value) return "";

    if (value.startsWith("http://") || value.startsWith("https://")) {
        try {
            const url = new URL(value);
            const param = url.searchParams.get("qr") || url.searchParams.get("table") || url.searchParams.get("tableId");
            if (param) return param.trim();

            const parts = url.pathname.split("/").filter(Boolean);
            const tableIdx = parts.findIndex(p => p.toLowerCase() === "table" || p.toLowerCase() === "tables");
            if (tableIdx !== -1 && parts[tableIdx + 1]) {
                return parts[tableIdx + 1].trim();
            }
        } catch (_) {}
    }

    return value;
}

function openQrScanner(triggerEl) {
    if (!qrModal) {
        // Nếu trang hiện tại không nhúng qrModal -> chuyển thẳng sang order.html#open-qr để bật khung quét ngay
        window.location.href = "order.html#open-qr";
        return;
    }

    if (!qrModal.classList.contains("hidden") && (qrScanning || qrStarting)) {
        return;
    }

    lastQrTrigger = triggerEl || document.activeElement;
    qrModal.classList.remove("hidden");
    qrReaderElement?.classList.remove("qr-camera-error");
    qrProcessing = false;

    setQrStatus("Đang mở camera...", "loading");

    if (closeQrModal) {
        setTimeout(() => closeQrModal.focus(), 30);
    }

    clearTimeout(qrOpenTimer);
    qrOpenTimer = setTimeout(() => {
        if (!qrModal.classList.contains("hidden")) {
            startQrScanner();
        }
    }, 180);
}

window.openQrScanner = openQrScanner;
window.closeQrScanner = closeQrScanner;

async function closeQrScanner() {
    if (!qrModal) return;
    clearTimeout(qrOpenTimer);
    await stopQrScanner();
    qrModal.classList.add("hidden");

    if (lastQrTrigger && typeof lastQrTrigger.focus === "function") {
        lastQrTrigger.focus();
    }
    lastQrTrigger = null;
}

function setQrStatus(message, type = "info") {
    if (!qrStatus) return;
    let icon = "fa-camera";
    if (type === "success") icon = "fa-circle-check";
    if (type === "error") icon = "fa-circle-exclamation";
    if (type === "loading") icon = "fa-spinner fa-spin";

    qrStatus.innerHTML = `<i class="fa-solid ${icon}"></i> ${message}`;
    qrStatus.className = `qr-status ${type}`;
}

async function startQrScanner() {
    if (!qrReaderElement || qrStarting || qrScanning) return;

    if (typeof Html5Qrcode === "undefined") {
        qrReaderElement.classList.add("qr-camera-error");
        setQrStatus("Trình quét camera chưa sẵn sàng. Bạn có thể chọn ảnh mã QR hoặc nhập mã bàn bên dưới.", "error");
        return;
    }

    const isLocalhost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
    if (!window.isSecureContext && !isLocalhost) {
        qrReaderElement.classList.add("qr-camera-error");
        setQrStatus(
            "Trình duyệt điện thoại cần HTTPS để bật camera trực tiếp trong web. Hãy bấm 'Chụp / Chọn ảnh mã QR' bên dưới hoặc quét trực tiếp bằng Camera mặc định của điện thoại!",
            "info"
        );
        return;
    }

    qrStarting = true;
    try {
        if (!html5QrCode) {
            html5QrCode = new Html5Qrcode("qr-reader");
        }

        const config = { fps: 10, qrbox: { width: 220, height: 220 }, aspectRatio: 1 };

        try {
            await html5QrCode.start({ facingMode: "environment" }, config, onQrSuccess, () => {});
        } catch (_) {
            // Fallback sang camera mặc định (laptop/webcam trước)
            const cameras = await Html5Qrcode.getCameras();
            if (!cameras || cameras.length === 0) {
                throw new Error("Không tìm thấy camera trên thiết bị.");
            }
            await html5QrCode.start(cameras[0].id, config, onQrSuccess, () => {});
        }

        qrScanning = true;
        qrReaderElement.classList.remove("qr-camera-error");
        setQrStatus("Đưa mã QR trên bàn vào khung để quét...", "info");
    } catch (error) {
        console.warn("QR Scanner Error:", error);
        qrReaderElement.classList.add("qr-camera-error");
        setQrStatus("Không thể mở camera trực tiếp. Hãy dùng nút 'Chụp / Chọn ảnh mã QR' hoặc nhập mã bàn bên dưới.", "error");
    } finally {
        qrStarting = false;
    }
}

async function onQrSuccess(decodedText) {
    if (qrProcessing) return;
    qrProcessing = true;
    const qr = extractQrCodeValue(decodedText);
    await verifyQrAndOpenOrder(qr);
}

async function handleQrFileUpload(file) {
    if (!file) return;
    if (typeof Html5Qrcode === "undefined") {
        setQrStatus("Không thể đọc ảnh QR lúc này.", "error");
        return;
    }
    setQrStatus("Đang giải mã ảnh QR...", "loading");
    try {
        await stopQrScanner();
        if (!html5QrCode) {
            html5QrCode = new Html5Qrcode("qr-reader");
        }
        const decodedText = await html5QrCode.scanFile(file, true);
        const qr = extractQrCodeValue(decodedText);
        await verifyQrAndOpenOrder(qr);
    } catch (err) {
        console.warn("QR File Scan Error:", err);
        qrProcessing = false;
        setQrStatus("Không nhận diện được mã QR trong ảnh. Vui lòng chụp rõ mã QR hơn hoặc nhập mã bàn.", "error");
    }
}

async function handleQrLink() {
    const value = qrLinkInput?.value?.trim() || "";
    if (!value) {
        setQrStatus("Vui lòng nhập mã bàn (VD: TABLE_1 hoặc 1) hoặc dán link QR.", "error");
        return;
    }
    const qr = extractQrCodeValue(value);
    if (!qr) {
        setQrStatus("Không tìm thấy mã bàn hợp lệ trong link QR.", "error");
        return;
    }
    await verifyQrAndOpenOrder(qr);
}

async function verifyQrAndOpenOrder(qr) {
    if (!qr) {
        qrProcessing = false;
        setQrStatus("Mã QR không hợp lệ.", "error");
        return;
    }

    setQrStatus("Đang xác thực mã bàn...", "loading");

    try {
        const table = await api(`/api/tables/qr/${encodeURIComponent(qr)}`);
        if (!table || !table.id) {
            throw new Error("Không tìm thấy bàn phù hợp với mã QR này.");
        }

        const canonicalQr = String(table.qrCode || `TABLE_${table.tableNumber}`);
        sessionStorage.setItem("appdatmon_table_qr", canonicalQr);
        sessionStorage.setItem("appdatmon_table", JSON.stringify(table));

        setQrStatus(`Đã xác thực Bàn #${table.tableNumber}! Đang mở giao diện gọi món...`, "success");
        await stopQrScanner();

        setTimeout(() => {
            window.location.href = `order.html?qr=${encodeURIComponent(canonicalQr)}`;
        }, 550);
    } catch (error) {
        console.warn("QR validation:", error);
        qrProcessing = false;
        setQrStatus(error.message || "Mã QR không hợp lệ.", "error");
    }
}

async function stopQrScanner() {
    if (!html5QrCode) return;
    try {
        if (qrScanning) {
            await html5QrCode.stop();
            qrScanning = false;
        }
        await html5QrCode.clear();
    } catch (_) {
        qrScanning = false;
    }
}

/*==================================================
                EVENTS
==================================================*/
// Sự kiện click #qrNavLink / #openQrBtn / #footerQrLink được ủy quyền tập trung trong app.js
// để tránh gọi openQrScanner() 2 lần khi bấm 1 lần (MP-08).

if (closeQrModal) {
    closeQrModal.addEventListener("click", closeQrScanner);
}

if (qrModal) {
    qrModal.addEventListener("click", (e) => {
        if (e.target === qrModal || e.target.classList.contains("qr-modal-overlay")) {
            closeQrScanner();
        }
    });
}

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && qrModal && !qrModal.classList.contains("hidden")) {
        closeQrScanner();
    }
});

if (qrLinkBtn) {
    qrLinkBtn.addEventListener("click", handleQrLink);
}

if (qrLinkInput) {
    qrLinkInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            handleQrLink();
        }
    });
}

if (qrFileInput) {
    qrFileInput.addEventListener("change", (e) => {
        const file = e.target.files?.[0];
        if (file) {
            handleQrFileUpload(file);
            e.target.value = "";
        }
    });
}
