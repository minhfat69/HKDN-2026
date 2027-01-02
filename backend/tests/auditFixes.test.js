const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../src/models', () => {
  const tx = { commit: jest.fn().mockResolvedValue(), rollback: jest.fn().mockResolvedValue() };
  return {
    User: { findByPk: jest.fn(), findOne: jest.fn(), findAll: jest.fn(), create: jest.fn() },
    Product: { findByPk: jest.fn(), findAll: jest.fn(), create: jest.fn() },
    Category: { findByPk: jest.fn(), findOne: jest.fn(), findAll: jest.fn(), create: jest.fn() },
    Order: { findByPk: jest.fn(), findOne: jest.fn(), findAll: jest.fn(), create: jest.fn(), update: jest.fn() },
    OrderItem: { bulkCreate: jest.fn(), create: jest.fn(), update: jest.fn() },
    Payment: { findOrCreate: jest.fn(), create: jest.fn(), findAll: jest.fn() },
    Voucher: { findOne: jest.fn(), findAll: jest.fn(), create: jest.fn() },
    Cart: { findOrCreate: jest.fn(), findOne: jest.fn() },
    CartItem: { destroy: jest.fn(), bulkCreate: jest.fn() },
    Ingredient: { findByPk: jest.fn(), findOne: jest.fn(), findAll: jest.fn(), create: jest.fn() },
    InventoryBatch: { findByPk: jest.fn(), findAll: jest.fn(), create: jest.fn() },
    InventoryTransaction: { create: jest.fn(), findAll: jest.fn() },
    Recipe: { findAll: jest.fn() },
    Notification: { create: jest.fn() },
    RestaurantTable: { findByPk: jest.fn(), update: jest.fn() },
    Reservation: { update: jest.fn() },
    Shift: { findOne: jest.fn() },
    VoidLog: { create: jest.fn() },
    sequelize: { transaction: jest.fn().mockResolvedValue(tx) },
    connectDB: jest.fn()
  };
});

const models = require('../src/models');
const app = require('../src/app');

