// backend/src/controllers/chatbotController.js
// Trợ lý AI FutureSuShi — Gọi Google Gemini API (gemini-2.5-flash-lite, Free Tier)
// Kết hợp tiêm dữ liệu thật từ MySQL (Thực đơn, Giá, Voucher, Bàn trống) + Smart DB Fallback khi chưa cấu hình key/mất mạng

const { Product, Voucher, RestaurantTable } = require('../models');

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const RESTAURANT_INFO = `
- Tên nhà hàng: FutureSuShi (Nhà hàng Nhật Bản hiện đại)
- Giờ mở cửa: 09:00 - 22:00 tất cả các ngày trong tuần
- Địa chỉ: TP. Hồ Chí Minh
- Hotline: 0901 234 567
- Email: futuresushi@gmail.com
- Dịch vụ: Đặt bàn trực tuyến (giữ bàn 30 phút, hoàn toàn miễn phí), Gọi món QR tại bàn, Đặt giao hàng (Web Delivery), Tích điểm thành viên (Bạc 3%, Vàng 5%, VIP 10%), Thanh toán Tiền mặt / Chuyển khoản / QR PayOS.
`;

// Rate limit chống spam API Key: tối đa 15 câu hỏi / 60 giây mỗi IP
const chatRateLimitMap = new Map();
const CHAT_WINDOW_MS = 60 * 1000;
const CHAT_MAX_PER_WINDOW = 15;

function normalizeVietnamese(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd');
}

async function loadRealtimeContext() {
    const [products, vouchers, tables] = await Promise.all([
        Product.findAll({
            attributes: ['id', 'name', 'price', 'description', 'isAvailable', 'stock', 'isSecretMenu'],
            order: [['id', 'ASC']]
        }).catch(() => []),
        Voucher.findAll({
            where: { isActive: true },
            order: [['id', 'DESC']]
        }).catch(() => []),
        RestaurantTable.findAll({
            attributes: ['id', 'tableNumber', 'capacity', 'status'],
            order: [['tableNumber', 'ASC']]
        }).catch(() => [])
    ]);

    // Ẩn món Menu bí mật VIP khỏi ngữ cảnh công khai
    const publicProducts = products.filter(p => !p.isSecretMenu);

    const menuText = publicProducts.length
        ? publicProducts.map(p => {
            const gia = Number(p.price || 0).toLocaleString('vi-VN');
            const outOfStock = p.isAvailable === false || Number(p.stock ?? 1) <= 0;
            const trangThai = outOfStock ? ' (hiện tạm hết)' : '';
            const desc = p.description ? ` — ${p.description}` : '';
            return `- ${p.name}: ${gia}đ${trangThai}${desc}`;
        }).join('\n')
        : 'Hiện chưa có món nào trong thực đơn.';

    const voucherText = vouchers.length
        ? vouchers.map(v => {
            const val = v.discountType === 'PERCENT'
                ? `${v.discountValue}%`
                : `${Number(v.discountValue || 0).toLocaleString('vi-VN')}đ`;
            const minVal = Number(v.minOrderValue || 0).toLocaleString('vi-VN');
            return `- Mã ${v.code}: Giảm ${val} (áp dụng cho đơn từ ${minVal}đ)`;
        }).join('\n')
        : 'Hiện chưa có mã giảm giá nào đang mở.';

    const availableTables = tables.filter(t => String(t.status || '').toUpperCase() === 'AVAILABLE');
    const tableText = tables.length
        ? `Hiện có ${availableTables.length}/${tables.length} bàn đang trống sẵn sàng phục vụ (sức chứa từ 2 đến ${Math.max(...tables.map(t => Number(t.capacity || 4)), 4)} người).`
        : 'Vui lòng vào mục Đặt bàn để kiểm tra lịch trống.';

    return { publicProducts, vouchers, tables, availableTables, menuText, voucherText, tableText };
}

