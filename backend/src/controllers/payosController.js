const PayOSLib = require("@payos/node");
const { Order, OrderItem, RestaurantTable, Payment, Reservation, Notification, User, Voucher, sequelize } = require("../models");
const { Op } = require('sequelize');
const { awardLoyaltyPointsForOrder } = require('./orderController');

const PayOS = PayOSLib.default || (typeof PayOSLib === 'function' ? PayOSLib : PayOSLib.PayOS);

let payos;
if (PayOS) {
    payos = new PayOS(
        process.env.PAYOS_CLIENT_ID,
        process.env.PAYOS_API_KEY,
        process.env.PAYOS_CHECKSUM_KEY
    );
}

// Đồng bộ hoàn tất đơn hàng khi PayOS xác nhận PAID (Webhook hoặc đối soát thủ công)
async function completeOrderViaPayOS(orderId, orderCode) {
    const t = await sequelize.transaction();
    try {
        const order = await Order.findByPk(orderId, {
            include: [{ model: User, as: 'User' }],
            transaction: t
        });
        if (!order || order.paymentStatus === 'PAID') {
            await t.rollback();
            return order;
        }

        await order.update({
            paymentStatus: 'PAID',
            status: 'COMPLETED',
            paymentMethod: 'PAYOS'
        }, { transaction: t });

        await OrderItem.update(
            { status: 'SERVED' },
            { where: { order_id: order.id, status: ['WAITING', 'COOKING', 'DONE', 'PENDING_APPROVAL'] }, transaction: t }
        );

        const txnCode = `PAYOS-${orderCode}`;
        const [pRecord, created] = await Payment.findOrCreate({
            where: { order_id: order.id },
            defaults: {
                order_id: order.id,
                amount: order.finalPrice,
                paymentMethod: 'PAYOS',
                transactionCode: txnCode,
                status: 'SUCCESS',
                paidAt: new Date()
            },
            transaction: t
        });
        if (!created) {
            await pRecord.update({
                amount: order.finalPrice,
                paymentMethod: 'PAYOS',
                transactionCode: txnCode,
                status: 'SUCCESS',
                paidAt: new Date()
            }, { transaction: t });
        }

        if (typeof awardLoyaltyPointsForOrder === 'function') {
            await awardLoyaltyPointsForOrder(order, t);
        }

        if (order.table_id) {
            await RestaurantTable.update({ status: 'CLEANING' }, { where: { id: order.table_id }, transaction: t });

            if (Notification && typeof Notification.create === 'function') {
                const tbl = await RestaurantTable.findByPk(order.table_id, { transaction: t });
                await Notification.create({
                    title: `[CẦN DỌN BÀN] Bàn #${tbl?.tableNumber || order.table_id}`,
                    content: `Đơn #${order.id} tại Bàn #${tbl?.tableNumber || order.table_id} đã thanh toán PayOS thành công. Nhân viên phục vụ vui lòng dọn dẹp bàn.`,
                    type: 'ORDER',
                    isRead: false
                }, { transaction: t }).catch(() => {});
            }

            await Reservation.update(
                { status: 'COMPLETED' },
                { where: { table_id: order.table_id, status: 'CHECKED_IN' }, transaction: t }
            );
        }

        await t.commit();
        return order;
    } catch (err) {
        await t.rollback();
        throw err;
    }
}