describe('Audit Regression Suite (L01, L02, L03, L04, L07)', () => {
  const secretKey = process.env.JWT_SECRET || 'secret_key';
  let adminToken;
  let customerToken;

  beforeAll(() => {
    adminToken = jwt.sign({ id: 1, role: 'ADMIN' }, secretKey, { expiresIn: '1h' });
    customerToken = jwt.sign({ id: 10, role: 'CUSTOMER', phone: '0912345678' }, secretKey, { expiresIn: '1h' });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    const tx = { commit: jest.fn().mockResolvedValue(), rollback: jest.fn().mockResolvedValue() };
    models.sequelize.transaction.mockResolvedValue(tx);
  });

  describe('L02 - Delivery Order Auth & Honest UNPAID State', () => {
    test('POST /api/ops/delivery/order rejects unauthenticated guest with 401', async () => {
      const res = await request(app)
        .post('/api/ops/delivery/order')
        .send({
          deliveryAddress: '123 Lê Lợi, Q1, TP.HCM',
          customerPhone: '0912345678',
          items: [{ product_id: 1, quantity: 2 }]
        });

      expect(res.statusCode).toBe(401);
      expect(models.Order.create).not.toHaveBeenCalled();
      expect(models.Payment.create).not.toHaveBeenCalled();
    });

    test('POST /api/ops/delivery/order creates PENDING/UNPAID order for logged-in customer (NO fake PAID Payment)', async () => {
      models.Product.findByPk.mockResolvedValue({
        id: 1, name: 'Sushi Cá Hồi', price: 150000, isAvailable: true, stock: 10,
        update: jest.fn().mockResolvedValue()
      });
      models.User.findByPk.mockResolvedValue({
        id: 10, fullName: 'Nguyễn Văn A', phone: '0912345678', tier: 'MEMBER'
      });
      models.Order.create.mockImplementation(async (payload) => ({ id: 77, ...payload }));
      models.OrderItem.bulkCreate.mockResolvedValue([]);
      models.Cart.findOne.mockResolvedValue(null);
      models.Notification.create.mockResolvedValue({ id: 1 });

      const res = await request(app)
        .post('/api/ops/delivery/order')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          deliveryAddress: '123 Lê Lợi, Quận 1, TP.HCM',
          recipientPhone: '0912345678',
          items: [{ product_id: 1, quantity: 2 }]
        });

      expect(res.statusCode).toBe(201);
      // 2 * 150k = 300k, VAT 8% = 24k, final = 324k
      expect(models.Order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          orderType: 'DELIVERY',
          status: 'PENDING',
          paymentStatus: 'UNPAID',
          totalPrice: 300000,
          vatAmount: 24000,
          finalPrice: 324000
        }),
        expect.any(Object)
      );
      expect(models.Payment.create).not.toHaveBeenCalled();
      expect(models.Payment.findOrCreate).not.toHaveBeenCalled();
      expect(res.body.paymentSummary.finalPrice).toBe(324000);
    });
  });

  describe('L04 - Input Validation Returns 400 Instead of 500', () => {
    test('POST /api/categories rejects blank name with 400', async () => {
      const res = await request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: '   ' });

      expect(res.statusCode).toBe(400);
    });

    test('POST /api/products rejects negative price with 400', async () => {
      const res = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Sushi Test', price: -50000, category_id: 1 });

      expect(res.statusCode).toBe(400);
    });

    test('POST /api/users rejects invalid role with 400', async () => {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ fullName: 'Bad Role', username: 'badrole', phone: '0912345678', password: 'Password123', role: 'SUPERHACKER' });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('L07 - Persistent Cart & InventoryTransaction Audit Log', () => {
    test('PUT /api/cart persists cart items to Cart & CartItem tables', async () => {
      models.Cart.findOrCreate.mockResolvedValue([{ id: 5, user_id: 10, update: jest.fn().mockResolvedValue() }, true]);
      models.Product.findByPk.mockResolvedValue({ id: 2, name: 'Ramen', price: 120000, isAvailable: true, stock: 8 });
      models.CartItem.destroy.mockResolvedValue(1);
      models.CartItem.bulkCreate.mockResolvedValue([]);

      const res = await request(app)
        .put('/api/cart')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ items: [{ product_id: 2, quantity: 2, note: 'Ít hành' }] });

      expect(res.statusCode).toBe(200);
      expect(models.CartItem.bulkCreate).toHaveBeenCalledWith(
        [expect.objectContaining({ cart_id: 5, product_id: 2, quantity: 2, note: 'Ít hành' })],
        expect.any(Object)
      );
      expect(res.body.totalPrice).toBe(240000);
    });

    test('POST /api/ops/inventory/import-barcode records InventoryTransaction IN log', async () => {
      const ing = { id: 3, name: 'Cá hồi Na Uy', unit: 'kg', totalQuantity: 5, costPerUnit: 300000, update: jest.fn().mockResolvedValue() };
      models.Ingredient.findOne.mockResolvedValue(ing);
      models.Ingredient.findAll.mockResolvedValue([ing]);
      models.InventoryBatch.create.mockResolvedValue({ id: 9, ingredient_id: 3, batchCode: 'LOT-ING-SALMON-1234', quantityImported: 4 });
      models.InventoryBatch.findAll.mockResolvedValue([]);
      models.InventoryTransaction.create.mockResolvedValue({ id: 1, type: 'IN', quantity: 4 });
      models.Recipe.findAll.mockResolvedValue([]);

      const res = await request(app)
        .post('/api/ops/inventory/import-barcode')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ barcode: 'ING-SALMON', quantity: 4, unitCost: 350000 });

      expect(res.statusCode).toBe(201);
      expect(models.InventoryTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ingredient_id: 3,
          batch_id: 9,
          type: 'IN',
          quantity: 4
        }),
        expect.any(Object)
      );
    });
  });
});
