const {
    User, Product, Order, OrderItem, RestaurantTable, Payment, Cart, CartItem,
    Voucher, Shift, Ingredient, InventoryBatch, Recipe, InventoryTransaction, VoidLog, sequelize
} = require('../models');
const { Op } = require('sequelize');

async function recordInventoryTx({ ingredient_id, batch_id = null, type = 'IN', quantity = 0, unit = 'gram', note = '', transaction }) {
    if (!InventoryTransaction || typeof InventoryTransaction.create !== 'function') return;
    const qty = Number(quantity || 0);
    if (!ingredient_id || !Number.isFinite(qty) || qty <= 0) return;
    await InventoryTransaction.create({
        ingredient_id,
        batch_id,
        type,
        quantity: qty,
        unit: String(unit || 'gram').slice(0, 20),
        note: String(note || '').slice(0, 255),
        transactionDate: new Date().toISOString().slice(0, 10)
    }, { transaction }).catch(() => {});
}

// Tự động tính lại Giá vốn (COGS) và Số suất tối đa (stock) cho các món dựa trên Công thức Định lượng (Recipe) & Kho nguyên liệu (FEFO)
async function syncProductMetricsFromRecipes(transaction) {
    const [allRecipes, allIngredients, allBatches] = await Promise.all([
        Recipe.findAll({ transaction }),
        Ingredient.findAll({ transaction }),
        InventoryBatch.findAll({
            where: { quantityRemaining: { [Op.gt]: 0 } },
            order: [['expDate', 'ASC']],
            transaction
        })
    ]);

    const ingMap = new Map(allIngredients.map(i => [Number(i.id), i]));
    const fefoCostMap = new Map();
    for (const b of allBatches) {
        const iid = Number(b.ingredient_id);
        if (!fefoCostMap.has(iid) && Number(b.unitCost || 0) > 0) {
            fefoCostMap.set(iid, Number(b.unitCost));
        }
    }

    const recipesByProduct = new Map();
    for (const r of allRecipes) {
        const pid = Number(r.product_id);
        if (!recipesByProduct.has(pid)) recipesByProduct.set(pid, []);
        recipesByProduct.get(pid).push(r);
    }

    for (const [productId, recs] of recipesByProduct.entries()) {
        let computedCost = 0;
        let maxServings = Infinity;
        for (const r of recs) {
            const ing = ingMap.get(Number(r.ingredient_id));
            const reqAmt = Number(r.amountRequired || 0);
            if (!ing || reqAmt <= 0) continue;
            const unitCost = Number(ing.costPerUnit || 0) > 0
                ? Number(ing.costPerUnit)
                : (fefoCostMap.get(Number(ing.id)) || 0);
            computedCost += reqAmt * unitCost;
            const possible = Math.floor(Number(ing.totalQuantity || 0) / reqAmt);
            if (possible < maxServings) maxServings = possible;
        }
        const product = await Product.findByPk(productId, { transaction });
        if (!product) continue;
        const safeStock = Number.isFinite(maxServings) ? Math.max(0, maxServings) : product.stock;
        const updateFields = { stock: safeStock };
        if (computedCost > 0) {
            updateFields.costPrice = Math.round(computedCost);
        }
        if (safeStock <= 0) {
            updateFields.isAvailable = false;
        }
        await product.update(updateFields, { transaction });
    }
}
exports.syncProductMetricsFromRecipes = syncProductMetricsFromRecipes;

// Hàm phụ trợ: Tự động trừ kho nguyên vật liệu theo lô sắp hết hạn trước (FEFO) dựa trên Recipe
async function deductIngredientsByOrder(orderId, transaction) {
    const order = await Order.findByPk(orderId, {
        include: [{ model: OrderItem, as: 'OrderItems' }],
        transaction
    });
    if (!order || order.isRecipeDeducted) return;

    for (const item of order.OrderItems || []) {
        if (String(item.status || '').toUpperCase() === 'CANCELLED') continue;
        const recipes = await Recipe.findAll({ where: { product_id: item.product_id }, transaction });
        for (const rec of recipes) {
            let needed = Number(rec.amountRequired) * Number(item.quantity);
            const ingredient = await Ingredient.findByPk(rec.ingredient_id, { transaction });
            if (!ingredient) continue;

            // Lấy các lô còn tồn kho theo thứ tự hạn sử dụng gần nhất (FEFO)
            const batches = await InventoryBatch.findAll({
                where: { ingredient_id: ingredient.id, quantityRemaining: { [Op.gt]: 0 } },
                order: [['expDate', 'ASC']],
                transaction
            });

            for (const b of batches) {
                if (needed <= 0) break;
                const avail = Number(b.quantityRemaining);
                const take = Math.min(avail, needed);
                await b.update({ quantityRemaining: avail - take }, { transaction });
                await recordInventoryTx({
                    ingredient_id: ingredient.id,
                    batch_id: b.id,
                    type: 'OUT',
                    quantity: take,
                    unit: ingredient.unit,
                    note: `Xuất kho FEFO cho Đơn #${order.id} (Lô ${b.batchCode})`,
                    transaction
                });
                needed -= take;
            }

            const newTotal = Math.max(0, Number(ingredient.totalQuantity) - (Number(rec.amountRequired) * Number(item.quantity)));
            await ingredient.update({ totalQuantity: newTotal }, { transaction });
        }
    }
    await order.update({ isRecipeDeducted: true }, { transaction });
    await syncProductMetricsFromRecipes(transaction).catch(() => {});
}
exports.deductIngredientsByOrder = deductIngredientsByOrder;

