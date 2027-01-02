const reservationController = require('../src/controllers/reservationController');
const { Reservation, RestaurantTable, sequelize } = require('../src/models');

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

function futureSlot(hour = 18, minute = 0) {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
}

describe('BVA Testing: Reservation Controller', () => {
    let req;
    let res;
    let next;
    let transaction;

    beforeEach(() => {
        jest.clearAllMocks();

        req = {
            body: {},
            params: {},
            query: {},
            user: { id: 1, role: 'HOST' }
        };

        res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis()
        };

        next = jest.fn();

        transaction = {
            commit: jest.fn().mockResolvedValue(),
            rollback: jest.fn().mockResolvedValue()
        };

        sequelize.transaction.mockResolvedValue(transaction);
        sequelize.where.mockReturnValue({});
        sequelize.fn.mockReturnValue({});
        sequelize.col.mockReturnValue({});
        sequelize.literal.mockReturnValue({});
        Reservation.count.mockResolvedValue(0);
        RestaurantTable.update.mockResolvedValue([1]);
    });

    describe('BVA - createReservation: numberOfGuests & working hours (08:00-21:00)', () => {
        test('[BVA-RES-01] Min boundary: numberOfGuests = 1', async () => {
            req.body = {
                guestName: 'Trí Nguyễn',
                guestPhone: '0900000001',
                reservationTime: futureSlot(18, 0),
                numberOfGuests: 1
            };

            Reservation.findAll.mockResolvedValue([]);
            RestaurantTable.findAll.mockResolvedValue([
                { id: 1, tableNumber: 1, capacity: 4, status: 'AVAILABLE' }
            ]);
            Reservation.create.mockResolvedValue({
                toJSON: () => ({ id: 1, ...req.body })
            });

            await reservationController.createReservation(req, res, next);

            expect(Reservation.create).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(201);
            expect(transaction.commit).toHaveBeenCalled();
        });

        test('[BVA-RES-02] Below minimum: numberOfGuests = 0', async () => {
            req.body = {
                guestName: 'Trí Nguyễn',
                guestPhone: '0900000001',
                reservationTime: futureSlot(18, 0),
                numberOfGuests: 0
            };

            await reservationController.createReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(transaction.rollback).toHaveBeenCalled();
        });

        test('[BVA-RES-03] Just above minimum: numberOfGuests = 2', async () => {
            req.body = {
                guestName: 'Trí Nguyễn',
                guestPhone: '0900000001',
                reservationTime: futureSlot(18, 0),
                numberOfGuests: 2
            };

            Reservation.findAll.mockResolvedValue([]);
            RestaurantTable.findAll.mockResolvedValue([
                { id: 2, tableNumber: 2, capacity: 4, status: 'AVAILABLE' }
            ]);
            Reservation.create.mockResolvedValue({
                toJSON: () => ({ id: 2, ...req.body })
            });

            await reservationController.createReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(201);
            expect(transaction.commit).toHaveBeenCalled();
        });

        test('[BVA-RES-03B] Outside working hours (22:00 > 21:00) -> 400', async () => {
            req.body = {
                guestName: 'Trí Nguyễn',
                guestPhone: '0900000001',
                reservationTime: futureSlot(22, 0),
                numberOfGuests: 2
            };

            await reservationController.createReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(transaction.rollback).toHaveBeenCalled();
        });
    });

    describe('BVA - Table Capacity', () => {
        test('[BVA-RES-04] Exact boundary: guests = table capacity = 4', async () => {
            req.body = {
                guestName: 'Trí Nguyễn',
                guestPhone: '0900000001',
                reservationTime: futureSlot(18, 0),
                numberOfGuests: 4
            };

            Reservation.findAll.mockResolvedValue([]);
            RestaurantTable.findAll.mockResolvedValue([
                { id: 1, tableNumber: 1, capacity: 4, status: 'AVAILABLE' }
            ]);
            Reservation.create.mockResolvedValue({
                toJSON: () => ({ id: 1, ...req.body })
            });

            await reservationController.createReservation(req, res, next);

            expect(RestaurantTable.findAll).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(201);
        });

        test('[BVA-RES-05] Above boundary: guests = 5 but only capacity = 4 -> 409 conflict', async () => {
            req.body = {
                guestName: 'Trí Nguyễn',
                guestPhone: '0900000001',
                reservationTime: futureSlot(18, 0),
                numberOfGuests: 5
            };

            Reservation.findAll.mockResolvedValue([]);
            RestaurantTable.findAll.mockResolvedValue([
                { id: 1, tableNumber: 1, capacity: 4, status: 'AVAILABLE' }
            ]);

            await reservationController.createReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(409);
            expect(transaction.rollback).toHaveBeenCalled();
        });
    });

    describe('BVA - checkIn workflow rules (CONFIRMED -> CHECKED_IN)', () => {
        test('[BVA-RES-06] Valid check-in from CONFIRMED with BOOKED table', async () => {
            req.params.id = 1;
            const reservation = {
                id: 1,
                table_id: 1,
                status: 'CONFIRMED',
                save: jest.fn().mockResolvedValue(true)
            };
            const table = {
                id: 1,
                tableNumber: 1,
                status: 'BOOKED',
                update: jest.fn().mockResolvedValue(true)
            };

            Reservation.findByPk.mockResolvedValue(reservation);
            RestaurantTable.findByPk.mockResolvedValue(table);

            await reservationController.checkIn(req, res, next);

            expect(reservation.status).toBe('CHECKED_IN');
            expect(reservation.save).toHaveBeenCalled();
            expect(table.update).toHaveBeenCalledWith({ status: 'OCCUPIED' }, expect.any(Object));
            expect(transaction.commit).toHaveBeenCalled();
        });

        test('[BVA-RES-07] Reject check-in when reservation is still PENDING -> 400', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({
                id: 1,
                table_id: 1,
                status: 'PENDING'
            });

            await reservationController.checkIn(req, res, next);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(transaction.rollback).toHaveBeenCalled();
        });

        test('[BVA-RES-08] Reject check-in when assigned table is already OCCUPIED -> 409', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({
                id: 1,
                table_id: 1,
                status: 'CONFIRMED',
                save: jest.fn()
            });
            RestaurantTable.findByPk.mockResolvedValue({
                id: 1,
                tableNumber: 1,
                status: 'OCCUPIED'
            });

            await reservationController.checkIn(req, res, next);

            expect(res.status).toHaveBeenCalledWith(409);
            expect(transaction.rollback).toHaveBeenCalled();
        });

        test('[BVA-RES-09] Reject check-in when reservation is CANCELLED -> 400', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({
                id: 1,
                table_id: 1,
                status: 'CANCELLED'
            });

            await reservationController.checkIn(req, res, next);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(transaction.rollback).toHaveBeenCalled();
        });
    });

    describe('BVA - Reservation Status', () => {
        test('[BVA-RES-10] Boundary valid: PENDING -> CONFIRMED updates table to BOOKED', async () => {
            req.params.id = 1;
            const reservation = {
                id: 1,
                table_id: 1,
                status: 'PENDING',
                save: jest.fn().mockResolvedValue(true)
            };
            const table = {
                id: 1,
                tableNumber: 1,
                status: 'AVAILABLE',
                update: jest.fn().mockResolvedValue(true)
            };

            Reservation.findByPk.mockResolvedValue(reservation);
            RestaurantTable.findByPk.mockResolvedValue(table);

            await reservationController.confirmReservation(req, res, next);

            expect(reservation.status).toBe('CONFIRMED');
            expect(reservation.save).toHaveBeenCalled();
            expect(table.update).toHaveBeenCalledWith({ status: 'BOOKED' }, expect.any(Object));
        });

        test('[BVA-RES-11] Invalid boundary: CONFIRMED cannot confirm again', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({
                id: 1,
                status: 'CONFIRMED',
                save: jest.fn()
            });

            await reservationController.confirmReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(400);
        });

        test('[BVA-RES-12] Valid cancel boundary: PENDING', async () => {
            req.params.id = 1;
            const reservation = {
                id: 1,
                table_id: 1,
                status: 'PENDING',
                note: null,
                save: jest.fn().mockResolvedValue(true)
            };

            Reservation.findByPk.mockResolvedValue(reservation);

            await reservationController.cancelReservation(req, res, next);

            expect(reservation.status).toBe('CANCELLED');
            expect(reservation.save).toHaveBeenCalled();
        });

        test('[BVA-RES-13] Valid cancel boundary: CONFIRMED', async () => {
            req.params.id = 1;
            const reservation = {
                id: 1,
                table_id: 1,
                status: 'CONFIRMED',
                note: null,
                save: jest.fn().mockResolvedValue(true)
            };

            Reservation.findByPk.mockResolvedValue(reservation);

            await reservationController.cancelReservation(req, res, next);

            expect(reservation.status).toBe('CANCELLED');
            expect(reservation.save).toHaveBeenCalled();
        });

        test('[BVA-RES-14] Invalid cancel boundary: CHECKED_IN', async () => {
            req.params.id = 1;
            Reservation.findByPk.mockResolvedValue({
                id: 1,
                status: 'CHECKED_IN',
                save: jest.fn()
            });

            await reservationController.cancelReservation(req, res, next);

            expect(res.status).toHaveBeenCalledWith(400);
        });
    });
});