exports.createPaymentLink = async (req, res, next) => {
    try {
        const { orderId, tableId, voucherCode } = req.body;
        let amount = 0;
        let description = "";
        let orderToUpdate = null;

        if (tableId) {
            // Thanh toán gộp theo bàn
            const orders = await Order.findAll({
                where: { table_id: tableId, paymentStatus: 'UNPAID' }
            });
            if (orders.length === 0) return res.status(404).json({ message: "Không tìm thấy hóa đơn chưa thanh toán cho bàn này" });

            amount = orders.reduce((sum, o) => sum + Number(o.finalPrice), 0);
            description = `TTOAN BAN B${tableId}`;
            orderToUpdate = orders;
        } else if (orderId) {
            // Thanh toán đơn lẻ (có hỗ trợ tính lại theo Voucher thu ngân vừa áp tại quầy)
            const order = await Order.findByPk(orderId, { include: [{ model: User, as: 'User' }] });
            if (!order) return res.status(404).json({ message: "Không tìm thấy đơn hàng" });

            const baseSub = Number(order.totalPrice ?? order.finalPrice ?? 0);
            const baseDisc = Number(order.discountAmount || 0);
            const baseTaxable = Math.max(0, baseSub - baseDisc);
            const baseVat = Number(order.vatAmount || 0) > 0 ? Number(order.vatAmount) : Math.round(baseTaxable * 0.08);
            amount = baseTaxable + baseVat;
            if (Number(order.vatAmount || 0) <= 0 && baseVat > 0) {
                await order.update({ vatRate: 8, vatAmount: baseVat, finalPrice: amount });
            }

            if (voucherCode !== undefined && String(voucherCode || '').trim() !== '') {
                const cleanCode = String(voucherCode).trim().toUpperCase();
                if (cleanCode !== String(order.voucherCode || '').toUpperCase()) {
                    const voucher = await Voucher.findOne({ where: { code: cleanCode, isActive: true } });
                    if (voucher) {
                        const { getVoucherTierRule, isTierEligibleForVoucher, hasCustomerUsedVoucher } = require('./operationsController');
                        const subtotal = Number(order.totalPrice || amount);
                        const userTier = order.User?.tier || 'GUEST';
                        const tierRule = getVoucherTierRule(voucher);
                        const usedBefore = await hasCustomerUsedVoucher(cleanCode, order.user_id, order.customerPhone || order.User?.phone, order.id);
                        if (!usedBefore && isTierEligibleForVoucher(userTier, tierRule.requiredTier) && subtotal >= Number(voucher.minOrderValue || 0)) {
                            const tierRates = { MEMBER: 0, SILVER: 0.03, GOLD: 0.05, VIP: 0.10 };
                            const tierDisc = order.User ? Math.round(subtotal * (tierRates[userTier] || 0)) : 0;
                            let vDisc = 0;
                            if (voucher.discountType === 'PERCENT') {
                                vDisc = Math.round((subtotal * Number(voucher.discountValue)) / 100);
                                if (voucher.maxDiscount) vDisc = Math.min(vDisc, Number(voucher.maxDiscount));
                            } else {
                                vDisc = Number(voucher.discountValue || 0);
                            }
                            const nextTaxable = Math.max(0, subtotal - tierDisc - vDisc);
                            const nextVat = Math.round(nextTaxable * 0.08);
                            const nextFinal = nextTaxable + nextVat;
                            await order.update({
                                voucher_id: voucher.id,
                                voucherCode: voucher.code,
                                discountAmount: tierDisc + vDisc,
                                vatRate: 8,
                                vatAmount: nextVat,
                                finalPrice: nextFinal
                            });
                            amount = nextFinal;
                        }
                    }
                }
            }

            description = `THANHTOAN DH${order.id}`;
            orderToUpdate = [order];
        } else {
            return res.status(400).json({ message: "Thiếu orderId hoặc tableId" });
        }

        const domain = process.env.PUBLIC_BASE_URL || "http://54.81.9.236:3000";
        const orderCode = Number(String(Math.floor(Date.now() / 1000)).slice(-8));

        const paymentBody = {
            orderCode: orderCode,
            amount: Math.max(2000, Math.round(amount)),
            description: description,
            returnUrl: `${domain}/api/payos/payment-success`,
            cancelUrl: `${domain}/api/payos/payment-cancel`,
        };

        const buildDirectVietQRResponse = async () => {
            const bankId = String(process.env.VIETQR_BANK_ID || '').trim();
            const accNo = String(process.env.VIETQR_ACCOUNT_NO || '').trim();
            const accName = String(process.env.VIETQR_ACCOUNT_NAME || 'FUTURESUSHI').trim();
            if (!bankId || !accNo) return null;

            const safeAmount = Math.max(1000, Math.round(amount));
            const qrUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accNo)}-compact2.png?amount=${safeAmount}&addInfo=${encodeURIComponent(description)}&accountName=${encodeURIComponent(accName)}`;

            for (const order of orderToUpdate) {
                const currentNote = order.note || "";
                if (!currentNote.includes(`[VIETQR:${orderCode}]`)) {
                    const updatedNote = `${currentNote} [VIETQR:${orderCode}]`.trim();
                    await order.update({ note: updatedNote });
                }
            }

            return {
                provider: 'VIETQR_DIRECT',
                orderCode,
                amount: safeAmount,
                qrCode: qrUrl,
                bankId,
                bankName: bankId.toUpperCase() === 'VCB' ? 'Vietcombank' : bankId.toUpperCase(),
                accountNo: accNo,
                accountName: accName,
                description,
                message: 'Đã tạo mã VietQR ngân hàng trực tiếp.'
            };
        };

        // Ưu tiên VietQR cá nhân nếu cấu hình QR_PAYMENT_PROVIDER=VIETQR (không tốn token/quota PayOS)
        if (String(process.env.QR_PAYMENT_PROVIDER || '').trim().toUpperCase() === 'VIETQR') {
            const directRes = await buildDirectVietQRResponse();
            if (directRes) return res.json(directRes);
        }

        let paymentLinkResponse;
        try {
            if (!payos || !process.env.PAYOS_CLIENT_ID || !process.env.PAYOS_API_KEY) {
                throw new Error('Chưa cấu hình PayOS keys');
            }
            if (payos.paymentRequests && typeof payos.paymentRequests.create === 'function') {
                paymentLinkResponse = await payos.paymentRequests.create(paymentBody);
            } else {
                paymentLinkResponse = await payos.createPaymentLink(paymentBody);
            }

            // Lưu orderCode để đối soát
            for (const order of orderToUpdate) {
                const currentNote = order.note || "";
                const updatedNote = `${currentNote} [PAYOS:${orderCode}]`.trim();
                await order.update({ note: updatedNote });
            }

            return res.json({ ...paymentLinkResponse, amount: Math.round(amount), provider: 'PAYOS' });
        } catch (payosErr) {
            const directRes = await buildDirectVietQRResponse();
            if (directRes) return res.json(directRes);
            throw payosErr;
        }

    } catch (error) {
        console.error("PayOS Create Error:", error.message);
        res.status(500).json({ message: "Lỗi kết nối PayOS", error: error.message });
    }
};

/**
 * Kiểm tra trạng thái đơn hàng trực tiếp từ PayOS (Dùng làm Fallback cho Polling)
 */
exports.checkOrderStatus = async (req, res) => {
    try {
        const { orderId } = req.params;
        const order = await Order.findByPk(orderId);
        if (!order) return res.status(404).json({ message: "Không tìm thấy đơn hàng" });

        // Nếu đơn đã thanh toán xong trong DB -> trả về PAID ngay
        if (String(order.paymentStatus || '').toUpperCase() === 'PAID') {
            return res.json({
                status: 'PAID',
                message: `Đơn hàng #${orderId} đã được thanh toán hoàn tất!`
            });
        }

        // Lấy mã PayOS gần nhất từ order.note hoặc Payment.transactionCode
        let orderCode = null;
        const noteText = String(order.note || '');
        const hasVietQrDirect = /\[VIETQR:\d+\]/.test(noteText);
        const noteMatches = noteText.match(/\[PAYOS:(\d+)\]/g);
        if (noteMatches && noteMatches.length) {
            orderCode = Number(noteMatches[noteMatches.length - 1].replace(/\D/g, ''));
        } else {
            const payment = await Payment.findOne({ where: { order_id: order.id } });
            const matchTxn = payment?.transactionCode?.match(/PAYOS-(\d+)/);
            if (matchTxn) {
                orderCode = Number(matchTxn[1]);
            }
        }

        const isVietQrMode = String(process.env.QR_PAYMENT_PROVIDER || '').trim().toUpperCase() === 'VIETQR';
        if ((hasVietQrDirect || isVietQrMode) && !orderCode) {
            const bankName = String(process.env.VIETQR_BANK_ID || 'VCB').toUpperCase() === 'VCB'
                ? 'Vietcombank'
                : String(process.env.VIETQR_BANK_ID || '').toUpperCase();
            const accNo = String(process.env.VIETQR_ACCOUNT_NO || '').trim();
            return res.json({
                status: order.paymentStatus,
                provider: 'VIETQR_DIRECT',
                message: `Đơn #${orderId} đang thanh toán qua VietQR ${bankName}${accNo ? ` (${accNo})` : ''} trực tiếp (không qua cổng PayOS). Vui lòng kiểm tra biến động số dư ngân hàng rồi bấm "Xác Nhận Đã Nhận Chuyển Khoản".`
            });
        }

        if (!payos || !process.env.PAYOS_CLIENT_ID || !process.env.PAYOS_API_KEY) {
            return res.json({
                status: order.paymentStatus,
                provider: 'VIETQR_DIRECT',
                message: "Hệ thống đang dùng VietQR cá nhân trực tiếp (không dùng API PayOS). Vui lòng đối chiếu biến động số dư ngân hàng rồi bấm Xác Nhận."
            });
        }

        if (!orderCode) {
            return res.json({
                status: order.paymentStatus,
                message: `Đơn hàng #${orderId} chưa tạo mã giao dịch PayOS (đang chọn Tiền mặt hoặc VietQR trực tiếp).`
            });
        }

        // Gọi API đối soát sang PayOS
        let paymentInfo;
        try {
            if (payos.paymentRequests && typeof payos.paymentRequests.getPaymentLinkInformation === 'function') {
                paymentInfo = await payos.paymentRequests.getPaymentLinkInformation(orderCode);
            } else {
                paymentInfo = await payos.getPaymentLinkInformation(orderCode);
            }
        } catch (payosErr) {
            console.error("[PayOS API Error]:", payosErr.message);
            return res.json({
                status: order.paymentStatus,
                payosStatus: 'UNAVAILABLE',
                message: `Không thể đối soát tự động trên PayOS (Mã #${orderCode}): ${payosErr.message || 'Cổng PayOS hết quota hoặc mã không tồn tại'}. Bạn vẫn có thể kiểm tra tiền về ngân hàng và bấm "Xác Nhận Đã Nhận Chuyển Khoản".`
            });
        }

        console.log(`[PayOS Check] Trạng thái đơn #${orderId} trên PayOS:`, paymentInfo.status);

        // Nếu PayOS báo đã trả, đồng bộ đầy đủ đơn, điểm thưởng, bàn CLEANING & đặt bàn COMPLETED
        if (paymentInfo.status === 'PAID') {
            await completeOrderViaPayOS(order.id, orderCode);
            return res.json({
                status: 'PAID',
                message: `PayOS xác nhận ĐÃ THANH TOÁN (Số tiền: ${paymentInfo.amountPaid || order.finalPrice}đ). Bàn đã chuyển sang Cần dọn!`,
                paymentInfo
            });
        }

        return res.json({
            status: order.paymentStatus,
            payosStatus: paymentInfo.status,
            message: `Trạng thái trên PayOS: ${paymentInfo.status}`,
            paymentInfo
        });

    } catch (error) {
        console.error("Check Status Error:", error.message);
        res.status(500).json({ message: "Lỗi đối soát PayOS", error: error.message });
    }
};