// 1. TRA CỨU & TÌM KIẾM THÀNH VIÊN BẰNG TÊN / SĐT & KIỂM TRA VOUCHER / HẠNG THÀNH VIÊN (TIERING)
exports.searchMembers = async (req, res) => {
    try {
        const q = String(req.query.q || '').trim();
        const where = {};
        if (q) {
            where[Op.or] = [
                { fullName: { [Op.like]: `%${q}%` } },
                { phone: { [Op.like]: `%${q}%` } },
                { username: { [Op.like]: `%${q}%` } },
                { email: { [Op.like]: `%${q}%` } }
            ];
        }
        const users = await User.findAll({
            where,
            attributes: ['id', 'fullName', 'phone', 'email', 'username', 'points', 'totalSpent', 'tier', 'membershipTier', 'role', 'status'],
            order: [['points', 'DESC'], ['id', 'ASC']],
            limit: 30
        });
        res.json(users);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

exports.lookupMemberByPhone = async (req, res) => {
    try {
        const phone = String(req.query.phone || '').trim();
        if (!phone) return res.status(400).json({ message: 'Vui lòng nhập số điện thoại thành viên' });
        if (!/^(?:\+84|0)[0-9]{8,10}$/.test(phone)) {
            return res.status(400).json({ message: 'Số điện thoại không đúng định dạng (VD: 0912345678)' });
        }
        const user = await User.findOne({
            where: { phone },
            attributes: ['id', 'fullName', 'phone', 'points', 'totalSpent', 'tier', 'membershipTier', 'role']
        });
        if (!user) return res.status(404).json({ message: 'Không tìm thấy tài khoản thành viên với số điện thoại này' });
        res.json(user);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

const TIER_RANK = { ALL: -1, GUEST: -1, MEMBER: 0, SILVER: 1, GOLD: 2, VIP: 3 };
const TIER_LABEL = {
    ALL: 'Tất cả khách hàng',
    GUEST: 'Khách vãng lai',
    MEMBER: 'Thành viên (MEMBER)',
    SILVER: 'Hạng Bạc (SILVER)',
    GOLD: 'Hạng Vàng (GOLD)',
    VIP: 'Hạng VIP'
};

function getVoucherTierRule(voucherOrCode) {
    const isObj = voucherOrCode && typeof voucherOrCode === 'object';
    const code = String(isObj ? voucherOrCode.code : voucherOrCode || '').trim().toUpperCase();
    const explicitMinTier = isObj && voucherOrCode.minTier ? String(voucherOrCode.minTier).trim().toUpperCase() : null;

    let requiredTier = explicitMinTier;
    if (!requiredTier || requiredTier === 'ALL') {
        if (explicitMinTier === 'ALL' && !code.startsWith('VIP') && !code.startsWith('GOLD') && !code.startsWith('SILVER') && code !== 'SUSHI50K') {
            requiredTier = 'ALL';
        } else if (!explicitMinTier) {
            if (code.startsWith('VIP')) requiredTier = 'VIP';
            else if (code.startsWith('GOLD')) requiredTier = 'GOLD';
            else if (code.startsWith('SILVER') || code === 'SUSHI50K') requiredTier = 'SILVER';
            else requiredTier = 'ALL';
        }
    }

    const noteMap = {
        VIP: 'Chỉ dành cho hạng VIP (≥ 100.000 điểm)',
        GOLD: 'Dành cho hạng GOLD trở lên (≥ 40.000 điểm)',
        SILVER: 'Dành cho hạng SILVER trở lên (≥ 10.000 điểm)',
        MEMBER: 'Dành cho khách hàng có tài khoản Thành viên (từ MEMBER trở lên)',
        ALL: 'Áp dụng cho tất cả khách hàng'
    };
    return {
        requiredTier: requiredTier || 'ALL',
        tierNote: noteMap[requiredTier] || noteMap.ALL
    };
}

function isTierEligibleForVoucher(userTier, requiredTier) {
    if (!requiredTier || requiredTier === 'ALL') return true;
    const userRank = TIER_RANK[String(userTier || 'GUEST').toUpperCase()] ?? -1;
    const reqRank = TIER_RANK[String(requiredTier).toUpperCase()] ?? -1;
    return userRank >= reqRank;
}

// Kiểm tra giới hạn mỗi tài khoản / SĐT chỉ được dùng 1 lần cho mỗi mã Voucher
async function hasCustomerUsedVoucher(voucherCode, userId = null, phone = null, excludeOrderId = null, transaction = undefined) {
    const cleanCode = String(voucherCode || '').trim().toUpperCase();
    if (!cleanCode) return false;
    const cleanPhone = phone ? String(phone).trim() : '';
    if (!userId && !cleanPhone) return false;

    const identityOr = [];
    if (userId) identityOr.push({ user_id: Number(userId) });
    if (cleanPhone) {
        identityOr.push({ customerPhone: cleanPhone });
        identityOr.push({ recipientPhone: cleanPhone });
        identityOr.push({ note: { [Op.like]: `%[MEMBER:${cleanPhone}]%` } });
    }

    const where = {
        voucherCode: cleanCode,
        status: { [Op.ne]: 'CANCELLED' },
        [Op.or]: identityOr
    };
    if (excludeOrderId) {
        where.id = { [Op.ne]: Number(excludeOrderId) };
    }

    const usedCount = await Order.count({ where, transaction });
    return usedCount > 0;
}

exports.getVoucherTierRule = getVoucherTierRule;
exports.isTierEligibleForVoucher = isTierEligibleForVoucher;
exports.hasCustomerUsedVoucher = hasCustomerUsedVoucher;
exports.TIER_LABEL = TIER_LABEL;

exports.previewDiscount = async (req, res) => {
    try {
        const { subtotal, voucherCode, user_id, phone, orderId } = req.body;
        const amount = Number(subtotal || 0);
        let tierDiscount = 0;
        let tierName = 'GUEST';
        let memberInfo = null;

        let user = null;
        if (user_id) {
            user = await User.findByPk(user_id);
        } else if (phone) {
            user = await User.findOne({ where: { phone: String(phone).trim() } });
        }
        if (user) {
            tierName = user.tier || 'MEMBER';
            const tierRates = { MEMBER: 0, SILVER: 0.03, GOLD: 0.05, VIP: 0.10 };
            tierDiscount = Math.round(amount * (tierRates[tierName] || 0));
            memberInfo = {
                id: user.id,
                fullName: user.fullName,
                phone: user.phone,
                points: user.points || 0,
                tier: tierName
            };
        }

        let voucherDiscount = 0;
        let appliedVoucher = null;
        if (voucherCode) {
            const cleanCode = voucherCode.trim().toUpperCase();
            const v = await Voucher.findOne({ where: { code: cleanCode, isActive: true } });
            if (!v) return res.status(404).json({ message: 'Mã giảm giá không tồn tại hoặc đã ngừng hoạt động' });
            if (v.expiredAt && new Date(v.expiredAt) < new Date()) return res.status(400).json({ message: 'Mã giảm giá đã hết hạn' });
            if (v.usageLimit > 0 && v.usedCount >= v.usageLimit) return res.status(400).json({ message: 'Mã giảm giá đã hết lượt sử dụng' });

            const tierRule = getVoucherTierRule(v);
            if (!isTierEligibleForVoucher(tierName, tierRule.requiredTier)) {
                return res.status(400).json({
                    message: `Mã ${v.code} ${tierRule.tierNote.toLowerCase()}. Hạng hiện tại của bạn: ${TIER_LABEL[tierName] || tierName}.`
                });
            }

            const alreadyUsed = await hasCustomerUsedVoucher(v.code, user?.id || user_id, user?.phone || phone, orderId);
            if (alreadyUsed) {
                return res.status(400).json({
                    message: `Tài khoản / SĐT này đã sử dụng mã ${v.code} trước đó (mỗi mã chỉ được dùng tối đa 1 lần).`
                });
            }

            if (amount < Number(v.minOrderValue || 0)) return res.status(400).json({ message: `Đơn tối thiểu ${Number(v.minOrderValue).toLocaleString('vi-VN')}đ để dùng mã này` });

            if (v.discountType === 'PERCENT') {
                voucherDiscount = Math.round((amount * Number(v.discountValue)) / 100);
                if (v.maxDiscount) voucherDiscount = Math.min(voucherDiscount, Number(v.maxDiscount));
            } else {
                voucherDiscount = Number(v.discountValue);
            }
            appliedVoucher = {
                id: v.id,
                code: v.code,
                discountType: v.discountType,
                discountValue: v.discountValue,
                minTier: tierRule.requiredTier,
                requiredTier: tierRule.requiredTier,
                tierNote: tierRule.tierNote
            };
        }

        const totalDiscount = tierDiscount + voucherDiscount;
        const taxableAmount = Math.max(0, amount - totalDiscount);
        const vatAmount = Math.round(taxableAmount * 0.08);
        const finalPrice = taxableAmount + vatAmount;

        res.json({ subtotal: amount, tierName: user ? tierName : 'GUEST', tierDiscount, voucherDiscount, totalDiscount, vatRate: 8, vatAmount, finalPrice, memberInfo, appliedVoucher });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

exports.getAllVouchers = async (req, res) => {
    const { user_id, phone, includeSecret } = req.query || {};
    const callerRole = String(req.user?.role || '').toUpperCase();
    const canSeeSecret = includeSecret === 'true' && ['ADMIN', 'STAFF'].includes(callerRole);

    const list = await Voucher.findAll({ order: [['id', 'DESC']] });
    const visibleList = canSeeSecret
        ? list
        : list.filter(v => !Boolean(v.isSecret));

    const enriched = await Promise.all(visibleList.map(async v => {
        const plain = typeof v.toJSON === 'function' ? v.toJSON() : v;
        const rule = getVoucherTierRule(plain);
        const alreadyUsed = (user_id || phone)
            ? await hasCustomerUsedVoucher(plain.code, user_id, phone).catch(() => false)
            : false;
        return {
            ...plain,
            isSecret: Boolean(plain.isSecret),
            minTier: rule.requiredTier,
            requiredTier: rule.requiredTier,
            tierNote: rule.tierNote,
            alreadyUsed
        };
    }));
    res.json(enriched);
};

exports.createVoucher = async (req, res) => {
    try {
        const allowedTiers = ['ALL', 'MEMBER', 'SILVER', 'GOLD', 'VIP'];
        const rawTier = String(req.body.minTier || 'ALL').trim().toUpperCase();
        const rawSecret = req.body.isSecret;
        const isSecret = rawSecret === true || rawSecret === 'true' || rawSecret === 'on' || rawSecret === 1 || rawSecret === '1';
        const payload = {
            ...req.body,
            code: String(req.body.code || '').trim().toUpperCase(),
            minTier: allowedTiers.includes(rawTier) ? rawTier : 'ALL',
            isSecret
        };
        const created = await Voucher.create(payload);
        res.status(201).json(created);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
};

// 2. ĐẶT HÀNG WEB DELIVERY (L02: BẮT BUỘC ĐĂNG NHẬP, TẠO ĐƠN UNPAID — CHỈ ĐÁNH DẤU PAID KHI PAYOS / THU NGÂN XÁC NHẬN)
exports.createDeliveryOrder = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        if (!req.user || !req.user.id) {
            await t.rollback();
            return res.status(401).json({ message: 'Vui lòng đăng nhập tài khoản để đặt giao hàng!' });
        }

        const { items, deliveryAddress, recipientPhone, customerPhone, voucherCode, note, paymentMethod = 'PAYOS' } = req.body || {};
        const user_id = req.user.id;
        const cleanAddress = String(deliveryAddress || '').trim();
        const cleanPhone = String(recipientPhone || customerPhone || '').trim();
        const cleanNote = String(note || '').trim();

        if (!cleanAddress || cleanAddress.length < 5) {
            await t.rollback();
            return res.status(400).json({ message: 'Vui lòng nhập địa chỉ giao hàng chi tiết (ít nhất 5 ký tự)!' });
        }
        if (!cleanPhone || !/^(?:\+84|0)[0-9]{8,10}$/.test(cleanPhone)) {
            await t.rollback();
            return res.status(400).json({ message: 'Số điện thoại người nhận không hợp lệ (VD: 0912345678)!' });
        }
        if (!Array.isArray(items) || items.length === 0) {
            await t.rollback();
            return res.status(400).json({ message: 'Giỏ hàng trống, vui lòng chọn ít nhất 1 món!' });
        }

        const customer = await User.findByPk(user_id, { transaction: t });
        if (!customer) {
            await t.rollback();
            return res.status(404).json({ message: 'Không tìm thấy tài khoản người đặt!' });
        }

        let totalPrice = 0;
        const orderItemsData = [];
        for (const item of items) {
            const qty = Number(item?.quantity);
            if (!item?.product_id || !Number.isInteger(qty) || qty < 1 || qty > 99) {
                throw new Error('Số lượng món đặt phải là số nguyên từ 1 đến 99!');
            }
            const product = await Product.findByPk(item.product_id, { transaction: t });
            if (!product || !product.isAvailable || Number(product.stock || 0) < qty) {
                throw new Error(`Món "${product ? product.name : '#' + item.product_id}" hiện tạm hết hoặc không đủ số lượng phục vụ`);
            }
            const itemTotal = Number(product.price) * qty;
            totalPrice += itemTotal;
            orderItemsData.push({
                product_id: product.id,
                quantity: qty,
                unitPrice: product.price,
                totalPrice: itemTotal,
                note: String(item.note || '').trim(),
                roundNumber: 1,
                status: 'PENDING_APPROVAL'
            });
            await product.update({ stock: Number(product.stock) - qty }, { transaction: t });
        }

        // Tính ưu đãi hạng thành viên + Voucher (nếu có)
        const tierRates = { MEMBER: 0, SILVER: 0.03, GOLD: 0.05, VIP: 0.10 };
        const userTier = String(customer.tier || 'MEMBER').toUpperCase();
        const tierDiscount = Math.round(totalPrice * (tierRates[userTier] || 0));
        let voucherDiscount = 0;
        let appliedVoucherId = null;
        let appliedVoucherCode = null;

        if (voucherCode && String(voucherCode).trim() !== '') {
            const cleanCode = String(voucherCode).trim().toUpperCase();
            const voucher = await Voucher.findOne({ where: { code: cleanCode, isActive: true }, transaction: t });
            if (!voucher) throw new Error(`Mã giảm giá "${cleanCode}" không tồn tại hoặc đã ngưng hoạt động!`);
            if (voucher.expiredAt && new Date(voucher.expiredAt) < new Date()) throw new Error(`Mã giảm giá "${cleanCode}" đã hết hạn!`);
            if (voucher.usageLimit > 0 && voucher.usedCount >= voucher.usageLimit) throw new Error(`Mã giảm giá "${cleanCode}" đã hết lượt sử dụng!`);

            const tierRule = getVoucherTierRule(voucher);
            if (!isTierEligibleForVoucher(userTier, tierRule.requiredTier)) {
                throw new Error(`Mã "${cleanCode}" ${tierRule.tierNote.toLowerCase()}. Hạng của bạn: ${TIER_LABEL[userTier] || userTier}.`);
            }
            const alreadyUsed = await hasCustomerUsedVoucher(cleanCode, user_id, customer.phone || cleanPhone, null, t);
            if (alreadyUsed) {
                throw new Error(`Tài khoản / SĐT này đã sử dụng mã "${cleanCode}" trước đó!`);
            }
            if (totalPrice < Number(voucher.minOrderValue || 0)) {
                throw new Error(`Đơn tối thiểu ${Number(voucher.minOrderValue).toLocaleString('vi-VN')}đ để dùng mã "${cleanCode}"!`);
            }
            if (voucher.discountType === 'PERCENT') {
                voucherDiscount = Math.round((totalPrice * Number(voucher.discountValue)) / 100);
                if (voucher.maxDiscount) voucherDiscount = Math.min(voucherDiscount, Number(voucher.maxDiscount));
            } else {
                voucherDiscount = Number(voucher.discountValue || 0);
            }
            appliedVoucherId = voucher.id;
            appliedVoucherCode = voucher.code;
            await voucher.update({ usedCount: Number(voucher.usedCount || 0) + 1 }, { transaction: t });
        }

        const discountAmount = Math.min(totalPrice, tierDiscount + voucherDiscount);
        const taxableAmount = Math.max(0, totalPrice - discountAmount);
        const vatAmount = Math.round(taxableAmount * 0.08);
        const finalPrice = taxableAmount + vatAmount;

        // L02: Đơn giao hàng tạo ở trạng thái PENDING + UNPAID (chỉ đánh dấu PAID khi PayOS webhook hoặc Thu ngân xác nhận!)
        const orderCode = Number(String(Math.floor(Date.now() / 1000)).slice(-8));
        const bankId = String(process.env.VIETQR_BANK_ID || '').trim();
        const accNo = String(process.env.VIETQR_ACCOUNT_NO || '').trim();
        const accName = String(process.env.VIETQR_ACCOUNT_NAME || 'FUTURESUSHI').trim();
        const useDirectVietQr = String(process.env.QR_PAYMENT_PROVIDER || '').trim().toUpperCase() === 'VIETQR' && bankId && accNo;

        const order = await Order.create({
            orderType: 'DELIVERY',
            user_id,
            table_id: null,
            customerPhone: customer.phone || cleanPhone,
            deliveryAddress: cleanAddress,
            recipientPhone: cleanPhone,
            voucher_id: appliedVoucherId,
            voucherCode: appliedVoucherCode,
            totalPrice,
            discountAmount,
            vatRate: 8,
            vatAmount,
            finalPrice,
            note: `[WEB-DELIVERY] Đ/c: ${cleanAddress} - SĐT: ${cleanPhone}.${cleanNote ? ' ' + cleanNote : ''}${useDirectVietQr ? ` [VIETQR:${orderCode}]` : ''}`,
            status: 'PENDING',
            paymentStatus: 'UNPAID',
            paymentMethod: String(paymentMethod || 'PAYOS').toUpperCase()
        }, { transaction: t });

        await OrderItem.bulkCreate(orderItemsData.map(i => ({ ...i, order_id: order.id })), { transaction: t });

        // Xóa giỏ hàng lưu trong DB của user sau khi tạo đơn thành công
        if (Cart && CartItem) {
            const userCart = await Cart.findOne({ where: { user_id }, transaction: t });
            if (userCart) {
                await CartItem.destroy({ where: { cart_id: userCart.id }, transaction: t });
                await userCart.update({ totalPrice: 0 }, { transaction: t });
            }
        }

        await t.commit();

        const transferDesc = `GIAOHANG DH${order.id}`;
        let paymentQr = null;
        if (useDirectVietQr) {
            const safeAmount = Math.max(1000, Math.round(finalPrice));
            paymentQr = {
                provider: 'VIETQR_DIRECT',
                orderCode,
                amount: safeAmount,
                qrCode: `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accNo)}-compact2.png?amount=${safeAmount}&addInfo=${encodeURIComponent(transferDesc)}&accountName=${encodeURIComponent(accName)}`,
                bankId,
                bankName: bankId.toUpperCase() === 'VCB' ? 'Vietcombank' : bankId.toUpperCase(),
                accountNo: accNo,
                accountName: accName,
                description: transferDesc
            };
        }

        res.status(201).json({
            message: 'Đã tạo đơn giao hàng (Chờ thanh toán & xác nhận)! Vui lòng quét mã QR thanh toán để bếp tiến hành chuẩn bị món.',
            data: order,
            paymentSummary: {
                subtotal: totalPrice,
                tierDiscount,
                voucherDiscount,
                discountAmount,
                vatAmount,
                finalPrice
            },
            paymentQr
        });
    } catch (err) {
        await t.rollback();
        res.status(400).json({ message: err.message });
    }
};

exports.getMyDeliveryPaymentStatus = async (req, res) => {
    try {
        const order = await Order.findOne({
            where: { id: Number(req.params.id), user_id: req.user.id }
        });
        if (!order) return res.status(404).json({ message: 'Không tìm thấy đơn hàng của bạn' });
        res.json({
            orderId: order.id,
            status: order.status,
            paymentStatus: order.paymentStatus,
            paid: String(order.paymentStatus || '').toUpperCase() === 'PAID',
            finalPrice: Number(order.finalPrice || 0),
            paymentMethod: order.paymentMethod || 'PAYOS'
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

exports.getMyDeliveryPaymentQr = async (req, res) => {
    try {
        const order = await Order.findOne({
            where: { id: Number(req.params.id), user_id: req.user.id }
        });
        if (!order) return res.status(404).json({ message: 'Không tìm thấy đơn giao hàng của bạn' });
        if (String(order.paymentStatus || '').toUpperCase() === 'PAID') {
            return res.json({ paid: true, message: 'Đơn hàng này đã được thanh toán hoàn tất!' });
        }
        if (String(order.status || '').toUpperCase() === 'CANCELLED') {
            return res.status(400).json({ message: 'Đơn hàng đã bị hủy, không thể thanh toán!' });
        }

        const payosController = require('./payosController');
        req.body = { orderId: order.id };
        return payosController.createPaymentLink(req, res);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// 3. THU NGÂN: HỦY MÓN / HAO HỤT (VOID / WASTE CẦN PIN QUẢN LÝ) & QUẢN LÝ CA
exports.voidOrWasteOrder = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { id } = req.params;
        const { managerPin, reason, isWaste } = req.body;
        const validPin = process.env.MANAGER_PIN || '123456';

        if (String(managerPin) !== String(validPin)) {
            await t.rollback();
            return res.status(403).json({ message: 'Mã PIN Quản lý không chính xác! Từ chối hủy món/hao hụt.' });
        }

        const order = await Order.findByPk(id, { include: [{ model: OrderItem, as: 'OrderItems' }], transaction: t });
        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: 'Không tìm thấy đơn hàng' });
        }

        if (!isWaste) {
            for (const item of order.OrderItems || []) {
                const product = await Product.findByPk(item.product_id, { transaction: t });
                if (product) {
                    await product.update({ stock: (product.stock || 0) + item.quantity, isAvailable: true }, { transaction: t });
                }
            }
        } else {
            // Nếu là Waste (Bếp làm hỏng), tự động trừ kho nguyên liệu để tính vào chi phí hao hụt P&L
            await deductIngredientsByOrder(order.id, t);
        }

        const cancelReasonText = reason || (isWaste ? 'Bếp làm hỏng (Waste)' : 'Khách trả món (Void)');
        await order.update({
            status: 'CANCELLED',
            cancelReason: cancelReasonText,
            isWaste: !!isWaste
        }, { transaction: t });

        // Lưu vào bảng void_logs
        const adminUser = await User.findOne({ where: { role: 'ADMIN' }, transaction: t });
        const authorizerId = (req.user && req.user.id) || (adminUser ? adminUser.id : 1);
        if (VoidLog && typeof VoidLog.create === 'function') {
            for (const item of order.OrderItems || []) {
                await VoidLog.create({
                    order_item_id: item.id,
                    type: isWaste ? 'WASTE' : 'VOID',
                    reason: cancelReasonText,
                    quantity: item.quantity || 1,
                    authorizedBy: authorizerId
                }, { transaction: t });
            }
        }

        // Ghi log trực tiếp vào Ca thu ngân đang mở (nếu có)
        const openShift = await Shift.findOne({ where: { status: 'OPEN' }, order: [['id', 'DESC']], transaction: t });
        if (openShift) {
            const timeStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
            const logLine = `[${timeStr}] Hủy đơn #${order.id} (${isWaste ? 'WASTE - Hao hụt bếp' : 'VOID - Hoàn kho'}): ${cancelReasonText} (${Number(order.finalPrice || order.totalPrice || 0).toLocaleString('vi-VN')}đ)`;
            const nextNote = openShift.note ? `${openShift.note} | ${logLine}` : logLine;
            await openShift.update({ note: nextNote }, { transaction: t });
        }

        await t.commit();
        res.json({ message: `Đã duyệt hủy đơn #${order.id} bằng mã PIN Quản lý (${isWaste ? 'Hao hụt Bếp' : 'Hoàn kho'}) và ghi vào nhật ký ca!`, data: order });
    } catch (err) {
        await t.rollback();
        res.status(400).json({ message: err.message });
    }
};

exports.openShift = async (req, res) => {
    try {
        const { openingCash, note } = req.body;
        const existing = await Shift.findOne({ where: { status: 'OPEN' } });
        if (existing) return res.status(400).json({ message: 'Đang có ca làm việc mở, vui lòng đóng ca trước khi mở ca mới' });

        const shift = await Shift.create({
            staff_id: req.user ? req.user.id : null,
            openingCash: Number(openingCash || 0),
            note: note || 'Mở ca đầu ngày'
        });
        res.status(201).json({ message: 'Đã mở ca làm việc thành công', data: shift });
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
};

exports.closeShift = async (req, res) => {
    try {
        const { closingCashActual, note } = req.body;
        const shift = await Shift.findOne({ where: { status: 'OPEN' }, order: [['id', 'DESC']] });
        if (!shift) return res.status(404).json({ message: 'Không có ca làm việc nào đang mở' });

        const cashPayments = await Payment.findAll({
            where: {
                paymentMethod: 'CASH',
                status: 'SUCCESS',
                paidAt: { [Op.gte]: shift.openedAt }
            }
        });
        const cashRevenue = cashPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const expectedCash = Number(shift.openingCash) + cashRevenue;
        const actual = Number(closingCashActual || 0);
        const discrepancy = actual - expectedCash;

        await shift.update({
            closingCashActual: actual,
            expectedCash,
            discrepancy,
            status: 'CLOSED',
            closedAt: new Date(),
            note: note || shift.note
        });

        res.json({
            message: 'Đã đóng ca và đối soát tiền mặt thành công',
            data: { shift, cashRevenue, expectedCash, actual, discrepancy }
        });
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
};

exports.getCurrentShift = async (req, res) => {
    const shift = await Shift.findOne({
        include: [{ model: User, as: 'staff', attributes: ['id', 'fullName', 'username'] }],
        order: [['id', 'DESC']]
    });
    res.json(shift || null);
};

exports.getShiftLogs = async (req, res) => {
    try {
        const [shifts, cancelledOrders, voidLogs] = await Promise.all([
            Shift.findAll({
                include: [{ model: User, as: 'staff', attributes: ['id', 'fullName', 'username', 'role'] }],
                order: [['id', 'DESC']],
                limit: 30
            }),
            Order.findAll({
                where: { status: 'CANCELLED' },
                include: [
                    { model: User, as: 'User', attributes: ['id', 'fullName', 'phone'] },
                    { model: RestaurantTable, as: 'RestaurantTable' },
                    { model: OrderItem, as: 'OrderItems', include: [{ model: Product, as: 'Product', attributes: ['id', 'name'] }] }
                ],
                order: [['updated_at', 'DESC']],
                limit: 30
            }),
            VoidLog && typeof VoidLog.findAll === 'function'
                ? VoidLog.findAll({
                    include: [
                        { model: User, as: 'authorizer', attributes: ['id', 'fullName', 'username'] },
                        { model: OrderItem, as: 'orderItem', include: [{ model: Product, as: 'Product', attributes: ['id', 'name'] }] }
                    ],
                    order: [['id', 'DESC']],
                    limit: 50
                }).catch(() => [])
                : []
        ]);

        res.json({
            shifts,
            cancelledOrders,
            voidLogs
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// 4. ADMIN: QUẢN LÝ KHO BARCODE, LÔ HÀNG MFG/EXP (FEFO), ĐỊNH LƯỢNG RECIPE & BÁO CÁO P&L
exports.getInventory = async (req, res) => {
    const ingredients = await Ingredient.findAll({
        include: [{ model: InventoryBatch, as: 'batches' }],
        order: [['id', 'ASC']]
    });
    const formatted = ingredients.map(ing => {
        const plain = ing.get({ plain: true });
        plain.batches = (plain.batches || []).sort((a, b) => new Date(a.expDate) - new Date(b.expDate));
        plain.fefoSuggestion = plain.batches.find(b => Number(b.quantityRemaining) > 0) || null;
        return plain;
    });
    res.json(formatted);
};

exports.importStockByBarcode = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { barcode, name, unit, quantity, unitCost, mfgDate, expDate } = req.body;
        if (!barcode || !quantity) {
            await t.rollback();
            return res.status(400).json({ message: 'Vui lòng quét mã Barcode và nhập số lượng' });
        }
        let ingredient = await Ingredient.findOne({ where: { barcode: barcode.trim() }, transaction: t });
        if (!ingredient) {
            ingredient = await Ingredient.create({
                barcode: barcode.trim(),
                name: name || `Nguyên liệu ${barcode}`,
                unit: unit || 'gram',
                totalQuantity: 0,
                costPerUnit: Number(unitCost || 0)
            }, { transaction: t });
        }

        const batch = await InventoryBatch.create({
            ingredient_id: ingredient.id,
            batchCode: `LOT-${barcode.trim()}-${Date.now().toString().slice(-4)}`,
            quantityImported: Number(quantity),
            quantityRemaining: Number(quantity),
            unitCost: Number(unitCost || ingredient.costPerUnit || 0),
            mfgDate: mfgDate || new Date().toISOString().slice(0, 10),
            expDate: expDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
        }, { transaction: t });

        await ingredient.update({
            totalQuantity: Number(ingredient.totalQuantity) + Number(quantity),
            costPerUnit: Number(unitCost || ingredient.costPerUnit)
        }, { transaction: t });

        await recordInventoryTx({
            ingredient_id: ingredient.id,
            batch_id: batch.id,
            type: 'IN',
            quantity: Number(quantity),
            unit: ingredient.unit,
            note: `Nhập kho Barcode (Lô ${batch.batchCode})`,
            transaction: t
        });

        await syncProductMetricsFromRecipes(t);

        await t.commit();
        res.status(201).json({ message: 'Nhập kho bằng mã Barcode thành công & đã tự động cập nhật số suất + Giá vốn (COGS) các món liên quan!', data: { ingredient, batch } });
    } catch (err) {
        await t.rollback();
        res.status(400).json({ message: err.message });
    }
};

exports.getRecipes = async (req, res) => {
    const list = await Recipe.findAll({
        include: [
            { model: Product, as: 'product', attributes: ['id', 'name', 'price', 'costPrice', 'stock'] },
            { model: Ingredient, as: 'ingredient', attributes: ['id', 'name', 'unit', 'barcode', 'totalQuantity', 'costPerUnit'] }
        ]
    });
    res.json(list);
};

exports.saveRecipe = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { product_id, ingredient_id, amountRequired } = req.body;
        const amt = Number(amountRequired);
        if (!product_id || !ingredient_id || !Number.isFinite(amt) || amt <= 0) {
            await t.rollback();
            return res.status(400).json({ message: 'Vui lòng chọn món ăn, nguyên liệu và nhập định lượng > 0!' });
        }
        const [rec, created] = await Recipe.findOrCreate({
            where: { product_id, ingredient_id },
            defaults: { amountRequired: amt },
            transaction: t
        });
        if (!created) await rec.update({ amountRequired: amt }, { transaction: t });
        await syncProductMetricsFromRecipes(t);
        await t.commit();
        res.json({ message: 'Đã lưu công thức định lượng (Recipe) & tự động tính lại Số suất + Giá vốn (COGS)!', data: rec });
    } catch (err) {
        await t.rollback();
        res.status(400).json({ message: err.message });
    }
};

exports.deleteRecipe = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const rec = await Recipe.findByPk(req.params.id, { transaction: t });
        if (!rec) {
            await t.rollback();
            return res.status(404).json({ message: 'Không tìm thấy dòng công thức định lượng!' });
        }
        await rec.destroy({ transaction: t });
        await syncProductMetricsFromRecipes(t);
        await t.commit();
        res.json({ message: 'Đã xóa định lượng công thức & đồng bộ lại tồn kho món ăn!' });
    } catch (err) {
        await t.rollback();
        res.status(400).json({ message: err.message });
    }
};

exports.updateIngredient = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const ing = await Ingredient.findByPk(req.params.id, { transaction: t });
        if (!ing) {
            await t.rollback();
            return res.status(404).json({ message: 'Không tìm thấy nguyên liệu trong kho!' });
        }

        const { barcode, name, unit, costPerUnit, minThreshold, totalQuantity } = req.body;
        const nextName = name !== undefined ? String(name).trim() : ing.name;
        const nextBarcode = barcode !== undefined ? String(barcode).trim() : ing.barcode;
        const nextUnit = unit !== undefined ? String(unit).trim() : ing.unit;
        const nextCost = costPerUnit !== undefined ? Number(costPerUnit) : Number(ing.costPerUnit || 0);
        const nextMin = minThreshold !== undefined ? Number(minThreshold) : Number(ing.minThreshold || 0);

        if (!nextName || !nextBarcode || !nextUnit) {
            await t.rollback();
            return res.status(400).json({ message: 'Tên nguyên liệu, mã Barcode và đơn vị không được để trống!' });
        }
        if (!Number.isFinite(nextCost) || nextCost < 0 || !Number.isFinite(nextMin) || nextMin < 0) {
            await t.rollback();
            return res.status(400).json({ message: 'Giá vốn và ngưỡng cảnh báo phải là số >= 0!' });
        }

        const updateFields = {
            barcode: nextBarcode,
            name: nextName,
            unit: nextUnit,
            costPerUnit: nextCost,
            minThreshold: nextMin
        };

        // Nếu Admin điều chỉnh trực tiếp tổng tồn kho -> đồng bộ lại lô FEFO để không lệch sổ kho
        if (totalQuantity !== undefined && totalQuantity !== '' && totalQuantity !== null) {
            const targetQty = Number(totalQuantity);
            if (!Number.isFinite(targetQty) || targetQty < 0) {
                await t.rollback();
                return res.status(400).json({ message: 'Số lượng tồn kho phải là số >= 0!' });
            }
            const batches = await InventoryBatch.findAll({
                where: { ingredient_id: ing.id },
                order: [['expDate', 'ASC'], ['id', 'ASC']],
                transaction: t
            });
            const currentSum = batches.reduce((s, b) => s + Number(b.quantityRemaining || 0), 0);
            let diff = targetQty - currentSum;

            if (batches.length === 0 && targetQty > 0) {
                const today = new Date().toISOString().slice(0, 10);
                const nextWeek = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
                const newAdjBatch = await InventoryBatch.create({
                    ingredient_id: ing.id,
                    batchCode: `ADJ-${nextBarcode}-${Date.now().toString().slice(-4)}`,
                    quantityImported: targetQty,
                    quantityRemaining: targetQty,
                    unitCost: nextCost,
                    mfgDate: today,
                    expDate: nextWeek
                }, { transaction: t });
                await recordInventoryTx({
                    ingredient_id: ing.id,
                    batch_id: newAdjBatch.id,
                    type: 'IN',
                    quantity: targetQty,
                    unit: nextUnit,
                    note: `Điều chỉnh tồn kho khởi tạo (${nextName})`,
                    transaction: t
                });
            } else if (diff > 0 && batches.length > 0) {
                const latestBatch = batches[batches.length - 1];
                await latestBatch.update({
                    quantityRemaining: Number(latestBatch.quantityRemaining || 0) + diff,
                    quantityImported: Math.max(Number(latestBatch.quantityImported || 0), Number(latestBatch.quantityRemaining || 0) + diff)
                }, { transaction: t });
                await recordInventoryTx({
                    ingredient_id: ing.id,
                    batch_id: latestBatch.id,
                    type: 'IN',
                    quantity: diff,
                    unit: nextUnit,
                    note: `Điều chỉnh tăng tồn kho (${nextName})`,
                    transaction: t
                });
            } else if (diff < 0) {
                let toReduce = Math.abs(diff);
                for (const b of batches) {
                    if (toReduce <= 0) break;
                    const rem = Number(b.quantityRemaining || 0);
                    const take = Math.min(rem, toReduce);
                    await b.update({ quantityRemaining: rem - take }, { transaction: t });
                    await recordInventoryTx({
                        ingredient_id: ing.id,
                        batch_id: b.id,
                        type: 'OUT',
                        quantity: take,
                        unit: nextUnit,
                        note: `Điều chỉnh giảm tồn kho (${nextName})`,
                        transaction: t
                    });
                    toReduce -= take;
                }
            }
            updateFields.totalQuantity = targetQty;
        }

        await ing.update(updateFields, { transaction: t });
        await syncProductMetricsFromRecipes(t);
        await t.commit();
        res.json({ message: `Đã cập nhật nguyên liệu "${nextName}" & tự động đồng bộ Số suất + Giá vốn (COGS)!`, data: ing });
    } catch (err) {
        await t.rollback();
        res.status(400).json({ message: err.message });
    }
};

exports.deleteIngredient = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const ing = await Ingredient.findByPk(req.params.id, { transaction: t });
        if (!ing) {
            await t.rollback();
            return res.status(404).json({ message: 'Không tìm thấy nguyên liệu cần xóa!' });
        }
        const ingName = ing.name;
        await Recipe.destroy({ where: { ingredient_id: ing.id }, transaction: t });
        const { InventoryTransaction } = require('../models');
        if (InventoryTransaction && typeof InventoryTransaction.destroy === 'function') {
            await InventoryTransaction.destroy({ where: { ingredient_id: ing.id }, transaction: t });
        }
        await InventoryBatch.destroy({ where: { ingredient_id: ing.id }, transaction: t });
        await ing.destroy({ transaction: t });
        await syncProductMetricsFromRecipes(t);
        await t.commit();
        res.json({ message: `Đã xóa nguyên liệu "${ingName}" cùng các lô FEFO & công thức liên quan!` });
    } catch (err) {
        await t.rollback();
        res.status(400).json({ message: err.message });
    }
};

exports.updateBatch = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const batch = await InventoryBatch.findByPk(req.params.id, { transaction: t });
        if (!batch) {
            await t.rollback();
            return res.status(404).json({ message: 'Không tìm thấy lô hàng FEFO!' });
        }
        const { batchCode, quantityRemaining, unitCost, mfgDate, expDate } = req.body;
        const nextRem = quantityRemaining !== undefined ? Number(quantityRemaining) : Number(batch.quantityRemaining || 0);
        const nextCost = unitCost !== undefined ? Number(unitCost) : Number(batch.unitCost || 0);
        if (!Number.isFinite(nextRem) || nextRem < 0 || !Number.isFinite(nextCost) || nextCost < 0) {
            await t.rollback();
            return res.status(400).json({ message: 'Số lượng còn lại và giá vốn lô hàng phải >= 0!' });
        }

        const oldRem = Number(batch.quantityRemaining || 0);
        await batch.update({
            batchCode: batchCode ? String(batchCode).trim() : batch.batchCode,
            quantityRemaining: nextRem,
            unitCost: nextCost,
            mfgDate: mfgDate || batch.mfgDate,
            expDate: expDate || batch.expDate
        }, { transaction: t });

        // Tự động cộng lại tổng tồn kho của nguyên liệu cha từ tất cả các lô FEFO
        const allBatches = await InventoryBatch.findAll({ where: { ingredient_id: batch.ingredient_id }, transaction: t });
        const sumRemaining = allBatches.reduce((s, b) => s + Number(b.quantityRemaining || 0), 0);
        const parentIng = await Ingredient.findByPk(batch.ingredient_id, { transaction: t });
        if (parentIng) {
            await parentIng.update({ totalQuantity: sumRemaining, costPerUnit: nextCost > 0 ? nextCost : parentIng.costPerUnit }, { transaction: t });
            const batchDiff = nextRem - oldRem;
            if (batchDiff !== 0) {
                await recordInventoryTx({
                    ingredient_id: parentIng.id,
                    batch_id: batch.id,
                    type: batchDiff > 0 ? 'IN' : 'OUT',
                    quantity: Math.abs(batchDiff),
                    unit: parentIng.unit,
                    note: `Cập nhật lô ${batch.batchCode}`,
                    transaction: t
                });
            }
        }

        await syncProductMetricsFromRecipes(t);
        await t.commit();
        res.json({ message: `Đã cập nhật lô ${batch.batchCode} & tự động đồng bộ tổng tồn kho (${sumRemaining})!`, data: batch });
    } catch (err) {
        await t.rollback();
        res.status(400).json({ message: err.message });
    }
};

