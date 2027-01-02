const mockTransaction = {
    commit: jest.fn(),
    rollback: jest.fn()
};

jest.mock('../src/models', () => ({
    Reservation: {
        findAll: jest.fn(),
        findByPk: jest.fn(),
        create: jest.fn(),
        count: jest.fn()
    },
    RestaurantTable: {
        findAll: jest.fn(),
        findByPk: jest.fn(),
        findOne: jest.fn(),
        update: jest.fn()
    },
    User: {
        findOne: jest.fn()
    },
    Notification: {
        create: jest.fn()
    },
    sequelize: {
        transaction: jest.fn(),
        where: jest.fn(),
        fn: jest.fn(),
        col: jest.fn(),
        literal: jest.fn()
    }
}));

const {
    Reservation,
    RestaurantTable,
    User,
    sequelize
} = require('../src/models');

const reservationController = require('../src/controllers/reservationController');

function futureSlot(hour = 12, minute = 0) {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
}

describe('White-Box Testing: Reservation Controller', () => {
    let req;
    let res;
    let next;

    beforeEach(() => {
        jest.clearAllMocks();

        mockTransaction.commit.mockResolvedValue();
        mockTransaction.rollback.mockResolvedValue();
        sequelize.transaction.mockResolvedValue(mockTransaction);
        sequelize.where.mockReturnValue({});
        sequelize.fn.mockReturnValue({});
        sequelize.col.mockReturnValue({});
        sequelize.literal.mockReturnValue({});
        Reservation.count.mockResolvedValue(0);
        RestaurantTable.update.mockResolvedValue([1]);
        User.findOne.mockResolvedValue(null);

        req = {
            body: {},
            params: {},
            query: {},
            user: { id: 1, role: 'HOST' }
        };

        res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis()
        };

        next = jest.fn();
    });

    describe('createReservation', () => {
        test('[WB-RES-01] Tạo đặt bàn thành công khi có bàn phù hợp', async () => {
            req.body = {
                guestName: 'Nguyen Van A',
                guestPhone: '0912345678',
                reservationTime: futureSlot(11, 0),
                numberOfGuests: 4,
                note: 'Gan cua so',
                user_id: 1
            };

            Reservation.findAll.mockResolvedValue([]);
            RestaurantTable.findAll.mockResolvedValue([
                { id: 1, tableNumber: 5, capacity: 4, status: 'AVAILABLE' }
            ]);
            Reservation.create.mockResolvedValue({
                toJSON: jest.fn().mockReturnValue({
                    id: 10,
                    table_id: 1,
                    user_id: 1,
                    guestName: 'Nguyen Van A',
                    guestPhone: '0912345678',
                    numberOfGuests: 4,
                    status: 'PENDING'
                })
            });

            await reservationController.createReservation(req, res, next);

            expect(sequelize.transaction).toHaveBeenCalled();
            expect(Reservation.findAll).toHaveBeenCalled();
            expect(RestaurantTable.findAll).toHaveBeenCalled();
            expect(Reservation.create).toHaveBeenCalled();
            expect(mockTransaction.commit).toHaveBeenCalled();
            expect(mockTransaction.rollback).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: expect.stringContaining('Đặt Bàn #5 thành công'),
                    data: expect.objectContaining({
                        id: 10,
                        tableNumber: 5
                    })
                })
            );
        });

        test('[WB-RES-02] Không có bàn phù hợp -> trả về 409 conflict', async () => {
            req.body = {
                guestName: 'Nguyen Van B',
                guestPhone: '0987654321',
                reservationTime: futureSlot(12, 0),
                numberOfGuests: 10
            };

            Reservation.findAll.mockResolvedValue([]);
            RestaurantTable.findAll.mockResolvedValue([
                { id: 1, tableNumber: 1, capacity: 4, status: 'AVAILABLE' }
            ]);

            await reservationController.createReservation(req, res, next);

            expect(Reservation.findAll).toHaveBeenCalled();
            expect(RestaurantTable.findAll).toHaveBeenCalled();
            expect(mockTransaction.rollback).toHaveBeenCalled();
            expect(mockTransaction.commit).not.toHaveBeenCalled();
            expect(Reservation.create).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(409);
            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    conflict: true,
                    message: expect.stringContaining('không còn bàn trống')
                })
            );
        });

        test('[WB-RES-03] Có bàn đã bị chiếm trong khung giờ đặt -> tự chọn bàn trống khác', async () => {
            req.body = {
                guestName: 'Nguyen Van C',
                guestPhone: '0912345678',
                reservationTime: futureSlot(13, 0),
                numberOfGuests: 2
            };

            Reservation.findAll.mockResolvedValue([{ table_id: 1 }, { table_id: 2 }]);
            RestaurantTable.findAll.mockResolvedValue([
                { id: 1, tableNumber: 1, capacity: 4, status: 'AVAILABLE' },
                { id: 2, tableNumber: 2, capacity: 4, status: 'AVAILABLE' },
                { id: 3, tableNumber: 10, capacity: 4, status: 'AVAILABLE' }
            ]);
            Reservation.create.mockResolvedValue({
                toJSON: jest.fn().mockReturnValue({
                    id: 11,
                    table_id: 3,
                    status: 'PENDING'
                })
            });

            await reservationController.createReservation(req, res, next);

            expect(Reservation.create).toHaveBeenCalledWith(
                expect.objectContaining({ table_id: 3 }),
                expect.objectContaining({ transaction: mockTransaction })
            );
            expect(mockTransaction.commit).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(201);
        });

        test('[WB-RES-04] Lỗi database khi tạo reservation -> rollback và trả 500', async () => {
            req.body = {
                guestName: 'Test User',
                guestPhone: '0912345678',
                reservationTime: futureSlot(14, 0),
                numberOfGuests: 2
            };

            Reservation.findAll.mockRejectedValue(new Error('Database error'));

            await reservationController.createReservation(req, res, next);

            expect(mockTransaction.rollback).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({
                message: 'Lỗi hệ thống khi đặt bàn',
                error: 'Database error'
            });
        });

        test('[WB-RES-05] Tạo reservation khách vãng lai không có user_id -> lưu user_id là null', async () => {
            req.user = null;
            req.body = {
                guestName: 'Guest User',
                guestPhone: '0999999999',
                reservationTime: futureSlot(15, 0),
                numberOfGuests: 2
            };

            Reservation.findAll.mockResolvedValue([]);
            RestaurantTable.findAll.mockResolvedValue([
                { id: 1, tableNumber: 1, capacity: 4, status: 'AVAILABLE' }
            ]);
            Reservation.create.mockResolvedValue({
                toJSON: jest.fn().mockReturnValue({
                    id: 20,
                    table_id: 1,
                    user_id: null
                })
            });

            await reservationController.createReservation(req, res, next);

            expect(Reservation.create).toHaveBeenCalledWith(
                expect.objectContaining({ user_id: null }),
                expect.objectContaining({ transaction: mockTransaction })
            );
            expect(mockTransaction.commit).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(201);
        });
    });

    describe('checkIn', () => {
        test('[WB-RES-06] Không tìm thấy reservation -> 404', async () => {
            req.params.id = 999;
            Reservation.findByPk.mockResolvedValue(null);

            await reservationController.checkIn(req, res, next);

            expect(mockTransaction.rollback).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({
                message: 'Không tìm thấy thông tin đặt bàn'
            });
        });

        test('[WB-RES-07] Trạng thái CANCELLED không hợp lệ để check-in -> 400', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({ id: 1, status: 'CANCELLED' });

            await reservationController.checkIn(req, res, next);

            expect(mockTransaction.rollback).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(400);
        });

        test('[WB-RES-08] Trạng thái PENDING chưa được duyệt -> yêu cầu Duyệt trước (400)', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({ id: 1, status: 'PENDING', table_id: 1 });

            await reservationController.checkIn(req, res, next);

            expect(mockTransaction.rollback).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(400);
        });

        test('[WB-RES-09] Bàn đã đặt đang có khách ngồi (OCCUPIED) -> 409', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({ id: 1, status: 'CONFIRMED', table_id: 2 });
            RestaurantTable.findByPk.mockResolvedValue({ id: 2, tableNumber: 2, status: 'OCCUPIED' });

            await reservationController.checkIn(req, res, next);

            expect(mockTransaction.rollback).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(409);
        });

        test('[WB-RES-10] Check-in từ CONFIRMED -> chuyển CHECKED_IN & bàn sang OCCUPIED', async () => {
            req.params.id = 1;
            const reservation = {
                id: 1,
                status: 'CONFIRMED',
                table_id: 2,
                save: jest.fn().mockResolvedValue()
            };
            const table = {
                id: 2,
                tableNumber: 2,
                status: 'BOOKED',
                update: jest.fn().mockResolvedValue()
            };

            Reservation.findByPk.mockResolvedValue(reservation);
            RestaurantTable.findByPk.mockResolvedValue(table);

            await reservationController.checkIn(req, res, next);

            expect(reservation.status).toBe('CHECKED_IN');
            expect(reservation.save).toHaveBeenCalledWith({ transaction: mockTransaction });
            expect(table.update).toHaveBeenCalledWith({ status: 'OCCUPIED' }, { transaction: mockTransaction });
            expect(mockTransaction.commit).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
                message: expect.stringContaining('Đã nhận bàn thành công'),
                tableNumber: 2
            }));
        });

        test('[WB-RES-11] Lỗi khi check-in -> rollback và gọi next(error)', async () => {
            req.params.id = 1;
            const error = new Error('Check-in database error');
            Reservation.findByPk.mockRejectedValue(error);

            await reservationController.checkIn(req, res, next);

            expect(mockTransaction.rollback).toHaveBeenCalled();
            expect(next).toHaveBeenCalledWith(error);
        });

        test('[WB-RES-12] Check-in khi reservation không có status -> 400', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({ id: 1, status: null });

            await reservationController.checkIn(req, res, next);

            expect(mockTransaction.rollback).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    describe('cancelReservation', () => {
        test('[WB-RES-13] Không tìm thấy reservation -> 404', async () => {
            req.params.id = 999;
            Reservation.findByPk.mockResolvedValue(null);

            await reservationController.cancelReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(404);
        });

        test('[WB-RES-14] Hủy reservation trạng thái PENDING thành công', async () => {
            req.params.id = 1;
            const reservation = {
                id: 1,
                table_id: 2,
                status: 'PENDING',
                note: null,
                save: jest.fn().mockResolvedValue()
            };
            Reservation.findByPk.mockResolvedValue(reservation);

            await reservationController.cancelReservation(req, res, next);

            expect(reservation.status).toBe('CANCELLED');
            expect(reservation.save).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
                message: 'Đã hủy đặt bàn thành công'
            }));
        });

        test('[WB-RES-15] Hủy reservation trạng thái CONFIRMED thành công', async () => {
            req.params.id = 1;
            const reservation = {
                id: 1,
                table_id: 2,
                status: 'CONFIRMED',
                note: null,
                save: jest.fn().mockResolvedValue()
            };
            Reservation.findByPk.mockResolvedValue(reservation);

            await reservationController.cancelReservation(req, res, next);

            expect(reservation.status).toBe('CANCELLED');
            expect(reservation.save).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalled();
        });

        test('[WB-RES-16] Không thể hủy reservation trạng thái COMPLETED -> 400', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({ id: 1, status: 'COMPLETED' });

            await reservationController.cancelReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(400);
        });

        test('[WB-RES-17] Lỗi khi hủy reservation -> gọi next(error)', async () => {
            req.params.id = 1;
            const error = new Error('Cancel error');
            Reservation.findByPk.mockRejectedValue(error);

            await reservationController.cancelReservation(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });

        test('[WB-RES-18] Hủy reservation không có status -> 400', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({ id: 1, status: null });

            await reservationController.cancelReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    describe('confirmReservation', () => {
        test('[WB-RES-19] Không tìm thấy reservation -> 404', async () => {
            req.params.id = 999;
            Reservation.findByPk.mockResolvedValue(null);

            await reservationController.confirmReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(404);
        });

        test('[WB-RES-20] Xác nhận reservation PENDING thành CONFIRMED', async () => {
            req.params.id = 1;
            const reservation = {
                id: 1,
                table_id: 2,
                status: 'PENDING',
                save: jest.fn().mockResolvedValue()
            };
            const table = {
                id: 2,
                tableNumber: 2,
                status: 'AVAILABLE',
                update: jest.fn().mockResolvedValue()
            };

            Reservation.findByPk.mockResolvedValue(reservation);
            RestaurantTable.findByPk.mockResolvedValue(table);

            await reservationController.confirmReservation(req, res, next);

            expect(reservation.status).toBe('CONFIRMED');
            expect(reservation.save).toHaveBeenCalled();
            expect(table.update).toHaveBeenCalledWith({ status: 'BOOKED' }, expect.any(Object));
            expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
                message: expect.stringContaining('Đã duyệt đặt bàn thành công'),
                data: reservation
            }));
        });

        test('[WB-RES-21] Reservation không phải PENDING -> 400', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({ id: 1, status: 'CONFIRMED' });

            await reservationController.confirmReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(400);
        });

        test('[WB-RES-22] Lỗi khi xác nhận reservation -> next(error)', async () => {
            req.params.id = 1;
            const error = new Error('Confirm error');
            Reservation.findByPk.mockRejectedValue(error);

            await reservationController.confirmReservation(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });

        test('[WB-RES-23] Xác nhận reservation không có status -> 400', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({ id: 1, status: null });

            await reservationController.confirmReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    describe('updateReservationStatus', () => {
        test('[WB-RES-24] Cập nhật trạng thái thành công', async () => {
            req.params.id = 1;
            req.body = { status: 'completed' };
            const reservation = {
                id: 1,
                status: 'PENDING',
                save: jest.fn().mockResolvedValue()
            };
            Reservation.findByPk.mockResolvedValue(reservation);

            await reservationController.updateReservationStatus(req, res, next);

            expect(reservation.status).toBe('COMPLETED');
            expect(reservation.save).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalled();
        });

        test('[WB-RES-25] Không tìm thấy reservation -> 404', async () => {
            req.params.id = 999;
            req.body = { status: 'COMPLETED' };
            Reservation.findByPk.mockResolvedValue(null);

            await reservationController.updateReservationStatus(req, res, next);

            expect(res.status).toHaveBeenCalledWith(404);
        });

        test('[WB-RES-26] Lỗi khi cập nhật -> next(error)', async () => {
            req.params.id = 1;
            req.body = { status: 'COMPLETED' };
            const error = new Error('Update error');
            Reservation.findByPk.mockRejectedValue(error);

            await reservationController.updateReservationStatus(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });
    });

    describe('getMyReservations', () => {
        test('[WB-RES-27] Lấy danh sách reservation của user thành công', async () => {
            req.user = { id: 1 };
            const reservations = [{ id: 1, guestName: 'Nguyen Van A' }];
            Reservation.findAll.mockResolvedValue(reservations);

            await reservationController.getMyReservations(req, res, next);

            expect(Reservation.findAll).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith(reservations);
        });

        test('[WB-RES-28] Lỗi database -> next(error)', async () => {
            req.user = { id: 1 };
            const error = new Error('Database error');
            Reservation.findAll.mockRejectedValue(error);

            await reservationController.getMyReservations(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });
    });

    describe('getAllReservations', () => {
        test('[WB-RES-29] Lấy toàn bộ reservation thành công', async () => {
            const reservations = [
                { id: 1, guestName: 'Nguyen Van A' },
                { id: 2, guestName: 'Nguyen Van B' }
            ];
            Reservation.findAll.mockResolvedValue(reservations);

            await reservationController.getAllReservations(req, res, next);

            expect(Reservation.findAll).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith(reservations);
        });

        test('[WB-RES-30] Lỗi database khi lấy toàn bộ reservation -> next(error)', async () => {
            const error = new Error('Database error');
            Reservation.findAll.mockRejectedValue(error);

            await reservationController.getAllReservations(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });
    });
});
