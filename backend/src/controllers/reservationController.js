const { Reservation, RestaurantTable, User, sequelize } = require('../models');
const { Op } = require('sequelize');

exports.createReservation = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { guestName, guestPhone, reservationTime, numberOfGuests, note, user_id } = req.body;

        // 1. Validate dữ liệu đầu vào (BUG-02: chặn số khách âm, giờ trong quá khứ, SĐT sai định dạng)
        const cleanName = String(guestName || '').trim();
        if (!cleanName || cleanName.length < 2) {
            await t.rollback();
            return res.status(400).json({ message: "Vui lòng nhập họ tên khách hàng hợp lệ (ít nhất 2 ký tự)!" });
        }

        const cleanPhone = String(guestPhone || '').trim().replace(/[\s.-]/g, '');
        if (!/^(0|\+84)[0-9]{8,10}$/.test(cleanPhone)) {
            await t.rollback();
            return res.status(400).json({ message: "Số điện thoại không hợp lệ! Vui lòng nhập đúng định dạng (VD: 0901234567)." });
        }

        const guestsNum = Number(numberOfGuests);
        if (!Number.isInteger(guestsNum) || guestsNum < 1 || guestsNum > 50) {
            await t.rollback();
            return res.status(400).json({ message: "Số lượng khách không hợp lệ! Vui lòng nhập số nguyên từ 1 đến 50 người." });
        }

        if (!reservationTime) {
            await t.rollback();
            return res.status(400).json({ message: "Vui lòng chọn thời gian đặt bàn!" });
        }

        const startTime = new Date(reservationTime);
        if (Number.isNaN(startTime.getTime())) {
            await t.rollback();
            return res.status(400).json({ message: "Định dạng thời gian đặt bàn không hợp lệ!" });
        }

        // Cho phép sai số 5 phút so với hiện tại, từ chối mọi thời điểm trong quá khứ
        if (startTime.getTime() < Date.now() - 5 * 60 * 1000) {
            await t.rollback();
            return res.status(400).json({ message: "Thời gian đặt bàn phải ở trong tương lai! Không thể đặt lịch cho thời điểm đã qua." });
        }

        const durationHours = 2;
        const endTime = new Date(startTime.getTime() + durationHours * 60 * 60 * 1000);

        // 2. Kiểm tra trùng bàn trong cùng khung giờ (BUG-01: tính cả trạng thái PENDING, CONFIRMED, CHECKED_IN)
        const overlappingReservations = await Reservation.findAll({
            where: {
                status: { [Op.in]: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] },
                table_id: { [Op.ne]: null },
                [Op.and]: [
                    {
                        reservationTime: {
                            [Op.lt]: endTime
                        }
                    },
                    sequelize.where(
                        sequelize.fn('DATE_ADD', sequelize.col('reservationTime'), sequelize.literal(`INTERVAL ${durationHours} HOUR`)),
                        { [Op.gt]: startTime }
                    )
                ]
            },
            attributes: ['table_id'],
            transaction: t
        });

        const occupiedTableIds = overlappingReservations.map(r => r.table_id).filter(Boolean);

        const availableTable = await RestaurantTable.findOne({
            where: {
                capacity: { [Op.gte]: guestsNum },
                id: { [Op.notIn]: occupiedTableIds.length > 0 ? occupiedTableIds : [-1] },
                status: { [Op.ne]: 'CLEANING' }
            },
            order: [['capacity', 'ASC'], ['tableNumber', 'ASC']],
            transaction: t
        });

        if (!availableTable) {
            await t.rollback();
            return res.status(400).json({
                message: "Rất tiếc, hiện tại không còn bàn trống phù hợp với số lượng khách và khung giờ bạn yêu cầu. Vui lòng chọn khung giờ khác!"
            });
        }

        let resolvedUserId = user_id || req.user?.id || null;
        if (!resolvedUserId && cleanPhone && typeof User?.findOne === 'function') {
            const matchedUser = await User.findOne({
                where: { phone: cleanPhone },
                transaction: t
            });
            if (matchedUser) {
                resolvedUserId = matchedUser.id;
            }
        }

        const reservation = await Reservation.create({
            table_id: availableTable.id,
            user_id: resolvedUserId,
            guestName: cleanName,
            guestPhone: cleanPhone,
            reservationTime: startTime,
            numberOfGuests: guestsNum,
            note: note ? String(note).trim() : null,
            status: 'PENDING'
        }, { transaction: t });

        await t.commit();
        res.status(201).json({
            message: "Đặt bàn thành công",
            data: {
                ...reservation.toJSON(),
                tableNumber: availableTable.tableNumber
            }
        });
    } catch (error) {
        await t.rollback();
        console.error("Create Reservation Error:", error);
        res.status(500).json({ message: "Lỗi hệ thống khi đặt bàn", error: error.message });
    }
};

