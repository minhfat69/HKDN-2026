const { Order, OrderItem, Product, RestaurantTable, User, Reservation, Payment, Voucher, Notification, sequelize } = require('../models');
const { deductIngredientsByOrder } = require('./operationsController');

async function awardLoyaltyPointsForOrder(order, t) {
    if (!order || !order.user_id || order.isPointsAdded || typeof User?.findByPk !== 'function') return null;
    const user = await User.findByPk(order.user_id, { transaction: t });
    if (!user || typeof user.update !== 'function') return null;

    const paidAmount = Number(order.finalPrice || order.totalPrice || 0);
    // Tích điểm: 1% giá trị đơn (1 điểm = 1đ, tối thiểu 10 điểm nếu đơn > 0)
    const earnedPoints = paidAmount > 0 ? Math.max(10, Math.round(paidAmount * 0.01)) : 0;
    const nextPoints = Number(user.points || 0) + earnedPoints;
    const nextSpent = Number(user.totalSpent || 0) + paidAmount;

    let nextTier = user.tier || 'MEMBER';
    let nextMembershipTier = user.membershipTier || 'BAC';
    if (nextSpent >= 10000000 || nextPoints >= 100000) {
        nextTier = 'VIP';
        nextMembershipTier = 'VIP';
    } else if (nextSpent >= 4000000 || nextPoints >= 40000) {
        nextTier = 'GOLD';
        nextMembershipTier = 'VANG';
    } else if (nextSpent >= 1000000 || nextPoints >= 10000) {
        nextTier = 'SILVER';
        nextMembershipTier = 'BAC';
    }

    await user.update({
        points: nextPoints,
        totalSpent: nextSpent,
        tier: nextTier,
        membershipTier: nextMembershipTier
    }, { transaction: t });

    if (typeof order.update === 'function') {
        await order.update({ isPointsAdded: true }, { transaction: t });
    }
    return { earnedPoints, totalPoints: nextPoints, tier: nextTier };
}
exports.awardLoyaltyPointsForOrder = awardLoyaltyPointsForOrder;

// Chống spam click đặt món & gọi thanh toán từ phía khách hàng
const recentQrOrderMap = new Map();       // tableId -> timestamp (chặn click lặp trong 4s)
const recentPaymentReqMap = new Map();    // orderId -> timestamp (chặn spam gọi thu ngân trong 60s)