exports.deleteBatch = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const batch = await InventoryBatch.findByPk(req.params.id, { transaction: t });
        if (!batch) {
            await t.rollback();
            return res.status(404).json({ message: 'Không tìm thấy lô hàng cần xóa!' });
        }
        const ingId = batch.ingredient_id;
        const code = batch.batchCode;
        await batch.destroy({ transaction: t });

        const allBatches = await InventoryBatch.findAll({ where: { ingredient_id: ingId }, transaction: t });
        const sumRemaining = allBatches.reduce((s, b) => s + Number(b.quantityRemaining || 0), 0);
        const parentIng = await Ingredient.findByPk(ingId, { transaction: t });
        if (parentIng) {
            await parentIng.update({ totalQuantity: sumRemaining }, { transaction: t });
        }

        await syncProductMetricsFromRecipes(t);
        await t.commit();
        res.json({ message: `Đã xóa lô ${code} & cập nhật lại tổng tồn kho còn ${sumRemaining}!` });
    } catch (err) {
        await t.rollback();
        res.status(400).json({ message: err.message });
    }
};

exports.getInventoryTransactions = async (req, res) => {
    try {
        const list = await InventoryTransaction.findAll({
            include: [
                { model: Ingredient, as: 'ingredient', attributes: ['id', 'name', 'barcode', 'unit'] },
                { model: InventoryBatch, as: 'batch', attributes: ['id', 'batchCode', 'expDate'] }
            ],
            order: [['id', 'DESC']],
            limit: 100
        });
        res.json(list);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

exports.getPnLAndForecast = async (req, res) => {
    try {
        const [completedOrders, allRecipes, allIngredients, voidWasteOrders, wasteLogs] = await Promise.all([
            Order.findAll({
                where: { status: 'COMPLETED', paymentStatus: 'PAID' },
                include: [{ model: OrderItem, as: 'OrderItems', include: [{ model: Product, as: 'Product' }] }]
            }),
            Recipe.findAll().catch(() => []),
            Ingredient.findAll().catch(() => []),
            Order.findAll({
                where: { status: 'CANCELLED', isWaste: true },
                include: [{ model: OrderItem, as: 'OrderItems', include: [{ model: Product, as: 'Product' }] }]
            }).catch(() => []),
            VoidLog && typeof VoidLog.findAll === 'function'
                ? VoidLog.findAll({
                    where: { type: 'WASTE' },
                    include: [{ model: OrderItem, as: 'orderItem', include: [{ model: Product, as: 'Product' }] }]
                }).catch(() => [])
                : []
        ]);

        // Tính bản đồ Giá vốn thực tế từng món từ công thức định lượng (Recipe) x giá vốn nguyên liệu kho
        const ingCostMap = new Map(allIngredients.map(i => [Number(i.id), Number(i.costPerUnit || 0)]));
        const recipeCostByProduct = new Map();
        for (const r of allRecipes) {
            const pid = Number(r.product_id);
            const c = Number(r.amountRequired || 0) * (ingCostMap.get(Number(r.ingredient_id)) || 0);
            recipeCostByProduct.set(pid, (recipeCostByProduct.get(pid) || 0) + c);
        }

        const resolveDishUnitCost = (product, fallbackUnitPrice = 0) => {
            const pid = Number(product?.id || 0);
            const fromRecipe = recipeCostByProduct.get(pid) || 0;
            if (fromRecipe > 0) return fromRecipe;
            const fromProduct = Number(product?.costPrice || 0);
            if (fromProduct > 0) return fromProduct;
            return Math.round(Number(fallbackUnitPrice || product?.price || 0) * 0.38);
        };

        let totalRevenue = 0;
        let totalDiscount = 0;
        let totalCOGS = 0;
        const dishSales = {};

        for (const o of completedOrders) {
            totalRevenue += Number(o.finalPrice || 0);
            totalDiscount += Number(o.discountAmount || 0);
            for (const item of o.OrderItems || []) {
                if (String(item.status || '').toUpperCase() === 'CANCELLED') continue;
                const qty = Number(item.quantity || 0);
                const unitCost = resolveDishUnitCost(item.Product, item.unitPrice);
                totalCOGS += qty * unitCost;

                const pName = item.Product?.name || `Món #${item.product_id}`;
                if (!dishSales[pName]) dishSales[pName] = { name: pName, soldQty: 0, revenue: 0 };
                dishSales[pName].soldQty += qty;
                dishSales[pName].revenue += Number(item.totalPrice || 0);
            }
        }

        // Chi phí hao hụt (Waste): liên kết trực tiếp từ phiếu VoidLog (WASTE) + đơn hủy isWaste=true theo giá vốn thực tế
        let wasteCost = 0;
        const countedWasteOrderItemIds = new Set();
        for (const log of wasteLogs) {
            const oi = log.orderItem;
            if (oi) countedWasteOrderItemIds.add(Number(oi.id));
            const qty = Number(log.quantity || oi?.quantity || 1);
            const unitCost = resolveDishUnitCost(oi?.Product, oi?.unitPrice || 0);
            wasteCost += qty * unitCost;
        }
        for (const wo of voidWasteOrders) {
            const items = wo.OrderItems || [];
            if (items.length > 0) {
                for (const item of items) {
                    if (countedWasteOrderItemIds.has(Number(item.id))) continue;
                    wasteCost += Number(item.quantity || 1) * resolveDishUnitCost(item.Product, item.unitPrice);
                }
            } else {
                wasteCost += Number(wo.totalPrice || 0) * 0.38;
            }
        }

        const grossProfit = totalRevenue - totalCOGS - wasteCost;
        const profitMargin = totalRevenue > 0 ? ((grossProfit / totalRevenue) * 100).toFixed(1) : 0;

        const topDishesForecast = Object.values(dishSales)
            .sort((a, b) => b.soldQty - a.soldQty)
            .slice(0, 5)
            .map(d => ({
                ...d,
                forecastTomorrowQty: Math.ceil(d.soldQty * 1.15),
                prepRecommendation: `Chuẩn bị nguyên liệu tối thiểu ${Math.ceil(d.soldQty * 1.15)} suất`
            }));

        res.json({
            totalRevenue: Math.round(totalRevenue),
            totalDiscount: Math.round(totalDiscount),
            totalCOGS: Math.round(totalCOGS),
            wasteCost: Math.round(wasteCost),
            grossProfit: Math.round(grossProfit),
            profitMargin: Number(profitMargin),
            topDishesForecast
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};