exports.checkIn = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id } = req.params;
        const reservation = await Reservation.findByPk(id);

        if (!reservation) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy thông tin đặt bàn" });
        }

        const status = String(reservation.status || '').toUpperCase();
        if (status !== 'CONFIRMED' && status !== 'PENDING') {
            await t.rollback();
            return res.status(400).json({ message: "Trạng thái đặt bàn không hợp lệ để nhận bàn" });
        }

        // Logic check: Only allow check-in within 30 mins before or 30 mins after reservationTime (unless force/table_id is passed from Host/Staff UI)
        const forceCheckIn = Boolean(req.body && (req.body.force || req.body.table_id));
        if (!forceCheckIn) {
            const now = new Date();
            const resTime = new Date(reservation.reservationTime);
            const diffMins = (now - resTime) / 60000;

            if (diffMins < -30 || diffMins > 30) {
                await t.rollback();
                return res.status(400).json({
                    message: "Chỉ có thể nhấn nhận bàn trong khoảng 30 phút trước hoặc 30 phút sau giờ đặt bàn!"
                });
            }
        }

        const targetTableId = (req.body && req.body.table_id) ? Number(req.body.table_id) : reservation.table_id;
        if (req.body && req.body.table_id && Number(req.body.table_id) !== Number(reservation.table_id)) {
            if (reservation.table_id) {
                await RestaurantTable.update(
                    { status: 'AVAILABLE' },
                    { where: { id: reservation.table_id, status: 'BOOKED' }, transaction: t }
                );
            }
            reservation.table_id = targetTableId;
        }

        reservation.status = 'CHECKED_IN';
        await reservation.save({ transaction: t });

        if (targetTableId) {
            await RestaurantTable.update(
                { status: 'OCCUPIED' },
                { where: { id: targetTableId }, transaction: t }
            );
        }

        await t.commit();
        res.json({ message: "Xác nhận nhận bàn thành công" });
    } catch (error) {
        await t.rollback();
        next(error);
    }
};

exports.cancelReservation = async (req, res, next) => {
    try {
        const { id } = req.params;
        const reservation = await Reservation.findByPk(id);

        if (!reservation) {
            return res.status(404).json({ message: "Không tìm thấy thông tin đặt bàn" });
        }

        // Kiểm tra quyền: chỉ Host/Staff/Admin hoặc chính chủ đơn đặt bàn mới được hủy
        const role = String(req.user?.role || '').toUpperCase();
        const isStaff = ['ADMIN', 'STAFF', 'HOST'].includes(role);
        if (!isStaff) {
            const isOwner = reservation.user_id && Number(reservation.user_id) === Number(req.user?.id);
            if (!isOwner) {
                return res.status(403).json({
                    message: "Bạn không có quyền hủy lịch đặt bàn này! Chỉ nhân viên nhà hàng hoặc chính chủ đặt bàn mới được thực hiện."
                });
            }
        }

        const status = String(reservation.status || '').toUpperCase();
        if (status !== 'PENDING' && status !== 'CONFIRMED') {
            return res.status(400).json({
                message: "Chỉ có thể hủy lịch đặt bàn ở trạng thái 'Chờ duyệt' (PENDING) hoặc 'Đã xác nhận' (CONFIRMED)!"
            });
        }

        reservation.status = 'CANCELLED';
        await reservation.save();

        res.json({ message: "Đã hủy đặt bàn thành công" });
    } catch (error) {
        next(error);
    }
};