exports.createOrder = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { table_id, items, note, used_points, voucherCode, customerPhone, customerType, source } = req.body;

        // Chống khách bấm liên tiếp nút "Gửi đơn xuống Bếp" nhiều lần trong 4 giây
        const isCustomerQrReq = String(source || '').toUpperCase() === 'CUSTOMER_QR' ||
            !['ADMIN', 'STAFF', 'HOST', 'KITCHEN'].includes(String(req.user?.role || '').toUpperCase());
        if (isCustomerQrReq && table_id) {
            const key = `tbl_${table_id}`;
            const lastTs = recentQrOrderMap.get(key) || 0;
            if (Date.now() - lastTs < 4000) {
                await t.rollback();
                return res.status(429).json({
                    message: "Bạn vừa gửi đơn xong! Vui lòng đợi vài giây trước khi gửi lượt gọi món tiếp theo."
                });
            }
            recentQrOrderMap.set(key, Date.now());
        }
        // Xác định user_id: hỗ trợ chọn Khách vãng lai (GUEST) hoặc Thành viên (qua user_id, SĐT, hoặc Token khách hàng)
        let user_id = null;
        if (String(customerType || '').toUpperCase() === 'GUEST') {
            user_id = null;
        } else if (req.body.user_id) {
            user_id = Number(req.body.user_id) || null;
        } else if (customerPhone && typeof User?.findOne === 'function') {
            const memberByPhone = await User.findOne({ where: { phone: String(customerPhone).trim() }, transaction: t });
            if (!memberByPhone) {
                throw new Error(`Không tìm thấy tài khoản thành viên với SĐT "${customerPhone}"!`);
            }
            user_id = memberByPhone.id;
        } else if (req.user && !['ADMIN', 'STAFF', 'HOST', 'KITCHEN'].includes(String(req.user.role || '').toUpperCase())) {
            user_id = req.user.id;
        }

        console.log(">>> Create Order Request:", { table_id, user_id, used_points, voucherCode });

        if (!items || !items.length) {
            await t.rollback();
            return res.status(400).json({ message: "Đơn hàng phải có ít nhất một món ăn" });
        }

        let totalPrice = 0;
        const orderItemsData = [];

        // 1. Kiểm tra tồn kho và trạng thái phục vụ từng món
        for (const item of items) {
            const product = await Product.findByPk(item.product_id, { transaction: t });
            if (!product) {
                throw new Error(`Sản phẩm với ID ${item.product_id} không tồn tại`);
            }

            if (product.isAvailable === false) {
                throw new Error(`Món "${product.name}" hiện đang tạm ngưng phục vụ!`);
            }

            if (product.stock !== undefined && product.stock !== null) {
                if (product.stock < item.quantity) {
                    throw new Error(`Món "${product.name}" chỉ còn ${product.stock} suất trong kho, không đủ phục vụ (${item.quantity} suất)!`);
                }
            }

            const itemTotal = product.price * item.quantity;
            totalPrice += itemTotal;

            orderItemsData.push({
                product,
                product_id: item.product_id,
                quantity: item.quantity,
                unitPrice: product.price,
                totalPrice: itemTotal,
                note: item.note || ""
            });
        }

        // 2. Trừ số lượng tồn kho của món ăn & cập nhật trạng thái nếu hết hàng
        for (const orderItem of orderItemsData) {
            const product = orderItem.product;
            if (product.stock !== undefined && product.stock !== null) {
                const newStock = Math.max(0, product.stock - orderItem.quantity);
                const updateFields = { stock: newStock };
                if (newStock === 0) {
                    updateFields.isAvailable = false; // Tự động ngưng phục vụ nếu hết hàng trong kho
                }
                await product.update(updateFields, { transaction: t });
                console.log(`>>> Deducted ${orderItem.quantity} from product #${product.id} (${product.name}). New stock: ${newStock}`);
            }
        }

        // Xử lý điểm thưởng (1 điểm = 1đ) + Voucher giảm giá + Chiết khấu hạng thành viên
        // Điểm tích lũy chỉ dùng để xét thăng hạng (chỉ cộng dồn, KHÔNG trừ điểm khi đặt món)
        let discountAmount = 0;
        const pointsToUse = 0;
        let appliedVoucherId = null;
        let appliedVoucherCode = null;
        let orderCustomerTier = 'GUEST';
        let resolvedCustomerPhone = customerPhone ? String(customerPhone).trim() : null;

        if (user_id && typeof User?.findByPk === 'function') {
            const user = await User.findByPk(user_id, { transaction: t });
            if (user) {
                orderCustomerTier = user.tier || 'MEMBER';
                if (!resolvedCustomerPhone && user.phone) resolvedCustomerPhone = String(user.phone).trim();
                // Luôn áp dụng chiết khấu hạng thẻ Thành viên (SILVER: 3%, GOLD: 5%, VIP: 10%)
                const tierRates = { MEMBER: 0, SILVER: 0.03, GOLD: 0.05, VIP: 0.10 };
                const tierDisc = Math.round(totalPrice * (tierRates[user.tier] || 0));
                discountAmount += tierDisc;
            }
        }

        if (voucherCode && typeof Voucher?.findOne === 'function') {
            const cleanCode = String(voucherCode).trim().toUpperCase();
            const voucher = await Voucher.findOne({ where: { code: cleanCode, isActive: true }, transaction: t });
            if (!voucher) {
                throw new Error(`Mã giảm giá "${cleanCode}" không tồn tại hoặc đã ngừng hoạt động!`);
            }
            if (voucher.expiredAt && new Date(voucher.expiredAt) < new Date()) {
                throw new Error(`Mã giảm giá "${cleanCode}" đã hết hạn sử dụng!`);
            }
            if (voucher.usageLimit > 0 && voucher.usedCount >= voucher.usageLimit) {
                throw new Error(`Mã giảm giá "${cleanCode}" đã hết lượt sử dụng!`);
            }

            const { getVoucherTierRule, isTierEligibleForVoucher, hasCustomerUsedVoucher, TIER_LABEL } = require('./operationsController');
            const tierRule = getVoucherTierRule(voucher);
            if (!isTierEligibleForVoucher(orderCustomerTier, tierRule.requiredTier)) {
                throw new Error(`Mã "${cleanCode}" ${tierRule.tierNote.toLowerCase()}. Hạng hiện tại của bạn: ${TIER_LABEL[orderCustomerTier] || orderCustomerTier}.`);
            }

            const alreadyUsed = await hasCustomerUsedVoucher(cleanCode, user_id, resolvedCustomerPhone, null, t);
            if (alreadyUsed) {
                throw new Error(`Tài khoản / SĐT này đã sử dụng mã "${cleanCode}" trước đó (mỗi mã chỉ áp dụng 1 lần)!`);
            }

            if (totalPrice < Number(voucher.minOrderValue || 0)) {
                throw new Error(`Đơn hàng cần tối thiểu ${Number(voucher.minOrderValue).toLocaleString('vi-VN')}đ để áp dụng mã "${cleanCode}"!`);
            }

            let vDisc = 0;
            if (voucher.discountType === 'PERCENT') {
                vDisc = Math.round((totalPrice * Number(voucher.discountValue)) / 100);
                if (voucher.maxDiscount) vDisc = Math.min(vDisc, Number(voucher.maxDiscount));
            } else {
                vDisc = Number(voucher.discountValue || 0);
            }
            discountAmount += vDisc;
            appliedVoucherId = voucher.id;
            appliedVoucherCode = voucher.code;
            if (typeof voucher.update === 'function') {
                await voucher.update({ usedCount: Number(voucher.usedCount || 0) + 1 }, { transaction: t });
            }
        }

        const taxableAmount = Math.max(0, totalPrice - discountAmount);
        const vatAmount = Math.round(taxableAmount * 0.08);
        const finalPrice = taxableAmount + vatAmount;
        const callerRole = String(req.user?.role || '').toUpperCase();
        const isStaffCreated = ['ADMIN', 'STAFF', 'HOST', 'KITCHEN'].includes(callerRole) && req.body.source !== 'CUSTOMER_QR';
        // Khách tự đặt qua Web/QR -> trạng thái PENDING_APPROVAL để Lễ tân/Thu ngân duyệt trước khi đẩy xuống Bếp KDS
        const initialItemStatus = isStaffCreated ? 'WAITING' : 'PENDING_APPROVAL';
        const initialOrderStatus = isStaffCreated ? 'CONFIRMED' : 'PENDING';

        // 3. TÁCH LƯỢT GỌI (roundNumber) TRÊN CÙNG HÓA ĐƠN CỦA BÀN:
        // Không bao giờ cộng dồn món gọi thêm vào dòng món đã nấu/đã hoàn thành -> tạo lượt gọi mới để KDS tách thẻ độc lập!
        if (table_id && typeof Order?.findOne === 'function') {
            const existingActiveOrder = await Order.findOne({
                where: {
                    table_id,
                    paymentStatus: 'UNPAID',
                    status: ['PENDING', 'CONFIRMED', 'PREPARING', 'READY']
                },
                include: [{ model: OrderItem, as: 'OrderItems' }],
                transaction: t
            });

            if (existingActiveOrder) {
                const maxRound = (existingActiveOrder.OrderItems || []).reduce(
                    (max, oi) => Math.max(max, Number(oi.roundNumber || 1)),
                    0
                );
                const nextRound = maxRound + 1;

                for (const newItem of orderItemsData) {
                    await OrderItem.create({
                        order_id: existingActiveOrder.id,
                        product_id: newItem.product_id,
                        quantity: newItem.quantity,
                        unitPrice: newItem.unitPrice,
                        totalPrice: newItem.totalPrice,
                        note: newItem.note,
                        roundNumber: nextRound,
                        status: initialItemStatus
                    }, { transaction: t });
                }

                const mergedUserId = String(customerType || '').toUpperCase() === 'GUEST'
                    ? existingActiveOrder.user_id || null
                    : (user_id || existingActiveOrder.user_id || null);

                const mergedTotalPrice = Number(existingActiveOrder.totalPrice || 0) + totalPrice;
                let mergedDiscount = Number(existingActiveOrder.discountAmount || 0) + (appliedVoucherCode ? (discountAmount) : 0);

                if (mergedUserId && typeof User?.findByPk === 'function') {
                    const mergedMember = await User.findByPk(mergedUserId, { transaction: t });
                    if (mergedMember) {
                        const tierRates = { MEMBER: 0, SILVER: 0.03, GOLD: 0.05, VIP: 0.10 };
                        const tierDiscOnMerged = Math.round(mergedTotalPrice * (tierRates[mergedMember.tier] || 0));
                        mergedDiscount = Math.max(mergedDiscount, tierDiscOnMerged);
                    }
                }

                const mergedTaxable = Math.max(0, mergedTotalPrice - mergedDiscount);
                const mergedVatAmount = Math.round(mergedTaxable * 0.08);
                const mergedFinalPrice = mergedTaxable + mergedVatAmount;
                const mergedNote = [existingActiveOrder.note, note].filter(Boolean).join(' | ');
                const nextOrderStatus = isStaffCreated
                    ? (String(existingActiveOrder.status).toUpperCase() === 'READY' ? 'CONFIRMED' : existingActiveOrder.status)
                    : 'PENDING';

                await existingActiveOrder.update({
                    user_id: mergedUserId,
                    customerPhone: resolvedCustomerPhone || existingActiveOrder.customerPhone,
                    totalPrice: mergedTotalPrice,
                    discountAmount: mergedDiscount,
                    vatRate: 8,
                    vatAmount: mergedVatAmount,
                    finalPrice: mergedFinalPrice,
                    note: mergedNote || existingActiveOrder.note,
                    status: nextOrderStatus,
                    voucher_id: appliedVoucherId || existingActiveOrder.voucher_id,
                    voucherCode: appliedVoucherCode || existingActiveOrder.voucherCode
                }, { transaction: t });

                await RestaurantTable.update(
                    { status: 'OCCUPIED' },
                    { where: { id: table_id }, transaction: t }
                );

                await t.commit();

                const updatedOrder = await Order.findByPk(existingActiveOrder.id, {
                    include: [
                        { model: OrderItem, as: 'OrderItems', include: [{ model: Product, as: 'Product' }] },
                        { model: User, as: 'User', attributes: ['id', 'fullName', 'phone', 'points', 'tier'] }
                    ]
                });

                return res.status(200).json({
                    message: isStaffCreated
                        ? `Đã thêm Lượt gọi #${nextRound} vào Đơn #${existingActiveOrder.id} và chuyển thẳng xuống Bếp KDS!`
                        : `Đã gửi Lượt gọi #${nextRound} vào Đơn #${existingActiveOrder.id} — đang chờ Lễ tân/Thu ngân xác nhận chuyển Bếp!`,
                    merged: true,
                    roundNumber: nextRound,
                    data: updatedOrder
                });
            }
        }

        const orderPayload = {
            table_id,
            user_id: user_id || null,
            customerPhone: resolvedCustomerPhone || null,
            totalPrice,
            discountAmount,
            vatRate: 8,
            vatAmount,
            finalPrice,
            note,
            status: initialOrderStatus,
            paymentStatus: 'UNPAID'
        };
        if (appliedVoucherId) orderPayload.voucher_id = appliedVoucherId;
        if (appliedVoucherCode) orderPayload.voucherCode = appliedVoucherCode;

        const order = await Order.create(orderPayload, { transaction: t });

        const itemsWithOrderId = orderItemsData.map(item => ({
            product_id: item.product_id,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            totalPrice: item.totalPrice,
            note: item.note,
            roundNumber: 1,
            status: initialItemStatus,
            order_id: order.id
        }));
        await OrderItem.bulkCreate(itemsWithOrderId, { transaction: t });

        if (table_id) {
            await RestaurantTable.update(
                { status: 'OCCUPIED' },
                { where: { id: table_id }, transaction: t }
            );
        }

        await t.commit();

        const createdOrder = await Order.findByPk(order.id, {
            include: [
                { model: OrderItem, as: 'OrderItems', include: [{ model: Product, as: 'Product' }] }
            ]
        });

        res.status(201).json({
            message: isStaffCreated
                ? "Đặt món thành công — đã đẩy xuống Bếp KDS!"
                : "Đã gửi món thành công — đang chờ Lễ tân / Thu ngân kiểm tra và chuyển Bếp!",
            data: createdOrder
        });

    } catch (error) {
        if (t) await t.rollback();
        console.error("Create Order Error:", error);
        res.status(400).json({ message: error.message });
    }
};

