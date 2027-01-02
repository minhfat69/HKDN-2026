const mockCreateLink = jest.fn();
const mockGetLinkInfo = jest.fn();

jest.mock('@payos/node', () => {
  return {
    default: class PayOS {
      constructor() {
        this.paymentRequests = {
          create: mockCreateLink,
          getPaymentLinkInformation: mockGetLinkInfo
        };
        this.createPaymentLink = mockCreateLink;
        this.getPaymentLinkInformation = mockGetLinkInfo;
      }
    }
  };
});

jest.mock('../src/models', () => ({
  Order: { findAll: jest.fn(), findByPk: jest.fn(), findOne: jest.fn(), update: jest.fn() },
  OrderItem: { update: jest.fn() },
  RestaurantTable: { findByPk: jest.fn(), update: jest.fn() },
  Payment: { findOne: jest.fn(), findOrCreate: jest.fn() },
  Reservation: { update: jest.fn() },
  Notification: { create: jest.fn() },
  User: { findByPk: jest.fn() },
  Voucher: { findOne: jest.fn() },
  sequelize: { transaction: jest.fn() }
}));

const models = require('../src/models');
const controller = require('../src/controllers/payosController');

const makeResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  return res;
};

const makeTx = () => ({
  commit: jest.fn().mockResolvedValue(),
  rollback: jest.fn().mockResolvedValue()
});

const savedEnv = { ...process.env };

beforeEach(() => {
  jest.clearAllMocks();
  process.env.PAYOS_CLIENT_ID = 'client';
  process.env.PAYOS_API_KEY = 'key';
  process.env.PAYOS_CHECKSUM_KEY = 'checksum';
  delete process.env.QR_PAYMENT_PROVIDER;
  delete process.env.VIETQR_BANK_ID;
  delete process.env.VIETQR_ACCOUNT_NO;
  delete process.env.VIETQR_ACCOUNT_NAME;

  models.sequelize.transaction.mockResolvedValue(makeTx());
  models.RestaurantTable.update.mockResolvedValue([1]);
  models.RestaurantTable.findByPk.mockResolvedValue({ id: 2, tableNumber: '02' });
  models.OrderItem.update.mockResolvedValue([1]);
  models.Reservation.update.mockResolvedValue([1]);
  models.Notification.create.mockResolvedValue({ id: 1 });
  models.Payment.findOne.mockResolvedValue(null);
  models.Payment.findOrCreate.mockResolvedValue([{ update: jest.fn().mockResolvedValue() }, true]);
});

afterAll(() => {
  Object.assign(process.env, savedEnv);
});

