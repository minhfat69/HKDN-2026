jest.mock('../src/models', () => ({
  Order: { create: jest.fn(), findByPk: jest.fn(), findOne: jest.fn(), findAll: jest.fn(), update: jest.fn(), destroy: jest.fn() },
  OrderItem: { bulkCreate: jest.fn(), create: jest.fn(), update: jest.fn(), findByPk: jest.fn() },
  Product: { findByPk: jest.fn() },
  RestaurantTable: { findByPk: jest.fn(), update: jest.fn() },
  User: { findByPk: jest.fn(), findOne: jest.fn() },
  Reservation: { update: jest.fn() },
  Payment: { findOrCreate: jest.fn() },
  Voucher: { findOne: jest.fn() },
  Notification: { create: jest.fn() },
  VoidLog: { create: jest.fn() },
  Shift: { findOne: jest.fn() },
  sequelize: { transaction: jest.fn() }
}));

jest.mock('../src/controllers/operationsController', () => {
  const actual = jest.requireActual('../src/controllers/operationsController');
  return {
    ...actual,
    deductIngredientsByOrder: jest.fn().mockResolvedValue()
  };
});

const models = require('../src/models');
const controller = require('../src/controllers/orderController');

const makeResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

const makeTransaction = () => ({
  commit: jest.fn().mockResolvedValue(),
  rollback: jest.fn().mockResolvedValue()
});

beforeEach(() => {
  jest.clearAllMocks();
  models.sequelize.transaction.mockResolvedValue(makeTransaction());
  models.Order.findOne.mockResolvedValue(null);
  models.OrderItem.bulkCreate.mockResolvedValue([]);
  models.OrderItem.update.mockResolvedValue([1]);
  models.RestaurantTable.update.mockResolvedValue([1]);
  models.RestaurantTable.findByPk.mockResolvedValue({ id: 5, tableNumber: '05' });
  models.Reservation.update.mockResolvedValue([1]);
  models.Payment.findOrCreate.mockResolvedValue([{ update: jest.fn().mockResolvedValue() }, true]);
  models.Notification.create.mockResolvedValue({ id: 1 });
  models.VoidLog.create.mockResolvedValue({ id: 1 });
  models.Shift.findOne.mockResolvedValue(null);
});

