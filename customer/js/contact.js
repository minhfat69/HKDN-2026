/*==================================================
                CONTACT FORM (REAL BACKEND API)
==================================================*/

document.addEventListener("DOMContentLoaded", () => {
    const user = JSON.parse(localStorage.getItem(USER_KEY) || "null");
    if (user) {
        const nameEl = document.getElementById("fullName");
        const emailEl = document.getElementById("email");
        const phoneEl = document.getElementById("contactPhone");
        if (nameEl && !nameEl.value) nameEl.value = user.fullName || "";
        if (emailEl && !emailEl.value) emailEl.value = user.email || "";
        if (phoneEl && !phoneEl.value) phoneEl.value = user.phone || "";
    }

    const contactForm = document.getElementById("contactForm");
    if (!contactForm) return;

    contactForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        const btn = document.getElementById("contactSubmitBtn");
        const feedback = document.getElementById("contactFeedback");
        const payload = {
            fullName: document.getElementById("fullName")?.value?.trim() || "",
            email: document.getElementById("email")?.value?.trim() || "",
            phone: document.getElementById("contactPhone")?.value?.trim() || "",
            subject: document.getElementById("subject")?.value?.trim() || "",
            message: document.getElementById("message")?.value?.trim() || ""
        };

        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi...`;
        }

        try {
            const result = await api("/api/contact", {
                method: "POST",
                body: JSON.stringify(payload)
            });

            if (feedback) {
                feedback.style.display = "block";
                feedback.style.background = "rgba(34,197,94,0.14)";
                feedback.style.border = "1px solid rgba(34,197,94,0.45)";
                feedback.style.color = "#bbf7d0";
                feedback.textContent = "✅ " + (result.message || "Đã gửi liên hệ thành công!");
            }
            showToast(result.message || "Cảm ơn bạn đã liên hệ FutureSuShi!");
            contactForm.reset();

            if (user) {
                if (document.getElementById("fullName")) document.getElementById("fullName").value = user.fullName || "";
                if (document.getElementById("email")) document.getElementById("email").value = user.email || "";
                if (document.getElementById("contactPhone")) document.getElementById("contactPhone").value = user.phone || "";
            }
        } catch (err) {
            if (feedback) {
                feedback.style.display = "block";
                feedback.style.background = "rgba(239,68,68,0.14)";
                feedback.style.border = "1px solid rgba(239,68,68,0.45)";
                feedback.style.color = "#fecaca";
                feedback.textContent = "❌ " + (err.message || "Không thể gửi liên hệ lúc này.");
            }
            showToast(err.message || "Gửi liên hệ thất bại!");
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Gửi liên hệ`;
            }
        }
    });
});