describe('PAYOS CONTROLLER TESTS', () => {
  test('WB-PAYOS-01: createPaymentLink rejects request without orderId and tableId', async () => {
    const res = makeResponse();
    await controller.createPaymentLink({ body: {} }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Thiếu orderId hoặc tableId' });
  });

  test('WB-PAYOS-02: createPaymentLink returns 404 for missing single order', async () => {
    models.Order.findByPk.mockResolvedValue(null);
    const res = makeResponse();
    await controller.createPaymentLink({ body: { orderId: 999 } }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ message: 'Không tìm thấy đơn hàng' });
  });

  test('WB-PAYOS-03: createPaymentLink creates link for single order with 8% VAT and updates note', async () => {
    const order = { id: 10, totalPrice: 100000, discountAmount: 0, vatAmount: 8000, finalPrice: 108000, note: 'Ghi chú cũ', update: jest.fn().mockResolvedValue() };
    models.Order.findByPk.mockResolvedValue(order);
    mockCreateLink.mockResolvedValue({ checkoutUrl: 'https://payos.test/checkout/10' });
    const res = makeResponse();
    await controller.createPaymentLink({ body: { orderId: 10 } }, res);

    expect(order.update).toHaveBeenCalledWith(expect.objectContaining({ note: expect.stringContaining('[PAYOS:') }));
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      checkoutUrl: 'https://payos.test/checkout/10',
      amount: 108000,
      provider: 'PAYOS'
    }));
  });

  test('WB-PAYOS-04: createPaymentLink returns 404 if no unpaid orders found for tableId', async () => {
    models.Order.findAll.mockResolvedValue([]);
    const res = makeResponse();
    await controller.createPaymentLink({ body: { tableId: 99 } }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ message: 'Không tìm thấy hóa đơn chưa thanh toán cho bàn này' });
  });

  test('WB-PAYOS-05: createPaymentLink aggregates multiple orders by tableId', async () => {
    const order1 = { id: 1, finalPrice: 100000, note: null, update: jest.fn().mockResolvedValue() };
    const order2 = { id: 2, finalPrice: 200000, note: '', update: jest.fn().mockResolvedValue() };
    models.Order.findAll.mockResolvedValue([order1, order2]);
    mockCreateLink.mockResolvedValue({ checkoutUrl: 'https://payos.test/checkout/table4' });
    const res = makeResponse();
    await controller.createPaymentLink({ body: { tableId: 4 } }, res);

    expect(models.Order.findAll).toHaveBeenCalledWith({ where: { table_id: 4, paymentStatus: 'UNPAID' } });
    expect(order1.update).toHaveBeenCalled();
    expect(order2.update).toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      checkoutUrl: 'https://payos.test/checkout/table4',
      amount: 300000,
      provider: 'PAYOS'
    }));
  });

  test('WB-PAYOS-06: createPaymentLink handles PayOS exception without VietQR fallback and returns 500', async () => {
    const order = { id: 10, totalPrice: 100000, discountAmount: 0, vatAmount: 8000, finalPrice: 108000, note: '', update: jest.fn().mockResolvedValue() };
    models.Order.findByPk.mockResolvedValue(order);
    mockCreateLink.mockRejectedValue(new Error('PayOS connection error'));
    const res = makeResponse();
    await controller.createPaymentLink({ body: { orderId: 10 } }, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: 'Lỗi kết nối PayOS' }));
  });

  test('WB-PAYOS-06B: createPaymentLink uses VIETQR_DIRECT when QR_PAYMENT_PROVIDER=VIETQR', async () => {
    process.env.QR_PAYMENT_PROVIDER = 'VIETQR';
    process.env.VIETQR_BANK_ID = 'VCB';
    process.env.VIETQR_ACCOUNT_NO = '1021683285';
    process.env.VIETQR_ACCOUNT_NAME = 'NGUYEN LE MINH';

    const order = { id: 10, totalPrice: 150000, discountAmount: 0, vatAmount: 12000, finalPrice: 162000, note: '', update: jest.fn().mockResolvedValue() };
    models.Order.findByPk.mockResolvedValue(order);
    const res = makeResponse();
    await controller.createPaymentLink({ body: { orderId: 10 } }, res);

    expect(mockCreateLink).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'VIETQR_DIRECT',
      amount: 162000,
      bankId: 'VCB',
      accountNo: '1021683285'
    }));
  });

  test('WB-PAYOS-07: checkOrderStatus returns 404 for missing order', async () => {
    models.Order.findByPk.mockResolvedValue(null);
    const res = makeResponse();
    await controller.checkOrderStatus({ params: { orderId: 999 } }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ message: 'Không tìm thấy đơn hàng' });
  });

  test('WB-PAYOS-08: checkOrderStatus returns PAID immediately if already paid in DB', async () => {
    const order = { id: 10, paymentStatus: 'PAID' };
    models.Order.findByPk.mockResolvedValue(order);
    const res = makeResponse();
    await controller.checkOrderStatus({ params: { orderId: 10 } }, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'PAID' }));
  });

  test('WB-PAYOS-09: checkOrderStatus returns current status if no PayOS code found in note', async () => {
    const order = { id: 10, note: 'Khong co code', paymentStatus: 'UNPAID' };
    models.Order.findByPk.mockResolvedValue(order);
    const res = makeResponse();
    await controller.checkOrderStatus({ params: { orderId: 10 } }, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'UNPAID' }));
  });

  test('WB-PAYOS-10: checkOrderStatus updates order to PAYOS and table to CLEANING when PayOS status is PAID', async () => {
    const order = { id: 10, finalPrice: 108000, note: '[PAYOS:12345678]', paymentStatus: 'UNPAID', table_id: 2, update: jest.fn().mockResolvedValue() };
    models.Order.findByPk.mockResolvedValue(order);
    mockGetLinkInfo.mockResolvedValue({ status: 'PAID', amountPaid: 108000 });
    const res = makeResponse();
    await controller.checkOrderStatus({ params: { orderId: 10 } }, res);

    expect(order.update).toHaveBeenCalledWith(
      { paymentStatus: 'PAID', status: 'COMPLETED', paymentMethod: 'PAYOS' },
      expect.any(Object)
    );
    expect(models.RestaurantTable.update).toHaveBeenCalledWith(
      { status: 'CLEANING' },
      expect.objectContaining({ where: { id: 2 } })
    );
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'PAID' }));
  });

  test('WB-PAYOS-11: checkOrderStatus updates order without table when PayOS is PAID', async () => {
    const order = { id: 10, finalPrice: 108000, note: '[PAYOS:12345678]', paymentStatus: 'UNPAID', table_id: null, update: jest.fn().mockResolvedValue() };
    models.Order.findByPk.mockResolvedValue(order);
    mockGetLinkInfo.mockResolvedValue({ status: 'PAID', amountPaid: 108000 });
    const res = makeResponse();
    await controller.checkOrderStatus({ params: { orderId: 10 } }, res);

    expect(order.update).toHaveBeenCalledWith(
      { paymentStatus: 'PAID', status: 'COMPLETED', paymentMethod: 'PAYOS' },
      expect.any(Object)
    );
    expect(models.RestaurantTable.update).not.toHaveBeenCalled();
  });

  test('WB-PAYOS-12: checkOrderStatus returns payosStatus when PayOS is PENDING', async () => {
    const order = { id: 10, note: '[PAYOS:12345678]', paymentStatus: 'UNPAID', update: jest.fn() };
    models.Order.findByPk.mockResolvedValue(order);
    mockGetLinkInfo.mockResolvedValue({ status: 'PENDING' });
    const res = makeResponse();
    await controller.checkOrderStatus({ params: { orderId: 10 } }, res);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'UNPAID', payosStatus: 'PENDING' }));
  });

  test('WB-PAYOS-13: checkOrderStatus handles exception and returns 500', async () => {
    models.Order.findByPk.mockRejectedValue(new Error('DB error in check'));
    const res = makeResponse();
    await controller.checkOrderStatus({ params: { orderId: 10 } }, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'DB error in check' }));
  });

  test('WB-PAYOS-14: payosWebhook updates unpaid order to PAYOS and sets table CLEANING on code 00', async () => {
    const order = { id: 10, finalPrice: 200000, paymentStatus: 'UNPAID', table_id: 3, update: jest.fn().mockResolvedValue() };
    models.Order.findOne.mockResolvedValue(order);
    models.Order.findByPk.mockResolvedValue(order);
    const res = makeResponse();
    await controller.payosWebhook({ body: { code: '00', data: { orderCode: 12345678 } } }, res);

    expect(order.update).toHaveBeenCalledWith(
      { paymentStatus: 'PAID', status: 'COMPLETED', paymentMethod: 'PAYOS' },
      expect.any(Object)
    );
    expect(models.RestaurantTable.update).toHaveBeenCalledWith(
      { status: 'CLEANING' },
      expect.objectContaining({ where: { id: 3 } })
    );
    expect(res.json).toHaveBeenCalledWith({ message: 'Success' });
  });

  test('WB-PAYOS-15: payosWebhook skips already PAID order', async () => {
    const order = { id: 10, paymentStatus: 'PAID', update: jest.fn() };
    models.Order.findOne.mockResolvedValue(order);
    const res = makeResponse();
    await controller.payosWebhook({ body: { code: '00', data: { orderCode: 12345678 } } }, res);

    expect(order.update).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ message: 'Success' });
  });

  test('WB-PAYOS-16: payosWebhook handles non-00 code safely', async () => {
    const res = makeResponse();
    await controller.payosWebhook({ body: { code: '01', desc: 'Cancelled' } }, res);
    expect(res.json).toHaveBeenCalledWith({ message: 'Success' });
  });

  test('WB-PAYOS-17: payosWebhook handles exceptions safely with status 200', async () => {
    models.Order.findOne.mockRejectedValue(new Error('webhook crash'));
    const res = makeResponse();
    await controller.payosWebhook({ body: { code: '00', data: { orderCode: 12345678 } } }, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ message: 'Error handled' });
  });

  test('WB-PAYOS-18: debugPayOS, paymentSuccess, and paymentCancel handlers', async () => {
    const res1 = makeResponse();
    await controller.debugPayOS({}, res1);
    expect(res1.json).toHaveBeenCalledWith(expect.objectContaining({ available: true }));

    const res2 = makeResponse();
    controller.paymentSuccess({}, res2);
    expect(res2.send).toHaveBeenCalledWith(expect.stringContaining('Thanh toán thành công'));

    const res3 = makeResponse();
    controller.paymentCancel({}, res3);
    expect(res3.send).toHaveBeenCalledWith(expect.stringContaining('Đã hủy thanh toán'));
  });
});