function buildSmartFallbackAnswer(message, ctx) {
    const q = normalizeVietnamese(message);

    if (/(gio|mo cua|dong cua|may gio|dia chi|o dau|hotline|sdt|so dien thoai|lien he)/.test(q)) {
        return '🍣 FutureSuShi mở cửa từ **09:00 – 22:00** hàng ngày tại TP. Hồ Chí Minh.\n📞 Hotline hỗ trợ: **0901 234 567** | ✉ futuresushi@gmail.com.';
    }

    if (/(voucher|ma giam|khuyen mai|uu dai|giam gia|sale)/.test(q)) {
        if (!ctx.vouchers.length) {
            return 'Hiện tại chưa có mã Voucher công khai nào. Bạn có thể đăng ký thành viên để nhận ưu đãi hạng thẻ (Bạc 3%, Vàng 5%, VIP 10%) nhé!';
        }
        return `🎟️ Các mã giảm giá (Voucher) đang hoạt động tại FutureSuShi:\n${ctx.voucherText}\nBạn chỉ cần chọn trực tiếp trong Giỏ hàng khi đơn đạt giá trị tối thiểu nhé!`;
    }

    if (/(ban trong|con ban|dat ban|cho ngoi|booking)/.test(q)) {
        return `🪑 ${ctx.tableText}\nBạn có thể đặt bàn miễn phí ngay tại mục **Đặt bàn** trên thanh menu (nhà hàng giữ bàn tối đa 30 phút).`;
    }

    if (/(thanh toan|payos|chuyen khoan|tien mat|tich diem|thanh vien|vip)/.test(q)) {
        return '💳 FutureSuShi hỗ trợ thanh toán **Tiền mặt, Chuyển khoản và QR PayOS**. Thành viên đăng nhập sẽ được tự động tích điểm (+5%) và hưởng ưu đãi theo hạng thẻ (Bạc -3%, Vàng -5%, VIP -10%).';
    }

    // Tìm món ăn khớp từ khóa trong câu hỏi
    const matchedProducts = ctx.publicProducts.filter(p => {
        const nameNorm = normalizeVietnamese(p.name);
        const words = nameNorm.split(/\s+/).filter(w => w.length >= 2);
        return q.includes(nameNorm) || words.some(w => q.includes(w));
    });

    if (matchedProducts.length > 0 && !/(menu|thuc don|mon gi|tat ca|ban chay|goi y)/.test(q)) {
        const list = matchedProducts.slice(0, 6).map(p => {
            const gia = Number(p.price || 0).toLocaleString('vi-VN');
            const st = (p.isAvailable === false || Number(p.stock ?? 1) <= 0) ? ' (Tạm hết)' : ' (Đang phục vụ)';
            return `• ${p.name}: ${gia}đ${st}`;
        }).join('\n');
        return `🍣 Thông tin món bạn đang quan tâm:\n${list}\nBạn có thể vào mục **Thực đơn** để thêm ngay vào giỏ hàng nhé!`;
    }

    if (/(menu|thuc don|mon an|mon gi|gia|ban chay|goi y|ngon)/.test(q)) {
        const top = ctx.publicProducts.filter(p => p.isAvailable !== false && Number(p.stock ?? 1) > 0).slice(0, 6);
        const list = top.map(p => `• ${p.name}: ${Number(p.price || 0).toLocaleString('vi-VN')}đ`).join('\n');
        return `🍱 Một số món nổi bật đang phục vụ tại FutureSuShi:\n${list}\n👉 Xem đầy đủ thực đơn tại trang **Thực đơn** nhé!`;
    }

    return '👋 Chào bạn! Mình là trợ lý ảo **FutureSuShi**. Bạn có thể hỏi mình về:\n• 🍣 Thực đơn & giá món ăn\n• 🎟️ Mã giảm giá (Voucher) hiện có\n• 🪑 Tình trạng bàn trống & cách đặt bàn\n• 🕒 Giờ mở cửa (09:00 - 22:00) & Hotline (0901 234 567)';
}

exports.getStatus = (req, res) => {
    const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
    res.json({
        configured: hasKey,
        model: GEMINI_MODEL,
        mode: hasKey ? 'GEMINI_AI' : 'HYBRID_FALLBACK'
    });
};