exports.confirmReservation = async (req, res, next) => {
    try {
        const { id } = req.params;
        const reservation = await Reservation.findByPk(id);

        if (!reservation) {
            return res.status(404).json({ message: "Không tìm thấy thông tin đặt bàn" });
        }

        const status = String(reservation.status || '').toUpperCase();
        if (status !== 'PENDING') {
            return res.status(400).json({
                message: "Chỉ có thể xác nhận lịch đặt bàn ở trạng thái 'Chờ duyệt' (PENDING)!"
            });
        }

        reservation.status = 'CONFIRMED';
        await reservation.save();

        res.json({ message: "Xác nhận đặt bàn thành công", data: reservation });
    } catch (error) {
        next(error);
    }
};

exports.updateReservationStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        const allowedStatuses = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED'];
        const nextStatus = String(status || '').toUpperCase();

        if (!allowedStatuses.includes(nextStatus)) {
            return res.status(400).json({
                message: `Trạng thái không hợp lệ! Chỉ chấp nhận: ${allowedStatuses.join(', ')}`
            });
        }

        const reservation = await Reservation.findByPk(id);

        if (!reservation) {
            return res.status(404).json({ message: "Không tìm thấy thông tin đặt bàn" });
        }

        reservation.status = nextStatus;
        await reservation.save();

        res.json({ message: "Cập nhật trạng thái đặt bàn thành công", data: reservation });
    } catch (error) {
        next(error);
    }
};

exports.getMyReservations = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const reservations = await Reservation.findAll({
            where: { user_id: userId },
            include: [{ model: RestaurantTable, as: 'table' }],
            order: [['reservationTime', 'DESC']]
        });
        res.json(reservations);
    } catch (error) {
        next(error);
    }
};

exports.getAllReservations = async (req, res, next) => {
    try {
        const reservations = await Reservation.findAll({
            include: [{ model: RestaurantTable, as: 'table' }, { model: User, as: 'User' }],
            order: [['reservationTime', 'ASC']]
        });

        // Đồng bộ tự động khách đặt bàn với tài khoản Thành viên qua Số điện thoại (nếu user_id chưa gán)
        if (typeof User?.findAll === 'function' && Array.isArray(reservations) && reservations.length > 0) {
            const allUsers = await User.findAll({
                attributes: ['id', 'fullName', 'phone', 'email', 'username', 'points', 'totalSpent', 'tier', 'membershipTier', 'role']
            });
            const phoneMap = new Map();
            for (const u of allUsers) {
                if (u.phone) phoneMap.set(String(u.phone).trim(), u);
            }

            const enriched = reservations.map(r => {
                const plain = typeof r.toJSON === 'function' ? r.toJSON() : { ...r };
                const cleanPhone = String(plain.guestPhone || '').trim();
                const matchedUser = plain.User || (cleanPhone ? phoneMap.get(cleanPhone) : null);
                if (matchedUser) {
                    const userJson = typeof matchedUser.toJSON === 'function' ? matchedUser.toJSON() : matchedUser;
                    plain.User = userJson;
                    plain.user_id = plain.user_id || userJson.id;
                    plain.isMember = true;
                    plain.customerType = 'MEMBER';
                    plain.memberTier = userJson.tier || userJson.membershipTier || 'MEMBER';
                    plain.memberPoints = userJson.points ?? 0;
                } else {
                    plain.isMember = false;
                    plain.customerType = 'GUEST';
                    plain.memberTier = null;
                    plain.memberPoints = 0;
                }
                return plain;
            });
            return res.json(enriched);
        }

        res.json(reservations);
    } catch (error) {
        next(error);
    }
};
