const { Reservation, RestaurantTable, User, Notification, sequelize } = require('../models');
const { Op } = require('sequelize');

async function getOverlappingTableIds(startTime, durationHours = 2, excludeReservationId = null, transaction = undefined) {
    const endTime = new Date(startTime.getTime() + durationHours * 60 * 60 * 1000);
    const whereClause = {
        status: { [Op.in]: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] },
        table_id: { [Op.ne]: null },
        [Op.and]: [
            { reservationTime: { [Op.lt]: endTime } },
            sequelize.where(
                sequelize.fn('DATE_ADD', sequelize.col('reservationTime'), sequelize.literal(`INTERVAL ${durationHours} HOUR`)),
                { [Op.gt]: startTime }
            )
        ]
    };
    if (excludeReservationId) {
        whereClause.id = { [Op.ne]: excludeReservationId };
    }
    const overlapping = await Reservation.findAll({
        where: whereClause,
        attributes: ['table_id'],
        transaction
    });
    return [...new Set(overlapping.map(r => Number(r.table_id)).filter(Boolean))];
}

// API gợi ý danh sách bàn trống theo khung giờ & số khách (dùng cho trang booking.html)
exports.getAvailableTablesForSlot = async (req, res, next) => {
    try {
        const { time, guests } = req.query;
        const guestsNum = Math.max(1, Number(guests || 1));
        const startTime = time ? new Date(time) : new Date(Date.now() + 60 * 60 * 1000);
        if (Number.isNaN(startTime.getTime())) {
            return res.status(400).json({ message: "Thời gian kiểm tra bàn không hợp lệ!" });
        }

        const occupiedIds = await getOverlappingTableIds(startTime, 2);
        const allTables = await RestaurantTable.findAll({
            order: [['tableNumber', 'ASC'], ['id', 'ASC']]
        });

        const nowDiffMins = (startTime.getTime() - Date.now()) / 60000;
        const isNearNow = nowDiffMins <= 90;

        const mapped = allTables.map(t => {
            const plain = t.toJSON();
            const isSlotTaken = occupiedIds.includes(Number(plain.id));
            const isBusyNow = isNearNow && ['OCCUPIED', 'CLEANING'].includes(String(plain.status).toUpperCase());
            const enoughCapacity = Number(plain.capacity || 4) >= guestsNum;
            const availableForSlot = !isSlotTaken && !isBusyNow;
            return {
                id: plain.id,
                tableNumber: plain.tableNumber,
                capacity: plain.capacity,
                status: plain.status,
                enoughCapacity,
                availableForSlot,
                recommended: availableForSlot && enoughCapacity,
                conflictReason: isSlotTaken
                    ? 'Đã có khách đặt trong khung giờ này'
                    : (isBusyNow ? 'Bàn đang có khách / đang dọn' : (!enoughCapacity ? `Sức chứa ${plain.capacity} khách (< ${guestsNum})` : ''))
            };
        });

        res.json({
            time: startTime.toISOString(),
            guests: guestsNum,
            tables: mapped,
            suggestedTables: mapped.filter(t => t.recommended)
        });
    } catch (error) {
        next(error);
    }
};