exports.ask = async (req, res) => {
    try {
        const { message, history } = req.body || {};

        if (!message || !String(message).trim()) {
            return res.status(400).json({ message: 'Vui lòng nhập nội dung câu hỏi.' });
        }

        const cleanMessage = String(message).trim().slice(0, 1000);

        // Kiểm tra rate-limit chống spam
        const rateKey = req.ip || 'unknown';
        const now = Date.now();
        const recent = (chatRateLimitMap.get(rateKey) || []).filter(ts => now - ts < CHAT_WINDOW_MS);
        if (recent.length >= CHAT_MAX_PER_WINDOW) {
            return res.status(429).json({
                message: 'Bạn đang gửi câu hỏi hơi nhanh, vui lòng đợi 1 phút rồi hỏi tiếp nhé!'
            });
        }
        recent.push(now);
        chatRateLimitMap.set(rateKey, recent);

        const ctx = await loadRealtimeContext();
        const apiKey = (process.env.GEMINI_API_KEY || '').trim();

        // Nếu chưa cấu hình GEMINI_API_KEY -> dùng ngay Smart Fallback đọc dữ liệu thật từ MySQL
        if (!apiKey) {
            return res.json({
                answer: buildSmartFallbackAnswer(cleanMessage, ctx),
                provider: 'fallback',
                model: 'local-db-assistant'
            });
        }

        const systemPrompt = `Bạn là trợ lý AI thân thiện của nhà hàng Nhật Bản FutureSuShi. Trả lời khách bằng tiếng Việt, ngắn gọn (2-5 câu), rõ ràng, có thể dùng emoji nhẹ.
CHỈ trả lời dựa trên dữ liệu thực tế dưới đây, tuyệt đối không tự bịa món ăn, giá tiền hay mã giảm giá không có:

THÔNG TIN NHÀ HÀNG:
${RESTAURANT_INFO}

TÌNH TRẠNG BÀN HIỆN TẠI:
${ctx.tableText}

MÃ GIẢM GIÁ (VOUCHER) ĐANG MỞ:
${ctx.voucherText}

THỰC ĐƠN & GIÁ HIỆN TẠI:
${ctx.menuText}

Nếu khách hỏi vấn đề ngoài thông tin trên (khiếu nại đơn cụ thể, lỗi thanh toán ngân hàng...), hãy lịch sự xin lỗi và hướng dẫn khách gọi Hotline 0901 234 567 hoặc báo nhân viên tại quầy.`;

        // Chỉ giữ tối đa 8 tin nhắn gần nhất để tiết kiệm token và giữ ngữ cảnh gọn
        const safeHistory = Array.isArray(history)
            ? history
                .slice(-8)
                .filter(h => h && typeof h.text === 'string' && h.text.trim())
                .map(h => ({
                    role: h.role === 'bot' ? 'model' : 'user',
                    parts: [{ text: h.text.trim().slice(0, 800) }]
                }))
            : [];

        const contents = [...safeHistory, { role: 'user', parts: [{ text: cleanMessage }] }];

        const response = await fetch(`${GEMINI_URL}?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                system_instruction: { parts: [{ text: systemPrompt }] },
                contents,
                generationConfig: {
                    temperature: 0.4,
                    maxOutputTokens: 450
                }
            })
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            console.error('Gemini API error:', response.status, data);
            // Tự động fallback về bộ trả lời DB nội bộ để khách không gặp lỗi trắng
            return res.json({
                answer: buildSmartFallbackAnswer(cleanMessage, ctx),
                provider: 'fallback',
                model: 'local-db-assistant'
            });
        }

        const answer =
            data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
            buildSmartFallbackAnswer(cleanMessage, ctx);

        return res.json({
            answer,
            provider: 'gemini',
            model: GEMINI_MODEL
        });
    } catch (err) {
        console.error('Chatbot error:', err);
        return res.status(500).json({ message: 'Lỗi hệ thống chatbot, bạn vui lòng thử lại sau nhé.' });
    }
};