exports.getAllOrders = async (req, res, next) => {
    try {
        const { status, paymentStatus } = req.query;
        const whereClause = {};
        if (status) whereClause.status = status;
        if (paymentStatus) whereClause.paymentStatus = paymentStatus;

        const orders = await Order.findAll({
            where: whereClause,
            include: [
                { model: RestaurantTable, as: 'RestaurantTable' },
                { model: User, as: 'User', attributes: ['id', 'fullName', 'phone', 'points', 'tier'] },
                {
                    model: OrderItem,
                    as: 'OrderItems',
                    include: [{ model: Product, as: 'Product' }]
                }
            ],
            order: [['created_at', 'DESC']]
        });
        res.json(orders);
    } catch (error) {
        console.error("Get All Orders Error:", error);
        next(error);
    }
};

exports.getOrderById = async (req, res, next) => {
    try {
        const { id } = req.params;
        const order = await Order.findByPk(id, {
            include: [
                { model: RestaurantTable, as: 'RestaurantTable' },
                { model: User, as: 'User', attributes: ['id', 'fullName', 'phone', 'points', 'tier'] },
                {
                    model: OrderItem,
                    as: 'OrderItems',
                    include: [{ model: Product, as: 'Product' }]
                }
            ]
        });

        if (!order) {
            return res.status(404).json({ message: "Không tìm thấy đơn hàng" });
        }
        res.json(order);
    } catch (error) {
        console.error("Get Order By Id Error:", error);
        next(error);
    }
};