exports.createReservation = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { guestName, guestPhone, reservationTime, numberOfGuests, note, user_id, table_id } = req.body;

        // 1. Validate dữ liệu đầu vào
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

        if (startTime.getTime() < Date.now() - 5 * 60 * 1000) {
            await t.rollback();
            return res.status(400).json({ message: "Thời gian đặt bàn phải ở trong tương lai! Không thể đặt lịch cho thời điểm đã qua." });
        }

        // Rào chặt giờ làm việc & nhận đặt bàn: 08:00 sáng – 21:00 tối (8:00 AM – 9:00 PM)
        const totalMinutes = startTime.getHours() * 60 + startTime.getMinutes();
        if (totalMinutes < 8 * 60 || totalMinutes > 21 * 60) {
            await t.rollback();
            return res.status(400).json({
                message: "Nhà hàng chỉ làm việc và nhận đặt bàn trong khung giờ 08:00 – 21:00 hàng ngày! Vui lòng chọn lại giờ trong khung 08:00 – 21:00."
            });
        }

        // 2. Kiểm tra trùng bàn trong cùng khung giờ (±2h)
        const occupiedTableIds = await getOverlappingTableIds(startTime, 2, null, t);
        const nowDiffMins = (startTime.getTime() - Date.now()) / 60000;
        const isNearNow = nowDiffMins <= 90;

        const allTables = await RestaurantTable.findAll({
            order: [['capacity', 'ASC'], ['tableNumber', 'ASC']],
            transaction: t
        });

        const freeTables = allTables.filter(tbl => {
            const busyByRes = occupiedTableIds.includes(Number(tbl.id));
            const busyNow = isNearNow && ['OCCUPIED', 'CLEANING'].includes(String(tbl.status).toUpperCase());
            return !busyByRes && !busyNow;
        });

        const suggestedTables = freeTables
            .filter(tbl => Number(tbl.capacity || 4) >= guestsNum)
            .map(tbl => ({ id: tbl.id, tableNumber: tbl.tableNumber, capacity: tbl.capacity }));

        let chosenTable = null;
        if (table_id) {
            const requestedTable = allTables.find(tbl => Number(tbl.id) === Number(table_id));
            if (!requestedTable) {
                await t.rollback();
                return res.status(404).json({ message: "Bàn bạn chọn không tồn tại trong hệ thống." });
            }
            const isFree = freeTables.some(tbl => Number(tbl.id) === Number(requestedTable.id));
            if (!isFree) {
                await t.rollback();
                return res.status(409).json({
                    conflict: true,
                    message: suggestedTables.length > 0
                        ? `Bàn #${requestedTable.tableNumber} đã có người đặt trong khung giờ này. Vui lòng chọn một trong các bàn còn trống được gợi ý bên dưới!`
                        : `Bàn #${requestedTable.tableNumber} đã có người đặt và hiện không còn bàn trống phù hợp trong khung giờ này. Vui lòng chọn khung giờ khác!`,
                    suggestedTables
                });
            }
            chosenTable = requestedTable;
        } else {
            chosenTable = freeTables.find(tbl => Number(tbl.capacity || 4) >= guestsNum) || null;
            if (!chosenTable) {
                await t.rollback();
                return res.status(409).json({
                    conflict: true,
                    message: "Rất tiếc, hiện tại không còn bàn trống phù hợp với số lượng khách và khung giờ bạn yêu cầu. Vui lòng chọn khung giờ khác!",
                    suggestedTables: freeTables.map(tbl => ({ id: tbl.id, tableNumber: tbl.tableNumber, capacity: tbl.capacity }))
                });
            }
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
            table_id: chosenTable.id,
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
            message: `Đặt Bàn #${chosenTable.tableNumber} thành công! Vui lòng chờ Lễ tân duyệt lịch.`,
            data: {
                ...reservation.toJSON(),
                tableNumber: chosenTable.tableNumber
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
        const reservation = await Reservation.findByPk(id, { transaction: t });

        if (!reservation) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy thông tin đặt bàn" });
        }

        const status = String(reservation.status || '').toUpperCase();
        // Tách bạch rạch ròi: PHẢI qua bước Duyệt (CONFIRMED) mới được Nhận bàn (CHECKED_IN)
        if (status !== 'CONFIRMED') {
            await t.rollback();
            return res.status(400).json({
                message: status === 'PENDING'
                    ? "Đơn đặt bàn đang ở trạng thái 'Chờ duyệt'. Vui lòng bấm nút 'Duyệt' trước khi xác nhận Nhận bàn!"
                    : "Trạng thái đặt bàn không hợp lệ để nhận bàn."
            });
        }

        if (!reservation.table_id) {
            await t.rollback();
            return res.status(400).json({ message: "Lịch đặt bàn chưa được gán số bàn hợp lệ!" });
        }

        // Tuyệt đối KHÔNG tự ý đổi sang bàn khác không có sự đồng ý của khách
        const assignedTable = await RestaurantTable.findByPk(reservation.table_id, { transaction: t });
        if (!assignedTable) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy bàn đã đặt của khách!" });
        }
        if (String(assignedTable.status).toUpperCase() === 'OCCUPIED') {
            await t.rollback();
            return res.status(409).json({
                message: `Bàn #${assignedTable.tableNumber} hiện đang có khách ngồi. Vui lòng hoàn tất/dọn bàn trước khi nhận khách mới hoặc liên hệ khách xác nhận đổi bàn!`
            });
        }

        reservation.status = 'CHECKED_IN';
        await reservation.save({ transaction: t });

        await assignedTable.update({ status: 'OCCUPIED' }, { transaction: t });

        await t.commit();
        res.json({
            message: `Đã nhận bàn thành công cho khách tại Bàn #${assignedTable.tableNumber} (Đang ăn).`,
            tableNumber: assignedTable.tableNumber
        });
    } catch (error) {
        await t.rollback();
        next(error);
    }
};

