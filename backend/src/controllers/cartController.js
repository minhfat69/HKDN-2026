const { Cart, CartItem, Product, sequelize } = require('../models');

// L07: Lưu trữ & đồng bộ Giỏ hàng (carts & cart_items) vào CSDL cho khách đã đăng nhập
exports.getMyCart = async (req, res) => {
    try {
        const user_id = req.user.id;
        let cart = await Cart.findOne({
            where: { user_id },
            include: [{
                model: CartItem,
                include: [{ model: Product, attributes: ['id', 'name', 'price', 'image', 'stock', 'isAvailable'] }]
            }]
        });

        if (!cart) {
            cart = await Cart.create({ user_id, totalPrice: 0 });
            return res.json({ id: cart.id, user_id, totalPrice: 0, items: [] });
        }

        const rawItems = cart.CartItems || [];
        const items = rawItems
            .filter(ci => ci.Product)
            .map(ci => ({
                id: ci.product_id,
                cartItemId: ci.id,
                product_id: ci.product_id,
                name: ci.Product.name,
                price: Number(ci.Product.price ?? ci.unitPrice ?? 0),
                image: ci.Product.image,
                stock: ci.Product.stock,
                isAvailable: ci.Product.isAvailable,
                quantity: Number(ci.quantity || 1),
                note: ci.note || ''
            }));

        res.json({
            id: cart.id,
            user_id,
            totalPrice: Number(cart.totalPrice || 0),
            items
        });
    } catch (error) {
        res.status(500).json({ message: 'Không thể tải giỏ hàng: ' + error.message });
    }
};

exports.syncMyCart = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const user_id = req.user.id;
        const incoming = Array.isArray(req.body?.items) ? req.body.items : [];

        let [cart] = await Cart.findOrCreate({
            where: { user_id },
            defaults: { user_id, totalPrice: 0 },
            transaction: t
        });

        await CartItem.destroy({ where: { cart_id: cart.id }, transaction: t });

        let totalPrice = 0;
        const rowsToInsert = [];
        for (const item of incoming) {
            const productId = Number(item?.product_id || item?.id);
            const qty = Number(item?.quantity || 0);
            if (!Number.isInteger(productId) || productId <= 0 || !Number.isInteger(qty) || qty <= 0) continue;

            const product = await Product.findByPk(productId, { transaction: t });
            if (!product) continue;

            const unitPrice = Number(product.price || 0);
            totalPrice += unitPrice * qty;
            rowsToInsert.push({
                cart_id: cart.id,
                product_id: product.id,
                quantity: Math.min(99, qty),
                unitPrice,
                note: String(item.note || '').slice(0, 255)
            });
        }

        if (rowsToInsert.length > 0) {
            await CartItem.bulkCreate(rowsToInsert, { transaction: t });
        }
        await cart.update({ totalPrice }, { transaction: t });
        await t.commit();

        res.json({
            message: 'Đã đồng bộ giỏ hàng vào CSDL',
            cartId: cart.id,
            itemCount: rowsToInsert.length,
            totalPrice
        });
    } catch (error) {
        await t.rollback();
        res.status(400).json({ message: 'Không thể lưu giỏ hàng: ' + error.message });
    }
};

exports.clearMyCart = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const user_id = req.user.id;
        const cart = await Cart.findOne({ where: { user_id }, transaction: t });
        if (cart) {
            await CartItem.destroy({ where: { cart_id: cart.id }, transaction: t });
            await cart.update({ totalPrice: 0 }, { transaction: t });
        }
        await t.commit();
        res.json({ message: 'Đã xóa giỏ hàng' });
    } catch (error) {
        await t.rollback();
        res.status(500).json({ message: error.message });
    }
};