exports.updateOrderStatus = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id } = req.params;
        const { status } = req.body;

        const order = await Order.findByPk(id, {
            include: [{ model: OrderItem, as: 'OrderItems' }],
            transaction: t
        });

        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy đơn hàng" });
        }

        const oldStatus = String(order.status).toUpperCase();
        const newStatus = String(status).toUpperCase();

        // Lễ tân (HOST) chỉ được phép hủy đơn (từ chối đơn khách tự gọi QR), không được đổi trạng thái chế biến của Bếp
        const callerRole = String(req.user?.role || '').toUpperCase();
        if (callerRole === 'HOST' && newStatus !== 'CANCELLED') {
            await t.rollback();
            return res.status(403).json({
                message: "Lễ tân chỉ được phép hủy đơn chờ duyệt, không thể đổi trạng thái chế biến của Bếp."
            });
        }

        // Nếu chuyển sang CANCELLED và trước đó chưa CANCELLED -> Hoàn lại số lượng tồn kho
        if (newStatus === 'CANCELLED' && oldStatus !== 'CANCELLED') {
            for (const item of order.OrderItems || []) {
                const product = await Product.findByPk(item.product_id, { transaction: t });
                if (product) {
                    const restoredStock = (product.stock || 0) + item.quantity;
                    await product.update({
                        stock: restoredStock,
                        isAvailable: true // Mở lại món ăn nếu hoàn lại kho
                    }, { transaction: t });
                    console.log(`>>> Restored ${item.quantity} to product #${product.id} (${product.name}). New stock: ${restoredStock}`);
                }
            }
        }

        if (['READY', 'COMPLETED'].includes(newStatus)) {
            await deductIngredientsByOrder(order.id, t);
        }

        await order.update({ status: newStatus }, { transaction: t });
        // Đồng bộ trạng thái OrderItem khi cập nhật trạng thái đơn tổng thể
        if (newStatus === 'CONFIRMED') {
            await OrderItem.update({ status: 'WAITING' }, { where: { order_id: order.id, status: 'PENDING_APPROVAL' }, transaction: t });
        } else if (newStatus === 'PREPARING') {
            await OrderItem.update({ status: 'COOKING' }, { where: { order_id: order.id, status: ['PENDING_APPROVAL', 'WAITING'] }, transaction: t });
        } else if (newStatus === 'READY') {
            await OrderItem.update({ status: 'DONE' }, { where: { order_id: order.id, status: ['PENDING_APPROVAL', 'WAITING', 'COOKING'] }, transaction: t });
        } else if (newStatus === 'COMPLETED') {
            await OrderItem.update({ status: 'SERVED' }, { where: { order_id: order.id, status: ['PENDING_APPROVAL', 'WAITING', 'COOKING', 'DONE'] }, transaction: t });
        } else if (newStatus === 'CANCELLED') {
            await OrderItem.update({ status: 'CANCELLED' }, { where: { order_id: order.id }, transaction: t });
        }

        await t.commit();

        res.json({ message: "Cập nhật trạng thái thành công", data: order });
    } catch (error) {
        if (t) await t.rollback();
        console.error("Update Order Status Error:", error);
        next(error);
    }
};

exports.deleteOrder = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id } = req.params;
        const order = await Order.findByPk(id, {
            include: [{ model: OrderItem, as: 'OrderItems' }],
            transaction: t
        });

        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy đơn hàng" });
        }

        // Hoàn trả tồn kho nếu đơn hủy/xóa chưa bị CANCELLED trước đó
        if (String(order.status).toUpperCase() !== 'CANCELLED') {
            for (const item of order.OrderItems || []) {
                const product = await Product.findByPk(item.product_id, { transaction: t });
                if (product) {
                    const restoredStock = (product.stock || 0) + item.quantity;
                    await product.update({
                        stock: restoredStock,
                        isAvailable: true
                    }, { transaction: t });
                }
            }
        }

        await order.destroy({ transaction: t });
        await t.commit();
        res.json({ message: "Xóa đơn hàng thành công" });
    } catch (error) {
        if (t) await t.rollback();
        console.error("Delete Order Error:", error);
        next(error);
    }
};

// Hủy đột xuất 1 món cụ thể trong đơn hàng ngay từ Khu vực Chế biến Bếp (KDS) hoặc POS khi hết nguyên liệu
exports.cancelOrderItemFromKitchen = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id, itemId } = req.params;
        const { reason, markSoldOut } = req.body || {};

        const order = await Order.findByPk(id, {
            include: [{ model: OrderItem, as: 'OrderItems', include: [{ model: Product, as: 'Product' }] }],
            transaction: t
        });

        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy đơn hàng" });
        }

        const targetItem = (order.OrderItems || []).find(oi => String(oi.id) === String(itemId) || String(oi.product_id) === String(itemId));
        if (!targetItem) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy món ăn cần hủy trong đơn hàng này" });
        }

        const productName = targetItem.Product?.name || `Món #${targetItem.product_id}`;
        const canceledQty = Number(targetItem.quantity || 1);
        const canceledAmount = Number(targetItem.totalPrice || (Number(targetItem.unitPrice || 0) * canceledQty));
        const cleanReason = String(reason || "Hết món đột xuất tại Bếp").trim();

        // Nếu bếp báo hết món đột xuất -> tự động khóa món (isAvailable = false, stock = 0) để khách không đặt tiếp được
        const product = await Product.findByPk(targetItem.product_id, { transaction: t });
        if (product) {
            if (markSoldOut !== false) {
                await product.update({ isAvailable: false, stock: 0 }, { transaction: t });
            } else {
                await product.update({ stock: Number(product.stock || 0) + canceledQty }, { transaction: t });
            }
        }

        // Đánh dấu món bị hủy (giữ lại bản ghi để ghi nhận VoidLog hợp lệ, không mất lịch sử)
        await targetItem.update({ status: 'CANCELLED' }, { transaction: t });

        // Ghi log vào bảng VoidLog (đúng schema order_item_id, authorizedBy) và Ca thu ngân đang mở
        try {
            const { VoidLog, Shift } = require('../models');
            const adminFallback = !req.user?.id ? await User.findOne({ where: { role: 'ADMIN' }, transaction: t }) : null;
            const authorizerId = req.user?.id || adminFallback?.id || 1;
            if (typeof VoidLog?.create === 'function') {
                await VoidLog.create({
                    order_item_id: targetItem.id,
                    type: 'VOID',
                    reason: `[BẾP HỦY MÓN] ${cleanReason}`,
                    quantity: canceledQty,
                    authorizedBy: authorizerId
                }, { transaction: t });
            }
            if (typeof Shift?.findOne === 'function') {
                const openShift = await Shift.findOne({ where: { status: 'OPEN' }, order: [['id', 'DESC']], transaction: t });
                if (openShift) {
                    const timeStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
                    const logEntry = `[${timeStr}] BẾP HỦY MÓN "${productName}" x${canceledQty} (Đơn #${order.id}, -${canceledAmount.toLocaleString('vi-VN')}đ) • Lý do: ${cleanReason}`;
                    const nextNote = openShift.note ? `${openShift.note} | ${logEntry}` : logEntry;
                    await openShift.update({ note: nextNote }, { transaction: t });
                }
            }
        } catch (logErr) {
            console.warn("VoidLog/Shift write warning:", logErr.message);
        }

        const remainingItems = (order.OrderItems || []).filter(oi =>
            oi.id !== targetItem.id && String(oi.status || '').toUpperCase() !== 'CANCELLED'
        );

        const cancelLogNote = `[Bếp hủy món: ${productName} x${canceledQty} - ${cleanReason}]`;
        const nextOrderNote = order.note ? `${order.note} | ${cancelLogNote}` : cancelLogNote;

        // Nếu đơn không còn món nào hoạt động -> Hủy luôn cả đơn hàng (reset cả vatAmount = 0)
        if (remainingItems.length === 0) {
            await order.update({
                status: 'CANCELLED',
                totalPrice: 0,
                discountAmount: 0,
                vatRate: 8,
                vatAmount: 0,
                finalPrice: 0,
                note: nextOrderNote
            }, { transaction: t });

            if (order.table_id) {
                await RestaurantTable.update({ status: 'AVAILABLE' }, { where: { id: order.table_id }, transaction: t });
            }

            await t.commit();
            return res.json({
                message: `Đã hủy món "${productName}" (Lý do: ${cleanReason}). Vì đơn không còn món nào khác nên Đơn #${order.id} đã chuyển sang ĐÃ HỦY!`,
                orderCancelled: true
            });
        }

        // L01: Tính lại tổng tiền + chiết khấu + thuế GTGT (VAT 8%) chính xác sau khi hủy 1 món
        const nextTotalPrice = remainingItems.reduce((sum, oi) => sum + Number(oi.totalPrice || (Number(oi.unitPrice || 0) * Number(oi.quantity || 1))), 0);
        const nextDiscount = Math.min(Number(order.discountAmount || 0), nextTotalPrice);
        const nextTaxable = Math.max(0, nextTotalPrice - nextDiscount);
        const nextVatAmount = Math.round(nextTaxable * 0.08);
        const nextFinalPrice = nextTaxable + nextVatAmount;

        const remainingStatuses = remainingItems.map(oi => String(oi.status || 'WAITING').toUpperCase());
        let nextOrderStatus = order.status;
        if (remainingStatuses.every(s => s === 'DONE' || s === 'SERVED')) {
            nextOrderStatus = 'READY';
        } else if (remainingStatuses.some(s => s === 'COOKING' || s === 'DONE' || s === 'SERVED')) {
            nextOrderStatus = 'PREPARING';
        } else if (remainingStatuses.every(s => s === 'WAITING')) {
            nextOrderStatus = 'CONFIRMED';
        }

        await order.update({
            status: nextOrderStatus,
            totalPrice: nextTotalPrice,
            discountAmount: nextDiscount,
            vatRate: 8,
            vatAmount: nextVatAmount,
            finalPrice: nextFinalPrice,
            note: nextOrderNote
        }, { transaction: t });

        await t.commit();
        res.json({
            message: `Đã báo hủy món "${productName} (x${canceledQty})" khỏi Đơn #${order.id} và tính lại tổng (gồm VAT 8%): ${nextFinalPrice.toLocaleString('vi-VN')}đ!`,
            orderCancelled: false,
            data: {
                orderId: order.id,
                totalPrice: nextTotalPrice,
                discountAmount: nextDiscount,
                vatAmount: nextVatAmount,
                finalPrice: nextFinalPrice
            }
        });
    } catch (error) {
        if (t) await t.rollback();
        console.error("Cancel Order Item From Kitchen Error:", error);
        res.status(400).json({ message: error.message || "Không thể hủy món" });
    }
};