exports.cancelReservation = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id } = req.params;
        const reason = String(req.body?.reason || '').trim();
        const reservation = await Reservation.findByPk(id, { transaction: t });

        if (!reservation) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy thông tin đặt bàn" });
        }

        const role = String(req.user?.role || '').toUpperCase();
        const isStaff = ['ADMIN', 'STAFF', 'HOST'].includes(role);
        if (!isStaff) {
            const isOwner = (reservation.user_id && Number(reservation.user_id) === Number(req.user?.id)) ||
                (req.user?.phone && String(reservation.guestPhone || '').trim() === String(req.user.phone).trim());
            if (!isOwner) {
                await t.rollback();
                return res.status(403).json({
                    message: "Bạn không có quyền hủy lịch đặt bàn này! Chỉ nhân viên nhà hàng hoặc chính chủ đặt bàn mới được thực hiện."
                });
            }

            // Nếu khách tự hủy sát giờ dùng bữa (< 30 phút) -> hướng dẫn gọi Hotline
            const minsUntil = (new Date(reservation.reservationTime).getTime() - Date.now()) / 60000;
            if (minsUntil >= 0 && minsUntil < 30) {
                await t.rollback();
                return res.status(400).json({
                    requireHotline: true,
                    hotline: '0909 999 999',
                    message: "Lịch đặt bàn còn dưới 30 phút nữa là đến giờ hẹn dùng bữa. Vui lòng gọi Hotline 0909 999 999 để Lễ tân hỗ trợ hủy trực tiếp!"
                });
            }
        }

        const status = String(reservation.status || '').toUpperCase();
        if (status !== 'PENDING' && status !== 'CONFIRMED') {
            await t.rollback();
            return res.status(400).json({
                message: "Chỉ có thể hủy lịch đặt bàn ở trạng thái 'Chờ duyệt' (PENDING) hoặc 'Đã duyệt' (CONFIRMED)!"
            });
        }

        const cancelTag = reason ? `[Lý do hủy: ${reason}]` : '[Khách/Nhân viên hủy lịch]';
        reservation.note = [reservation.note, cancelTag].filter(Boolean).join(' | ');
        reservation.status = 'CANCELLED';
        await reservation.save({ transaction: t });

        // Giải phóng bàn về AVAILABLE nếu bàn đang BOOKED và không có lịch CONFIRMED khác giữ bàn
        if (reservation.table_id) {
            const otherConfirmed = await Reservation.count({
                where: {
                    id: { [Op.ne]: reservation.id },
                    table_id: reservation.table_id,
                    status: 'CONFIRMED',
                    reservationTime: { [Op.gte]: new Date(Date.now() - 30 * 60000) }
                },
                transaction: t
            });
            if (otherConfirmed === 0) {
                await RestaurantTable.update(
                    { status: 'AVAILABLE' },
                    { where: { id: reservation.table_id, status: 'BOOKED' }, transaction: t }
                );
            }
        }

        await t.commit();
        res.json({ message: "Đã hủy đặt bàn thành công", reason: reason || null });
    } catch (error) {
        await t.rollback();
        next(error);
    }
};

exports.confirmReservation = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id } = req.params;
        const reservation = await Reservation.findByPk(id, { transaction: t });

        if (!reservation) {
            await t.rollback();
            return res.status(404).json({ message: "Không tìm thấy thông tin đặt bàn" });
        }

        const status = String(reservation.status || '').toUpperCase();
        if (status !== 'PENDING') {
            await t.rollback();
            return res.status(400).json({
                message: "Chỉ có thể duyệt lịch đặt bàn đang ở trạng thái 'Chờ duyệt' (PENDING)!"
            });
        }

        reservation.status = 'CONFIRMED';
        await reservation.save({ transaction: t });

        // Đồng bộ trạng thái bàn sang BOOKED (Đặt trước) ngay khi Lễ tân bấm Duyệt
        let tableNumber = null;
        if (reservation.table_id) {
            const tbl = await RestaurantTable.findByPk(reservation.table_id, { transaction: t });
            if (tbl) {
                tableNumber = tbl.tableNumber;
                if (String(tbl.status).toUpperCase() === 'AVAILABLE') {
                    await tbl.update({ status: 'BOOKED' }, { transaction: t });
                }
            }
        }

        await t.commit();
        res.json({
            message: tableNumber
                ? `Đã duyệt đặt bàn thành công! Bàn #${tableNumber} đã chuyển sang trạng thái 'Đặt trước'.`
                : "Đã duyệt đặt bàn thành công!",
            data: reservation
        });
    } catch (error) {
        await t.rollback();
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
