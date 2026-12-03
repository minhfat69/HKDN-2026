const { User, Order, sequelize } = require('../models');

// Quy tắc thăng hạng thành viên thống nhất toàn hệ thống
// MEMBER (< 10.000 điểm) -> SILVER (>= 10.000đ hoặc chi tiêu >= 1tr) -> GOLD (>= 40.000đ hoặc chi tiêu >= 4tr) -> VIP (>= 100.000đ hoặc chi tiêu >= 10tr)
function computeLoyaltyStatus(points, totalSpent = 0) {
    const pts = Math.max(0, Number(points || 0));
    const spent = Math.max(0, Number(totalSpent || 0));

    if (pts >= 100000 || spent >= 10000000) {
        return {
            tier: 'VIP',
            membershipTier: 'VIP',
            rank: 'VIP',
            nextRank: 'VIP (Tối đa)',
            nextRankPoints: 100000,
            progress: 100,
            discountPercent: 10,
            isMaxRank: true
        };
    }
    if (pts >= 40000 || spent >= 4000000) {
        const nextRankPoints = 100000;
        return {
            tier: 'GOLD',
            membershipTier: 'VANG',
            rank: 'GOLD',
            nextRank: 'VIP',
            nextRankPoints,
            progress: Math.min(100, Math.round((pts / nextRankPoints) * 100)),
            discountPercent: 5,
            isMaxRank: false
        };
    }
    if (pts >= 10000 || spent >= 1000000) {
        const nextRankPoints = 40000;
        return {
            tier: 'SILVER',
            membershipTier: 'BAC',
            rank: 'SILVER',
            nextRank: 'GOLD',
            nextRankPoints,
            progress: Math.min(100, Math.round((pts / nextRankPoints) * 100)),
            discountPercent: 3,
            isMaxRank: false
        };
    }

    const nextRankPoints = 10000;
    return {
        tier: 'MEMBER',
        membershipTier: 'BAC',
        rank: 'MEMBER',
        nextRank: 'SILVER',
        nextRankPoints,
        progress: Math.min(100, Math.round((pts / nextRankPoints) * 100)),
        discountPercent: 0,
        isMaxRank: false
    };
}

exports.computeLoyaltyStatus = computeLoyaltyStatus;

exports.addPointsFromOrder = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { phone, orderId } = req.body;

        if (!phone || !orderId) {
            await t.rollback();
            return res.status(400).json({ message: "Vui lòng nhập đầy đủ Số điện thoại và Mã hóa đơn" });
        }

        const user = await User.findOne({ where: { phone }, transaction: t });
        if (!user) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy khách hàng với số điện thoại này" });
        }

        const order = await Order.findByPk(orderId, { transaction: t });
        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy mã hóa đơn này trong hệ thống" });
        }

        if (order.paymentStatus !== 'PAID' || order.status !== 'COMPLETED') {
            await t.rollback();
            return res.status(400).json({ message: "Đơn hàng này chưa hoàn thành hoặc chưa thanh toán" });
        }

        if (order.isPointsAdded) {
            await t.rollback();
            return res.status(400).json({ message: "Đơn hàng này đã được tích điểm trước đó" });
        }

        const pointRate = 0.01;
        const paidAmount = parseFloat(order.finalPrice || order.totalPrice || 0);
        const earnedPoints = paidAmount > 0 ? Math.max(10, Math.round(paidAmount * pointRate)) : 0;

        const nextPoints = Number(user.points || 0) + earnedPoints;
        const nextSpent = Number(user.totalSpent || 0) + paidAmount;
        const loyalty = computeLoyaltyStatus(nextPoints, nextSpent);

        await user.update({
            points: nextPoints,
            totalSpent: nextSpent,
            tier: loyalty.tier,
            membershipTier: loyalty.membershipTier
        }, { transaction: t });

        await order.update({ isPointsAdded: true }, { transaction: t });

        await t.commit();

        res.json({
            message: `Tích điểm thành công cho khách hàng ${user.fullName}`,
            earnedPoints,
            totalPoints: nextPoints,
            tier: loyalty.tier
        });

    } catch (error) {
        await t.rollback();
        console.error("Add Points Error:", error);
        res.status(500).json({ message: "Lỗi hệ thống khi tích điểm", error: error.message });
    }
};

/* GET MY POINTS & AUTO-SYNC TIER */
exports.getMyPoints = async (req, res) => {
    try {
        const userId = req.user.id;

        const user = await User.findByPk(userId, {
            attributes: ['id', 'fullName', 'username', 'phone', 'points', 'totalSpent', 'tier', 'membershipTier']
        });

        if (!user) {
            return res.status(404).json({ message: "Không tìm thấy tài khoản." });
        }

        const points = Number(user.points || 0);
        const totalSpent = Number(user.totalSpent || 0);
        const loyalty = computeLoyaltyStatus(points, totalSpent);

        // Tự động thăng hạng & lưu vào DB nếu khách đã đủ điểm/chi tiêu nhưng DB còn lưu hạng cũ
        const tierOrder = { MEMBER: 0, SILVER: 1, GOLD: 2, VIP: 3 };
        const currentOrder = tierOrder[String(user.tier || 'MEMBER').toUpperCase()] ?? 0;
        const computedOrder = tierOrder[loyalty.tier] ?? 0;

        if (computedOrder > currentOrder) {
            await user.update({
                tier: loyalty.tier,
                membershipTier: loyalty.membershipTier
            });
        }

        const effectiveTier = computedOrder >= currentOrder ? loyalty.tier : String(user.tier || 'MEMBER').toUpperCase();

        return res.status(200).json({
            points,
            totalSpent,
            tier: effectiveTier,
            rank: effectiveTier,
            membershipTier: loyalty.membershipTier,
            nextRank: loyalty.nextRank,
            nextRankPoints: loyalty.nextRankPoints,
            progress: loyalty.progress,
            discountPercent: loyalty.discountPercent,
            isMaxRank: loyalty.isMaxRank
        });

    } catch (error) {
        console.error("Get My Points Error:", error);
        return res.status(500).json({
            message: "Lỗi khi lấy thông tin tích điểm.",
            error: error.message
        });
    }
};