exports.getCurrentOrderByTable = async (req, res, next) => {
    try {
        const { tableId } = req.params;

        const orders = await Order.findAll({
            where: {
                table_id: tableId,
                paymentStatus: 'UNPAID',
                status: ['PENDING', 'CONFIRMED', 'PREPARING', 'READY']
            },
            include: [
                {
                    model: OrderItem,
                    as: 'OrderItems',
                    include: [{ model: Product, as: 'Product' }]
                }
            ]
        });

        if (!orders || orders.length === 0) {
            return res.json([]); // Trả về mảng rỗng thay vì 404 để tránh lỗi parsing trên Mobile
        }

        res.json(orders);
    } catch (error) {
        console.error("Get Current Order By Table Error:", error);
        next(error);
    }
};

// Khách tại bàn kiểm tra xem đơn hàng vừa theo dõi đã được Thu ngân thanh toán thành công chưa để hiện thông báo cảm ơn
exports.getTablePaymentStatus = async (req, res, next) => {
    try {
        const { tableId } = req.params;
        const { orderId } = req.query || {};

        let order = null;
        if (orderId) {
            order = await Order.findOne({
                where: { id: Number(orderId), table_id: Number(tableId) },
                include: [{ model: RestaurantTable, as: 'RestaurantTable' }]
            });
        }

        if (!order || String(order.paymentStatus || '').toUpperCase() !== 'PAID') {
            return res.json({ paid: false });
        }

        const finalPrice = Number(order.finalPrice || order.totalPrice || 0);
        const isMember = Boolean(order.user_id);
        const pointsEarned = isMember && finalPrice > 0 ? Math.max(10, Math.round(finalPrice * 0.01)) : 0;

        return res.json({
            paid: true,
            orderId: order.id,
            tableNumber: order.RestaurantTable?.tableNumber || Number(tableId),
            finalPrice,
            paymentMethod: order.paymentMethod || 'CASH',
            paidAt: order.updated_at || new Date(),
            isMember,
            pointsEarned
        });
    } catch (error) {
        console.error("Get Table Payment Status Error:", error);
        next(error);
    }
};

function resolvePaymentMethodAndCode(rawMethod, orderNote) {
    const upper = String(rawMethod || 'CASH').trim().toUpperCase();
    const payosMatches = String(orderNote || '').match(/\[PAYOS:(\d+)\]/g);
    const lastPayosCode = payosMatches && payosMatches.length
        ? payosMatches[payosMatches.length - 1].replace(/\D/g, '')
        : null;

    if (upper === 'CASH') {
        return { method: 'CASH', payosCode: null };
    }
    if (upper === 'PAYOS' || upper === 'VIETQR') {
        return { method: 'PAYOS', payosCode: lastPayosCode };
    }
    if (['BANK_TRANSFER', 'TRANSFER', 'BANKING', 'QR', 'QR_TRANSFER'].includes(upper)) {
        if (lastPayosCode) {
            return { method: 'PAYOS', payosCode: lastPayosCode };
        }
        return { method: 'QR_TRANSFER', payosCode: null };
    }
    return { method: upper, payosCode: lastPayosCode };
}