exports.payosWebhook = async (req, res) => {
    try {
        const webhookData = req.body;
        console.log(">>> NHẬN WEBHOOK TỪ PAYOS:", JSON.stringify(webhookData));

        if (webhookData.code === "00") {
            const { orderCode } = webhookData.data;

            const order = await Order.findOne({
                where: { note: { [Op.like]: `%[PAYOS:${orderCode}]%` } }
            });

            if (order && order.paymentStatus !== 'PAID') {
                await completeOrderViaPayOS(order.id, orderCode);
                console.log(`>>> WEBHOOK: Đơn hàng #${order.id} đã hoàn thành (PayOS), bàn chuyển CLEANING & cộng điểm.`);
            }
        }
        return res.json({ message: "Success" });
    } catch (error) {
        return res.status(200).json({ message: "Error handled" });
    }
};

exports.debugPayOS = async (req, res) => {
    res.json({
        available: !!payos,
        methods: payos ? Object.keys(payos) : []
    });
};

exports.paymentSuccess = (req, res) => {
    res.send("<div style='text-align:center; padding-top:100px;'><h1>Thanh toán thành công!</h1><p>Hệ thống đang cập nhật, vui lòng quay lại App.</p></div>");
};

exports.paymentCancel = (req, res) => {
    res.send("<div style='text-align:center; padding-top:100px;'><h1>Đã hủy thanh toán</h1></div>");
};