// ==========================================
// 1. STANDARD BVA TESTS (quantity, price, VAT 8% & tier discount)
// Policy: Loyalty points accumulate ONLY (never deducted on order); 8% VAT applied on (totalPrice - discountAmount).
// ==========================================
describe('1. STANDARD BVA TEST CASES (Quantity, Price, Tier Discount & VAT 8%)', () => {
  test('BVA-BASE: Nominal MEMBER (quantity=5, price=100 -> total=500, vat=40, final=540)', async () => {
    const product = { id: 1, name: 'Dish', price: 100 };
    const user = { id: 1, points: 100, tier: 'MEMBER', update: jest.fn() };
    models.Product.findByPk.mockResolvedValue(product);
    models.User.findByPk.mockResolvedValue(user);
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ user: { id: 1, role: 'CUSTOMER' }, body: { items: [{ product_id: 1, quantity: 5 }] } }, res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(user.update).not.toHaveBeenCalled();
    expect(models.Order.create).toHaveBeenCalledWith(
      expect.objectContaining({ totalPrice: 500, discountAmount: 0, vatRate: 8, vatAmount: 40, finalPrice: 540 }),
      expect.any(Object)
    );
  });

  test('BVA-Q-01: quantity = Min (1), price = 100 -> total=100, vat=8, final=108', async () => {
    models.Product.findByPk.mockResolvedValue({ id: 1, name: 'Dish', price: 100 });
    models.User.findByPk.mockResolvedValue({ id: 1, tier: 'MEMBER' });
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ user: { id: 1, role: 'CUSTOMER' }, body: { items: [{ product_id: 1, quantity: 1 }] } }, res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(models.Order.create).toHaveBeenCalledWith(
      expect.objectContaining({ totalPrice: 100, vatAmount: 8, finalPrice: 108 }),
      expect.any(Object)
    );
  });

  test('BVA-Q-02: quantity = Min+ (2), price = 100 -> total=200, vat=16, final=216', async () => {
    models.Product.findByPk.mockResolvedValue({ id: 1, name: 'Dish', price: 100 });
    models.User.findByPk.mockResolvedValue({ id: 1, tier: 'MEMBER' });
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ user: { id: 1, role: 'CUSTOMER' }, body: { items: [{ product_id: 1, quantity: 2 }] } }, res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(models.Order.create).toHaveBeenCalledWith(
      expect.objectContaining({ totalPrice: 200, vatAmount: 16, finalPrice: 216 }),
      expect.any(Object)
    );
  });

  test('BVA-Q-03: quantity = Max- (9), price = 100 -> total=900, vat=72, final=972', async () => {
    models.Product.findByPk.mockResolvedValue({ id: 1, name: 'Dish', price: 100 });
    models.User.findByPk.mockResolvedValue({ id: 1, tier: 'MEMBER' });
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ user: { id: 1, role: 'CUSTOMER' }, body: { items: [{ product_id: 1, quantity: 9 }] } }, res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(models.Order.create).toHaveBeenCalledWith(
      expect.objectContaining({ totalPrice: 900, vatAmount: 72, finalPrice: 972 }),
      expect.any(Object)
    );
  });

  test('BVA-Q-04: quantity = Max (10), price = 100 -> total=1000, vat=80, final=1080', async () => {
    models.Product.findByPk.mockResolvedValue({ id: 1, name: 'Dish', price: 100 });
    models.User.findByPk.mockResolvedValue({ id: 1, tier: 'MEMBER' });
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ user: { id: 1, role: 'CUSTOMER' }, body: { items: [{ product_id: 1, quantity: 10 }] } }, res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(models.Order.create).toHaveBeenCalledWith(
      expect.objectContaining({ totalPrice: 1000, vatAmount: 80, finalPrice: 1080 }),
      expect.any(Object)
    );
  });

  test('BVA-TIER-01: SILVER tier gets 3% automatic discount + 8% VAT on taxable', async () => {
    models.Product.findByPk.mockResolvedValue({ id: 1, price: 100000 });
    models.User.findByPk.mockResolvedValue({ id: 1, tier: 'SILVER' });
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ user: { id: 1, role: 'CUSTOMER' }, body: { items: [{ product_id: 1, quantity: 2 }] } }, res);

    // total=200000, discount=6000 (3%), taxable=194000, vat=15520, final=209520
    expect(res.status).toHaveBeenCalledWith(201);
    expect(models.Order.create).toHaveBeenCalledWith(
      expect.objectContaining({ totalPrice: 200000, discountAmount: 6000, vatAmount: 15520, finalPrice: 209520 }),
      expect.any(Object)
    );
  });

  test('BVA-TIER-02: GOLD tier gets 5% automatic discount + 8% VAT', async () => {
    models.Product.findByPk.mockResolvedValue({ id: 1, price: 100000 });
    models.User.findByPk.mockResolvedValue({ id: 1, tier: 'GOLD' });
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ user: { id: 1, role: 'CUSTOMER' }, body: { items: [{ product_id: 1, quantity: 2 }] } }, res);

    // total=200000, discount=10000 (5%), taxable=190000, vat=15200, final=205200
    expect(res.status).toHaveBeenCalledWith(201);
    expect(models.Order.create).toHaveBeenCalledWith(
      expect.objectContaining({ totalPrice: 200000, discountAmount: 10000, vatAmount: 15200, finalPrice: 205200 }),
      expect.any(Object)
    );
  });

  test('BVA-TIER-03: VIP tier gets 10% automatic discount + 8% VAT', async () => {
    models.Product.findByPk.mockResolvedValue({ id: 1, price: 100000 });
    models.User.findByPk.mockResolvedValue({ id: 1, tier: 'VIP' });
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ user: { id: 1, role: 'CUSTOMER' }, body: { items: [{ product_id: 1, quantity: 2 }] } }, res);

    // total=200000, discount=20000 (10%), taxable=180000, vat=14400, final=194400
    expect(res.status).toHaveBeenCalledWith(201);
    expect(models.Order.create).toHaveBeenCalledWith(
      expect.objectContaining({ totalPrice: 200000, discountAmount: 20000, vatAmount: 14400, finalPrice: 194400 }),
      expect.any(Object)
    );
  });
});