exports.payAllOrdersByTable = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { tableId } = req.params;
        const { paymentMethod } = req.body;

        const orders = await Order.findAll({
            where: {
                table_id: tableId,
                paymentStatus: 'UNPAID'
            }
        });

        if (orders.length === 0) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy đơn hàng cần thanh toán" });
        }

        // Kiểm tra trạng thái đơn hàng: Chỉ cho phép thanh toán nếu đơn hàng đã READY hoặc các trạng thái hợp lệ
        const invalidOrders = orders.filter(o => !['READY', 'COMPLETED'].includes(o.status));
        if (invalidOrders.length > 0) {
            await t.rollback();
            return res.status(400).json({
                message: "Không thể thanh toán. Có đơn hàng chưa hoàn thành chế biến.",
                invalidOrderIds: invalidOrders.map(o => o.id)
            });
        }

        // Cập nhật từng đơn và lưu vào bảng payments (đảm bảo tính lại VAT 8% & đánh dấu OrderItem -> SERVED)
        for (const o of orders) {
            const { method: resolvedMethod, payosCode } = resolvePaymentMethodAndCode(paymentMethod, o.note);
            const sub = Number(o.totalPrice ?? o.finalPrice ?? 0);
            const disc = Math.min(Number(o.discountAmount || 0), sub);
            const taxable = Math.max(0, sub - disc);
            const vatAmt = Math.round(taxable * 0.08);
            const finalAmt = taxable + vatAmt;

            await o.update({
                paymentStatus: 'PAID',
                status: 'COMPLETED',
                paymentMethod: resolvedMethod,
                vatRate: 8,
                vatAmount: vatAmt,
                finalPrice: finalAmt
            }, { transaction: t });

            await OrderItem.update(
                { status: 'SERVED' },
                { where: { order_id: o.id, status: ['WAITING', 'COOKING', 'DONE', 'PENDING_APPROVAL'] }, transaction: t }
            );

            const txnCode = payosCode ? `PAYOS-${payosCode}` : `PAY-TBL${tableId}-${o.id}-${Date.now()}`;
            const [pRecord, created] = await Payment.findOrCreate({
                where: { order_id: o.id },
                defaults: {
                    order_id: o.id,
                    amount: finalAmt,
                    paymentMethod: resolvedMethod,
                    transactionCode: txnCode,
                    status: 'SUCCESS',
                    paidAt: new Date()
                },
                transaction: t
            });
            if (!created) {
                await pRecord.update({
                    amount: finalAmt,
                    paymentMethod: resolvedMethod,
                    transactionCode: txnCode,
                    status: 'SUCCESS',
                    paidAt: new Date()
                }, { transaction: t });
            }
            await awardLoyaltyPointsForOrder(o, t);
        }

        // Sau khi khách ăn xong & thanh toán -> chuyển sang CLEANING (Cần dọn) và báo cho Lễ tân/Phục vụ
        await RestaurantTable.update(
            { status: 'CLEANING' },
            { where: { id: tableId }, transaction: t }
        );
        if (Notification && typeof Notification.create === 'function') {
            const tbl = await RestaurantTable.findByPk(tableId, { transaction: t });
            await Notification.create({
                title: `[CẦN DỌN BÀN] Bàn #${tbl?.tableNumber || tableId}`,
                content: `Khách tại Bàn #${tbl?.tableNumber || tableId} đã thanh toán xong. Vui lòng dọn bàn để đón khách tiếp theo.`,
                type: 'ORDER',
                isRead: false
            }, { transaction: t }).catch(() => {});
        }

        // Tự động hoàn thành lịch đặt bàn liên quan nếu có
        await Reservation.update(
            { status: 'COMPLETED' },
            {
                where: {
                    table_id: tableId,
                    status: 'CHECKED_IN'
                },
                transaction: t
            }
        );

        await t.commit();
        res.json({ message: `Đã thanh toán thành công ${orders.length} đơn hàng.` });
    } catch (error) {
        if (t) await t.rollback();
        console.error("Pay All Orders Error:", error);
        next(error);
    }
};

exports.payOrder = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id } = req.params;
        const { paymentMethod, cashGiven, voucherCode } = req.body || {};

        const order = await Order.findByPk(id, {
            include: [
                { model: OrderItem, as: 'OrderItems' },
                { model: User, as: 'User' }
            ],
            transaction: t
        });

        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy đơn hàng" });
        }

        if (order.paymentStatus === 'PAID') {
            await t.rollback();
            return res.status(400).json({ message: "Đơn hàng này đã được thanh toán trước đó" });
        }

        const activeItems = (order.OrderItems || []).filter(i => String(i.status || '').toUpperCase() !== 'CANCELLED');
        const allItemsDoneOrServed = activeItems.length > 0 && activeItems.every(i => ['DONE', 'SERVED'].includes(String(i.status || '').toUpperCase()));
        if (!['READY', 'COMPLETED'].includes(order.status) && !allItemsDoneOrServed) {
            await t.rollback();
            return res.status(400).json({ message: "Đơn hàng còn món chưa hoàn thành chế biến, chưa thể thanh toán!" });
        }

        // L01: Luôn tính lại VAT 8% từ (Tạm tính - Giảm giá) hiện hành để tránh dùng thuế cũ sau khi Bếp hủy món
        let finalTotalPrice = Number(order.totalPrice ?? order.finalPrice ?? 0);
        let finalDiscountAmount = Math.min(Number(order.discountAmount || 0), finalTotalPrice);
        let finalVoucherId = order.voucher_id;
        let finalVoucherCode = order.voucherCode;
        const baseTaxable = Math.max(0, finalTotalPrice - finalDiscountAmount);
        let finalVatAmount = Math.round(baseTaxable * 0.08);
        let requiredAmount = baseTaxable + finalVatAmount;

        if (voucherCode !== undefined && String(voucherCode || '').trim() !== '') {
            const cleanCode = String(voucherCode).trim().toUpperCase();
            if (cleanCode !== String(order.voucherCode || '').toUpperCase()) {
                const voucher = await Voucher.findOne({ where: { code: cleanCode, isActive: true }, transaction: t });
                if (!voucher) {
                    await t.rollback();
                    return res.status(404).json({ message: `Mã giảm giá "${cleanCode}" không tồn tại hoặc đã ngưng hoạt động!` });
                }
                if (voucher.expiredAt && new Date(voucher.expiredAt) < new Date()) {
                    await t.rollback();
                    return res.status(400).json({ message: `Mã giảm giá "${cleanCode}" đã hết hạn!` });
                }
                if (voucher.usageLimit > 0 && voucher.usedCount >= voucher.usageLimit) {
                    await t.rollback();
                    return res.status(400).json({ message: `Mã giảm giá "${cleanCode}" đã hết lượt sử dụng!` });
                }
                const { getVoucherTierRule, isTierEligibleForVoucher, hasCustomerUsedVoucher, TIER_LABEL } = require('./operationsController');
                const userTier = order.User?.tier || 'GUEST';
                const tierRule = getVoucherTierRule(voucher);
                if (!isTierEligibleForVoucher(userTier, tierRule.requiredTier)) {
                    await t.rollback();
                    return res.status(400).json({ message: `Mã "${cleanCode}" ${tierRule.tierNote.toLowerCase()}. Hạng khách: ${TIER_LABEL[userTier] || userTier}.` });
                }
                const alreadyUsed = await hasCustomerUsedVoucher(cleanCode, order.user_id, order.customerPhone || order.User?.phone, order.id, t);
                if (alreadyUsed) {
                    await t.rollback();
                    return res.status(400).json({ message: `Tài khoản / SĐT này đã sử dụng mã "${cleanCode}" trước đó (giới hạn 1 lần/mã)!` });
                }
                if (finalTotalPrice < Number(voucher.minOrderValue || 0)) {
                    await t.rollback();
                    return res.status(400).json({ message: `Đơn tối thiểu ${Number(voucher.minOrderValue).toLocaleString('vi-VN')}đ để áp mã "${cleanCode}"!` });
                }

                const tierRates = { MEMBER: 0, SILVER: 0.03, GOLD: 0.05, VIP: 0.10 };
                const tierDisc = order.User ? Math.round(finalTotalPrice * (tierRates[order.User.tier] || 0)) : 0;
                let vDisc = 0;
                if (voucher.discountType === 'PERCENT') {
                    vDisc = Math.round((finalTotalPrice * Number(voucher.discountValue)) / 100);
                    if (voucher.maxDiscount) vDisc = Math.min(vDisc, Number(voucher.maxDiscount));
                } else {
                    vDisc = Number(voucher.discountValue || 0);
                }
                finalDiscountAmount = tierDisc + vDisc;
                const nextTaxable = Math.max(0, finalTotalPrice - finalDiscountAmount);
                finalVatAmount = Math.round(nextTaxable * 0.08);
                requiredAmount = nextTaxable + finalVatAmount;
                finalVoucherId = voucher.id;
                finalVoucherCode = voucher.code;
                await voucher.update({ usedCount: Number(voucher.usedCount || 0) + 1 }, { transaction: t });
            }
        }

        const { method, payosCode } = resolvePaymentMethodAndCode(paymentMethod, order.note);

        // Kiểm tra tiền khách đưa khi thanh toán TIỀN MẶT (chặn số âm & thiếu tiền)
        if (method === 'CASH') {
            if (cashGiven === undefined || cashGiven === null || String(cashGiven).trim() === '') {
                await t.rollback();
                return res.status(400).json({
                    message: "Vui lòng nhập số tiền khách đưa trước khi xác nhận thanh toán tiền mặt!"
                });
            }
            const givenNum = Number(cashGiven);
            if (!Number.isFinite(givenNum) || givenNum < 0) {
                await t.rollback();
                return res.status(400).json({
                    message: "Số tiền khách đưa không hợp lệ! Không được nhập số âm."
                });
            }
            if (givenNum < requiredAmount) {
                const shortage = requiredAmount - givenNum;
                await t.rollback();
                return res.status(400).json({
                    message: `Khách chưa đưa đủ tiền! Tổng hóa đơn ${requiredAmount.toLocaleString('vi-VN')}₫, khách đưa ${givenNum.toLocaleString('vi-VN')}₫ (còn thiếu ${shortage.toLocaleString('vi-VN')}₫).`
                });
            }
        }

        await order.update({
            paymentStatus: 'PAID',
            status: 'COMPLETED',
            paymentMethod: method,
            discountAmount: finalDiscountAmount,
            vatRate: 8,
            vatAmount: finalVatAmount,
            finalPrice: requiredAmount,
            voucher_id: finalVoucherId,
            voucherCode: finalVoucherCode
        }, { transaction: t });

        // Đánh dấu mọi món chưa hủy là SERVED để dọn sạch khỏi màn hình Bếp KDS
        await OrderItem.update(
            { status: 'SERVED' },
            { where: { order_id: order.id, status: ['WAITING', 'COOKING', 'DONE', 'PENDING_APPROVAL'] }, transaction: t }
        );

        // Lưu thông tin thanh toán vào bảng payments (phân loại đúng CASH / PAYOS / QR_TRANSFER)
        const txnCode = payosCode ? `PAYOS-${payosCode}` : `PAY-${order.id}-${Date.now()}`;
        const [pRecord, created] = await Payment.findOrCreate({
            where: { order_id: order.id },
            defaults: {
                order_id: order.id,
                amount: requiredAmount,
                paymentMethod: method,
                transactionCode: txnCode,
                status: 'SUCCESS',
                paidAt: new Date()
            },
            transaction: t
        });
        if (!created) {
            await pRecord.update({
                amount: requiredAmount,
                paymentMethod: method,
                transactionCode: txnCode,
                status: 'SUCCESS',
                paidAt: new Date()
            }, { transaction: t });
        }

        await awardLoyaltyPointsForOrder(order, t);

        if (order.table_id) {
            // Chuyển bàn sang CLEANING (Cần dọn) và gửi thông báo cho nhân viên Lễ tân / Phục vụ
            await RestaurantTable.update(
                { status: 'CLEANING' },
                { where: { id: order.table_id }, transaction: t }
            );

            if (Notification && typeof Notification.create === 'function') {
                const tbl = await RestaurantTable.findByPk(order.table_id, { transaction: t });
                await Notification.create({
                    title: `[CẦN DỌN BÀN] Bàn #${tbl?.tableNumber || order.table_id}`,
                    content: `Đơn #${order.id} tại Bàn #${tbl?.tableNumber || order.table_id} đã thanh toán xong. Nhân viên phục vụ vui lòng dọn dẹp bàn.`,
                    type: 'ORDER',
                    isRead: false
                }, { transaction: t }).catch(() => {});
            }

            // Tự động hoàn thành lịch đặt bàn liên quan nếu có
            await Reservation.update(
                { status: 'COMPLETED' },
                {
                    where: {
                        table_id: order.table_id,
                        status: 'CHECKED_IN'
                    },
                    transaction: t
                }
            );
        }

        await t.commit();
        res.json({ message: "Thanh toán thành công! Bàn đã chuyển sang trạng thái 'Cần dọn' và đã báo nhân viên phục vụ." });
    } catch (error) {
        if (t) await t.rollback();
        console.error("Pay Order Error:", error);
        next(error);
    }
};