// ==========================================
// 2. WHITE-BOX TESTS FOR ORDER, KITCHEN CANCEL (L01) & PAYMENT
// ==========================================
describe('2. WHITE-BOX TEST CASES FOR ORDER, L01 VAT RECALC & PAYMENT', () => {
  test('WB-ORD-01: items missing or empty array', async () => {
    const res = makeResponse();
    await controller.createOrder({ body: { items: [] } }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Đơn hàng phải có ít nhất một món ăn' });
  });

  test('WB-ORD-02: items is null or undefined', async () => {
    const res = makeResponse();
    await controller.createOrder({ body: {} }, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  test('WB-ORD-03: Product not found by ID', async () => {
    models.Product.findByPk.mockResolvedValue(null);
    const res = makeResponse();
    await controller.createOrder({ body: { items: [{ product_id: 999, quantity: 1 }] } }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Sản phẩm với ID 999 không tồn tại' });
  });

  test('WB-ORD-04: item with custom note and item without note', async () => {
    models.Product.findByPk.mockImplementation((id) => Promise.resolve(id === 1 ? { id: 1, price: 50 } : { id: 2, price: 70 }));
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({
      body: {
        items: [
          { product_id: 1, quantity: 1, note: 'Không cay' },
          { product_id: 2, quantity: 2 }
        ]
      }
    }, res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(models.OrderItem.bulkCreate).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ product_id: 1, note: 'Không cay', totalPrice: 50 }),
        expect.objectContaining({ product_id: 2, note: '', totalPrice: 140 })
      ]),
      expect.any(Object)
    );
  });

  test('WB-ORD-07: missing user in DB skips tier discount and computes 8% VAT', async () => {
    models.Product.findByPk.mockResolvedValue({ id: 1, price: 100 });
    models.User.findByPk.mockResolvedValue(null);
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ body: { user_id: 999, items: [{ product_id: 1, quantity: 1 }] } }, res);

    expect(models.Order.create).toHaveBeenCalledWith(
      expect.objectContaining({ discountAmount: 0, vatAmount: 8, finalPrice: 108 }),
      expect.any(Object)
    );
  });

  test('WB-ORD-09: table_id provided updates table status to OCCUPIED', async () => {
    models.Product.findByPk.mockResolvedValue({ id: 1, price: 100 });
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ user: { id: 1, role: 'STAFF' }, body: { table_id: 5, items: [{ product_id: 1, quantity: 1 }] } }, res);

    expect(models.RestaurantTable.update).toHaveBeenCalledWith(
      { status: 'OCCUPIED' },
      { where: { id: 5 }, transaction: expect.any(Object) }
    );
  });

  test('WB-ORD-10: table_id omitted does not update table status', async () => {
    models.Product.findByPk.mockResolvedValue({ id: 1, price: 100 });
    models.Order.create.mockResolvedValue({ id: 10 });
    models.Order.findByPk.mockResolvedValue({ id: 10 });

    const res = makeResponse();
    await controller.createOrder({ body: { items: [{ product_id: 1, quantity: 1 }] } }, res);

    expect(models.RestaurantTable.update).not.toHaveBeenCalled();
  });

  test('WB-ORD-L01: cancelOrderItemFromKitchen recalculates vatAmount & finalPrice (600k - 450k = 150k -> VAT 12k, final 162k)', async () => {
    const itemA = { id: 101, product_id: 1, quantity: 1, unitPrice: 450000, totalPrice: 450000, status: 'WAITING', Product: { name: 'Set Sashimi Đặc Biệt' }, update: jest.fn().mockResolvedValue() };
    const itemB = { id: 102, product_id: 2, quantity: 1, unitPrice: 150000, totalPrice: 150000, status: 'WAITING', Product: { name: 'Sushi Cá Hồi' }, update: jest.fn().mockResolvedValue() };
    const order = {
      id: 50,
      status: 'CONFIRMED',
      totalPrice: 600000,
      discountAmount: 0,
      vatRate: 8,
      vatAmount: 48000,
      finalPrice: 648000,
      note: '',
      OrderItems: [itemA, itemB],
      update: jest.fn().mockResolvedValue()
    };
    models.Order.findByPk.mockResolvedValue(order);
    models.Product.findByPk.mockResolvedValue({ id: 1, stock: 5, update: jest.fn().mockResolvedValue() });

    const res = makeResponse();
    await controller.cancelOrderItemFromKitchen(
      { params: { id: 50, itemId: 101 }, body: { reason: 'Hết cá ngừ' }, user: { id: 4, role: 'KITCHEN' } },
      res
    );

    expect(order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        totalPrice: 150000,
        discountAmount: 0,
        vatRate: 8,
        vatAmount: 12000,
        finalPrice: 162000
      }),
      expect.any(Object)
    );
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      orderCancelled: false,
      data: expect.objectContaining({
        totalPrice: 150000,
        vatAmount: 12000,
        finalPrice: 162000
      })
    }));
  });

  test('WB-ORD-11: getAllOrders without query parameters', async () => {
    models.Order.findAll.mockResolvedValue([{ id: 1 }, { id: 2 }]);
    const res = makeResponse();
    await controller.getAllOrders({ query: {} }, res);

    expect(models.Order.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
    expect(res.json).toHaveBeenCalledWith([{ id: 1 }, { id: 2 }]);
  });

  test('WB-ORD-12: getAllOrders with status and paymentStatus query parameters', async () => {
    models.Order.findAll.mockResolvedValue([]);
    const res = makeResponse();
    await controller.getAllOrders({ query: { status: 'READY', paymentStatus: 'PAID' } }, res);

    expect(models.Order.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: 'READY', paymentStatus: 'PAID' }
    }));
  });

  test('WB-ORD-13: getAllOrders database exception forwards to next', async () => {
    const err = new Error('db error');
    models.Order.findAll.mockRejectedValue(err);
    const next = jest.fn();
    await controller.getAllOrders({ query: {} }, makeResponse(), next);
    expect(next).toHaveBeenCalledWith(err);
  });

  test('WB-ORD-14: getOrderById found order returns 200', async () => {
    const order = { id: 1, totalPrice: 100 };
    models.Order.findByPk.mockResolvedValue(order);
    const res = makeResponse();
    await controller.getOrderById({ params: { id: 1 } }, res);
    expect(res.json).toHaveBeenCalledWith(order);
  });

  test('WB-ORD-15: getOrderById not found returns 404', async () => {
    models.Order.findByPk.mockResolvedValue(null);
    const res = makeResponse();
    await controller.getOrderById({ params: { id: 999 } }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ message: 'Không tìm thấy đơn hàng' });
  });

  test('WB-ORD-16: getOrderById database exception forwards to next', async () => {
    const err = new Error('get error');
    models.Order.findByPk.mockRejectedValue(err);
    const next = jest.fn();
    await controller.getOrderById({ params: { id: 1 } }, makeResponse(), next);
    expect(next).toHaveBeenCalledWith(err);
  });

  test('WB-ORD-17: updateOrderStatus found order updates status inside transaction', async () => {
    const order = { id: 1, status: 'PENDING', OrderItems: [], update: jest.fn().mockResolvedValue() };
    models.Order.findByPk.mockResolvedValue(order);
    const res = makeResponse();
    await controller.updateOrderStatus({ params: { id: 1 }, body: { status: 'CONFIRMED' }, user: { role: 'STAFF' } }, res);

    expect(order.update).toHaveBeenCalledWith({ status: 'CONFIRMED' }, expect.any(Object));
    expect(res.json).toHaveBeenCalledWith({ message: 'Cập nhật trạng thái thành công', data: order });
  });

  test('WB-ORD-18: updateOrderStatus missing order returns 404', async () => {
    models.Order.findByPk.mockResolvedValue(null);
    const res = makeResponse();
    await controller.updateOrderStatus({ params: { id: 999 }, body: { status: 'CANCELLED' } }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ message: 'Không tìm thấy đơn hàng' });
  });

  test('WB-ORD-19: updateOrderStatus exception forwards to next', async () => {
    const err = new Error('update error');
    models.Order.findByPk.mockRejectedValue(err);
    const next = jest.fn();
    await controller.updateOrderStatus({ params: { id: 1 }, body: { status: 'CANCELLED' } }, makeResponse(), next);
    expect(next).toHaveBeenCalledWith(err);
  });

  test('WB-ORD-20: deleteOrder found order destroys successfully', async () => {
    const order = { id: 1, status: 'PENDING', OrderItems: [], destroy: jest.fn().mockResolvedValue() };
    models.Order.findByPk.mockResolvedValue(order);
    const res = makeResponse();
    await controller.deleteOrder({ params: { id: 1 } }, res);

    expect(order.destroy).toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ message: 'Xóa đơn hàng thành công' });
  });

  test('WB-ORD-21: deleteOrder missing order returns 404', async () => {
    models.Order.findByPk.mockResolvedValue(null);
    const res = makeResponse();
    await controller.deleteOrder({ params: { id: 999 } }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ message: 'Không tìm thấy đơn hàng' });
  });

  test('WB-ORD-22: deleteOrder exception forwards to next', async () => {
    const err = new Error('delete error');
    models.Order.findByPk.mockRejectedValue(err);
    const next = jest.fn();
    await controller.deleteOrder({ params: { id: 1 } }, makeResponse(), next);
    expect(next).toHaveBeenCalledWith(err);
  });

  test('WB-ORD-23: getCurrentOrderByTable returns orders array', async () => {
    models.Order.findAll.mockResolvedValue([{ id: 1 }, { id: 2 }]);
    const res = makeResponse();
    await controller.getCurrentOrderByTable({ params: { tableId: 1 } }, res);
    expect(res.json).toHaveBeenCalledWith([{ id: 1 }, { id: 2 }]);
  });

  test('WB-ORD-24: getCurrentOrderByTable returns empty array when no orders', async () => {
    models.Order.findAll.mockResolvedValue([]);
    const res = makeResponse();
    await controller.getCurrentOrderByTable({ params: { tableId: 1 } }, res);
    expect(res.json).toHaveBeenCalledWith([]);
  });

  test('WB-ORD-25: getCurrentOrderByTable exception forwards to next', async () => {
    const err = new Error('table error');
    models.Order.findAll.mockRejectedValue(err);
    const next = jest.fn();
    await controller.getCurrentOrderByTable({ params: { tableId: 1 } }, makeResponse(), next);
    expect(next).toHaveBeenCalledWith(err);
  });

  test('WB-ORD-26: payAllOrdersByTable returns 404 when no unpaid orders', async () => {
    models.Order.findAll.mockResolvedValue([]);
    const res = makeResponse();
    await controller.payAllOrdersByTable({ params: { tableId: 1 }, body: {} }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ message: 'Không tìm thấy đơn hàng cần thanh toán' });
  });

  test('WB-ORD-27: payAllOrdersByTable returns 400 when an order is not READY or COMPLETED', async () => {
    models.Order.findAll.mockResolvedValue([{ id: 1, status: 'READY' }, { id: 2, status: 'PENDING' }]);
    const res = makeResponse();
    await controller.payAllOrdersByTable({ params: { tableId: 1 }, body: {} }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Không thể thanh toán. Có đơn hàng chưa hoàn thành chế biến.',
      invalidOrderIds: [2]
    }));
  });

  test('WB-ORD-28: payAllOrdersByTable pays ready orders, recalculates VAT, sets table CLEANING', async () => {
    const o1 = { id: 1, status: 'READY', totalPrice: 100000, discountAmount: 0, note: '', update: jest.fn().mockResolvedValue() };
    const o2 = { id: 2, status: 'COMPLETED', totalPrice: 200000, discountAmount: 0, note: '', update: jest.fn().mockResolvedValue() };
    models.Order.findAll.mockResolvedValue([o1, o2]);

    const res = makeResponse();
    await controller.payAllOrdersByTable({ params: { tableId: 5 }, body: { paymentMethod: 'TRANSFER' } }, res);

    expect(o1.update).toHaveBeenCalledWith(
      expect.objectContaining({ paymentStatus: 'PAID', status: 'COMPLETED', paymentMethod: 'QR_TRANSFER', vatAmount: 8000, finalPrice: 108000 }),
      expect.any(Object)
    );
    expect(o2.update).toHaveBeenCalledWith(
      expect.objectContaining({ paymentStatus: 'PAID', status: 'COMPLETED', paymentMethod: 'QR_TRANSFER', vatAmount: 16000, finalPrice: 216000 }),
      expect.any(Object)
    );
    expect(models.RestaurantTable.update).toHaveBeenCalledWith(
      { status: 'CLEANING' },
      expect.objectContaining({ where: { id: 5 } })
    );
    expect(models.Reservation.update).toHaveBeenCalledWith(
      { status: 'COMPLETED' },
      expect.objectContaining({ where: { table_id: 5, status: 'CHECKED_IN' } })
    );
    expect(res.json).toHaveBeenCalledWith({ message: 'Đã thanh toán thành công 2 đơn hàng.' });
  });

  test('WB-ORD-29: payAllOrdersByTable exception rolls back and forwards to next', async () => {
    const err = new Error('pay all error');
    models.Order.findAll.mockRejectedValue(err);
    const next = jest.fn();
    await controller.payAllOrdersByTable({ params: { tableId: 1 }, body: {} }, makeResponse(), next);
    expect(next).toHaveBeenCalledWith(err);
  });

  test('WB-ORD-30: payOrder returns 404 when order is not found', async () => {
    models.Order.findByPk.mockResolvedValue(null);
    const res = makeResponse();
    await controller.payOrder({ params: { id: 999 }, body: {} }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ message: 'Không tìm thấy đơn hàng' });
  });

  test('WB-ORD-31: payOrder returns 400 when order is already PAID', async () => {
    models.Order.findByPk.mockResolvedValue({ id: 1, paymentStatus: 'PAID' });
    const res = makeResponse();
    await controller.payOrder({ params: { id: 1 }, body: {} }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Đơn hàng này đã được thanh toán trước đó' });
  });

  test('WB-ORD-32: payOrder returns 400 when order status is not READY or COMPLETED', async () => {
    models.Order.findByPk.mockResolvedValue({ id: 1, paymentStatus: 'UNPAID', status: 'PREPARING', OrderItems: [] });
    const res = makeResponse();
    await controller.payOrder({ params: { id: 1 }, body: {} }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Đơn hàng còn món chưa hoàn thành chế biến, chưa thể thanh toán!' });
  });

  test('WB-ORD-33: payOrder CASH requires cashGiven >= finalPrice (incl. 8% VAT)', async () => {
    const order = {
      id: 1, paymentStatus: 'UNPAID', status: 'READY', table_id: null,
      totalPrice: 100000, discountAmount: 0, finalPrice: 108000, OrderItems: [],
      update: jest.fn().mockResolvedValue()
    };
    models.Order.findByPk.mockResolvedValue(order);

    const resFail = makeResponse();
    await controller.payOrder({ params: { id: 1 }, body: { paymentMethod: 'CASH', cashGiven: 50000 } }, resFail);
    expect(resFail.status).toHaveBeenCalledWith(400);

    const resOk = makeResponse();
    await controller.payOrder({ params: { id: 1 }, body: { paymentMethod: 'CASH', cashGiven: 110000 } }, resOk);
    expect(order.update).toHaveBeenCalledWith(
      expect.objectContaining({ paymentStatus: 'PAID', status: 'COMPLETED', paymentMethod: 'CASH', vatAmount: 8000, finalPrice: 108000 }),
      expect.any(Object)
    );
    expect(models.RestaurantTable.update).not.toHaveBeenCalled();
    expect(resOk.json).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('Thanh toán thành công') }));
  });

  test('WB-ORD-34: payOrder TRANSFER with table sets CLEANING & completes reservation', async () => {
    const order = {
      id: 1, paymentStatus: 'UNPAID', status: 'READY', table_id: 3,
      totalPrice: 150000, discountAmount: 0, finalPrice: 162000, note: '', OrderItems: [],
      update: jest.fn().mockResolvedValue()
    };
    models.Order.findByPk.mockResolvedValue(order);
    const res = makeResponse();
    await controller.payOrder({ params: { id: 1 }, body: { paymentMethod: 'TRANSFER' } }, res);

    expect(order.update).toHaveBeenCalledWith(
      expect.objectContaining({ paymentStatus: 'PAID', status: 'COMPLETED', paymentMethod: 'QR_TRANSFER', vatAmount: 12000, finalPrice: 162000 }),
      expect.any(Object)
    );
    expect(models.RestaurantTable.update).toHaveBeenCalledWith(
      { status: 'CLEANING' },
      expect.objectContaining({ where: { id: 3 } })
    );
    expect(models.Reservation.update).toHaveBeenCalledWith(
      { status: 'COMPLETED' },
      expect.objectContaining({ where: { table_id: 3, status: 'CHECKED_IN' } })
    );
  });

  test('WB-ORD-35: payOrder database exception rolls back and forwards to next', async () => {
    const err = new Error('pay error');
    models.Order.findByPk.mockRejectedValue(err);
    const next = jest.fn();
    await controller.payOrder({ params: { id: 1 }, body: {} }, makeResponse(), next);
    expect(next).toHaveBeenCalledWith(err);
  });

  test('WB-ORD-36: getMyOrders successfully returns user orders', async () => {
    models.Order.findAll.mockResolvedValue([{ id: 1, user_id: 5 }]);
    const res = makeResponse();
    await controller.getMyOrders({ user: { id: 5 } }, res);

    expect(models.Order.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { user_id: 5 } }));
    expect(res.json).toHaveBeenCalledWith([{ id: 1, user_id: 5 }]);
  });

  test('WB-ORD-37: getMyOrders exception forwards to next', async () => {
    const err = new Error('my orders error');
    models.Order.findAll.mockRejectedValue(err);
    const next = jest.fn();
    await controller.getMyOrders({ user: { id: 5 } }, makeResponse(), next);
    expect(next).toHaveBeenCalledWith(err);
  });
});