// Khách hàng tại bàn bấm "Gọi nhân viên thanh toán" -> Đẩy thông báo realtime về giao diện Thu ngân (chống spam 60s)
exports.requestPayment = async (req, res, next) => {
    try {
        const { id } = req.params;
        const reqKey = `payreq_${id}`;
        const lastReq = recentPaymentReqMap.get(reqKey) || 0;
        const elapsedMs = Date.now() - lastReq;
        if (elapsedMs < 60000) {
            const waitSec = Math.ceil((60000 - elapsedMs) / 1000);
            return res.status(429).json({
                message: `Yêu cầu thanh toán cho Đơn #${id} đã được gửi trước đó. Vui lòng đợi ${waitSec} giây trước khi gửi lại!`
            });
        }

        const order = await Order.findByPk(id, {
            include: [{ model: RestaurantTable, as: 'RestaurantTable' }]
        });
        if (!order) {
            return res.status(404).json({ message: "Không tìm thấy đơn hàng" });
        }
        recentPaymentReqMap.set(reqKey, Date.now());

        const tableNum = order.RestaurantTable?.tableNumber || order.table_id || 'Mang đi';
        const amount = Number(order.finalPrice ?? order.totalPrice ?? 0);
        if (Notification && typeof Notification.create === 'function') {
            await Notification.create({
                title: `[YÊU CẦU THANH TOÁN] Bàn #${tableNum} — Đơn #${order.id}`,
                content: `Khách tại Bàn #${tableNum} yêu cầu thanh toán Đơn #${order.id} (Tổng: ${amount.toLocaleString('vi-VN')}đ).`,
                type: 'PAYMENT',
                isRead: false
            });
        }
        res.json({ message: `Đã gửi yêu cầu thanh toán tới Thu ngân cho Bàn #${tableNum}!` });
    } catch (error) {
        next(error);
    }
};

exports.getMyOrders = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const orders = await Order.findAll({
            where: { user_id: userId },
            include: [
                { model: RestaurantTable, as: 'RestaurantTable' },
                {
                    model: OrderItem,
                    as: 'OrderItems',
                    include: [{ model: Product, as: 'Product' }]
                }
            ],
            order: [['created_at', 'DESC']]
        });
        res.json(orders);
    } catch (error) {
        console.error("Get My Orders Error:", error);
        next(error);
    }
};

// Đồng bộ lại trạng thái tổng thể của Order dựa trên trạng thái từng OrderItem (lượt gọi)
async function recalculateOrderStatusFromItems(orderId, transaction) {
    const order = await Order.findByPk(orderId, {
        include: [{ model: OrderItem, as: 'OrderItems' }],
        transaction
    });
    if (!order || ['COMPLETED', 'CANCELLED'].includes(String(order.status).toUpperCase())) return order;

    const activeItems = (order.OrderItems || []).filter(i => String(i.status || '').toUpperCase() !== 'CANCELLED');
    if (activeItems.length === 0) return order;

    const statuses = activeItems.map(i => String(i.status || 'WAITING').toUpperCase());
    let nextStatus = order.status;
    if (statuses.includes('COOKING')) {
        nextStatus = 'PREPARING';
    } else if (statuses.includes('WAITING')) {
        nextStatus = 'CONFIRMED';
    } else if (statuses.includes('PENDING_APPROVAL')) {
        nextStatus = 'PENDING';
    } else if (statuses.every(s => s === 'DONE' || s === 'SERVED')) {
        nextStatus = 'READY';
    }

    if (nextStatus !== order.status) {
        await order.update({ status: nextStatus }, { transaction });
    }
    return order;
}

// Lễ tân / Thu ngân kiểm tra đúng bàn & duyệt đơn khách tự gọi qua Web/QR -> chuyển Bếp KDS
exports.approveOrderToKitchen = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id } = req.params;
        const order = await Order.findByPk(id, {
            include: [{ model: OrderItem, as: 'OrderItems' }],
            transaction: t
        });
        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: 'Không tìm thấy đơn hàng' });
        }

        const pendingItems = (order.OrderItems || []).filter(i => String(i.status || '').toUpperCase() === 'PENDING_APPROVAL');
        if (pendingItems.length > 0) {
            await OrderItem.update(
                { status: 'WAITING' },
                { where: { order_id: order.id, status: 'PENDING_APPROVAL' }, transaction: t }
            );
        }

        await recalculateOrderStatusFromItems(order.id, t);
        await t.commit();
        res.json({ message: `Đã xác nhận Đơn #${order.id} và đẩy ${pendingItems.length || order.OrderItems.length} món xuống màn hình Bếp KDS!` });
    } catch (error) {
        if (t) await t.rollback();
        next(error);
    }
};

// Bếp KDS cập nhật trạng thái theo TỪNG LƯỢT GỌI (roundNumber): WAITING -> COOKING -> DONE -> SERVED
exports.updateRoundStatus = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id, roundNumber } = req.params;
        const targetStatus = String(req.body?.status || '').toUpperCase();
        const allowed = ['WAITING', 'COOKING', 'DONE', 'SERVED'];
        if (!allowed.includes(targetStatus)) {
            await t.rollback();
            return res.status(400).json({ message: `Trạng thái không hợp lệ. Chỉ chấp nhận: ${allowed.join(', ')}` });
        }

        const order = await Order.findByPk(id, { transaction: t });
        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: 'Không tìm thấy đơn hàng' });
        }

        const roundNum = Number(roundNumber || 1);
        await OrderItem.update(
            { status: targetStatus },
            {
                where: {
                    order_id: order.id,
                    roundNumber: roundNum,
                    status: ['WAITING', 'COOKING', 'DONE', 'SERVED']
                },
                transaction: t
            }
        );

        if (targetStatus === 'DONE') {
            await deductIngredientsByOrder(order.id, t);
        }

        await recalculateOrderStatusFromItems(order.id, t);
        await t.commit();
        res.json({ message: `Đã cập nhật Lượt #${roundNum} của Đơn #${order.id} sang ${targetStatus}!` });
    } catch (error) {
        if (t) await t.rollback();
        next(error);
    }
};

// Bếp KDS cập nhật trạng thái theo TỪNG MÓN (order_items.id)
exports.updateOrderItemStatus = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id, itemId } = req.params;
        const targetStatus = String(req.body?.status || '').toUpperCase();
        const allowed = ['WAITING', 'COOKING', 'DONE', 'SERVED'];
        if (!allowed.includes(targetStatus)) {
            await t.rollback();
            return res.status(400).json({ message: `Trạng thái món không hợp lệ.` });
        }

        const item = await OrderItem.findOne({ where: { id: itemId, order_id: id }, transaction: t });
        if (!item) {
            await t.rollback();
            return res.status(404).json({ message: 'Không tìm thấy món trong đơn hàng' });
        }

        await item.update({ status: targetStatus }, { transaction: t });
        if (targetStatus === 'DONE') {
            await deductIngredientsByOrder(id, t);
        }
        await recalculateOrderStatusFromItems(id, t);
        await t.commit();
        res.json({ message: `Đã cập nhật trạng thái món sang ${targetStatus}!` });
    } catch (error) {
        if (t) await t.rollback();
        next(error);
    }
};
