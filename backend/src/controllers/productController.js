const { Product, Category } = require("../models");
const { Op } = require("sequelize");
require("dotenv").config();

function parsePositiveId(raw) {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

exports.getAllProducts = async (req, res) => {
  try {
    const { category_id, search, available } = req.query;
    const where = {};
    if (category_id !== undefined && category_id !== "") {
      const parsedCatId = parsePositiveId(category_id);
      if (!parsedCatId) {
        return res.status(400).json({ message: "category_id phải là số nguyên dương!" });
      }
      where.category_id = parsedCatId;
    }
    if (search) {
      where.name = { [Op.like]: `%${search}%` };
    }
    // ?available=true: chỉ trả món đang phục vụ (dùng cho menu QR/Web của khách)
    if (available === 'true') where.isAvailable = true;
    const products = await Product.findAll({ where });
    res.status(200).json(products);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getProductById = async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      return res.status(400).json({ message: "Mã món ăn không hợp lệ!" });
    }
    const product = await Product.findByPk(id);
    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }
    res.status(200).json(product);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.createProduct = async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    const price = Number(req.body?.price);
    const categoryId = req.body?.category_id !== undefined && req.body?.category_id !== "" ? parsePositiveId(req.body.category_id) : null;
    const stock = req.body?.stock !== undefined && req.body?.stock !== "" ? Number(req.body.stock) : 0;
    const costPrice = req.body?.costPrice !== undefined && req.body?.costPrice !== "" ? Number(req.body.costPrice) : 0;

    if (!name || name.length < 2 || name.length > 150) {
      return res.status(400).json({ message: "Tên món ăn bắt buộc và phải từ 2–150 ký tự!" });
    }
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ message: "Giá bán món ăn phải là số hợp lệ >= 0!" });
    }
    if (!Number.isFinite(stock) || !Number.isInteger(stock) || stock < 0) {
      return res.status(400).json({ message: "Số lượng tồn kho (stock) phải là số nguyên >= 0!" });
    }
    if (!Number.isFinite(costPrice) || costPrice < 0) {
      return res.status(400).json({ message: "Giá vốn (costPrice) phải là số >= 0!" });
    }
    if (req.body?.category_id !== undefined && req.body?.category_id !== "" && !categoryId) {
      return res.status(400).json({ message: "category_id không hợp lệ!" });
    }
    if (categoryId && Category && typeof Category.findByPk === "function") {
      const cat = await Category.findByPk(categoryId);
      if (!cat) {
        return res.status(400).json({ message: `Không tìm thấy danh mục #${categoryId}!` });
      }
    }

    const payload = {
      name,
      price,
      costPrice,
      stock,
      description: req.body?.description !== undefined ? String(req.body.description || "").trim() : null,
      image: req.body?.image !== undefined ? String(req.body.image || "").trim() : null,
      category_id: categoryId,
      isAvailable: req.body?.isAvailable !== undefined ? Boolean(req.body.isAvailable) : true,
      isSecretMenu: req.body?.isSecretMenu !== undefined ? Boolean(req.body.isSecretMenu) : false
    };

    const product = await Product.create(payload);
    res.status(201).json(product);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.updateProduct = async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      return res.status(400).json({ message: "Mã món ăn không hợp lệ!" });
    }

    const payload = {};
    if (req.body?.name !== undefined) {
      const name = String(req.body.name || "").trim();
      if (!name || name.length < 2 || name.length > 150) {
        return res.status(400).json({ message: "Tên món ăn phải từ 2–150 ký tự!" });
      }
      payload.name = name;
    }
    if (req.body?.price !== undefined && req.body?.price !== "") {
      const price = Number(req.body.price);
      if (!Number.isFinite(price) || price < 0) {
        return res.status(400).json({ message: "Giá bán món ăn phải là số hợp lệ >= 0!" });
      }
      payload.price = price;
    }
    if (req.body?.costPrice !== undefined && req.body?.costPrice !== "") {
      const costPrice = Number(req.body.costPrice);
      if (!Number.isFinite(costPrice) || costPrice < 0) {
        return res.status(400).json({ message: "Giá vốn phải là số >= 0!" });
      }
      payload.costPrice = costPrice;
    }
    if (req.body?.stock !== undefined && req.body?.stock !== "") {
      const stock = Number(req.body.stock);
      if (!Number.isFinite(stock) || !Number.isInteger(stock) || stock < 0) {
        return res.status(400).json({ message: "Số lượng tồn kho phải là số nguyên >= 0!" });
      }
      payload.stock = stock;
    }
    if (req.body?.category_id !== undefined && req.body?.category_id !== "") {
      const categoryId = parsePositiveId(req.body.category_id);
      if (!categoryId) {
        return res.status(400).json({ message: "category_id không hợp lệ!" });
      }
      if (Category && typeof Category.findByPk === "function") {
        const cat = await Category.findByPk(categoryId);
        if (!cat) return res.status(400).json({ message: `Không tìm thấy danh mục #${categoryId}!` });
      }
      payload.category_id = categoryId;
    }
    if (req.body?.description !== undefined) payload.description = req.body.description === null ? null : String(req.body.description).trim();
    if (req.body?.image !== undefined) payload.image = req.body.image === null ? null : String(req.body.image).trim();
    if (req.body?.isAvailable !== undefined) payload.isAvailable = Boolean(req.body.isAvailable);
    if (req.body?.isSecretMenu !== undefined) payload.isSecretMenu = Boolean(req.body.isSecretMenu);

    if (Object.keys(payload).length === 0) {
      return res.status(400).json({ message: "Không có dữ liệu hợp lệ để cập nhật!" });
    }

    const [updated] = await Product.update(payload, {
      where: { id }
    });
    if (!updated) {
      return res.status(404).json({ message: "Product not found" });
    }
    const updatedProduct = await Product.findByPk(id);
    res.status(200).json(updatedProduct);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      return res.status(400).json({ message: "Mã món ăn không hợp lệ!" });
    }
    const deleted = await Product.destroy({
      where: { id }
    });
    if (!deleted) {
      return res.status(404).json({ message: "Product not found" });
    }
    res.status(204).send();
  } catch (error) {
    if (error.name === "SequelizeForeignKeyConstraintError") {
      return res.status(400).json({ message: "Không thể xóa món ăn đã có trong đơn hàng hoặc công thức! Hãy chuyển sang Tạm ngưng phục vụ." });
    }
    res.status(500).json({ message: error.message });
  }
};


// Bật/tắt phục vụ một món (báo hết món khẩn cấp). Bếp, phục vụ, admin được dùng.
exports.setAvailability = async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ message: "Mã món ăn không hợp lệ!" });

    const product = await Product.findByPk(id);
    if (!product) return res.status(404).json({ message: "Product not found" });
    const { isAvailable } = req.body;
    if (typeof isAvailable !== 'boolean') {
      return res.status(400).json({ message: "isAvailable phải là true hoặc false" });
    }
    const fields = { isAvailable };
    // Bật lại món đang có stock = 0 thì cần có suất để khách đặt được
    if (isAvailable && product.stock === 0) {
      const restock = parseInt(req.body.stock, 10);
      if (!restock || restock < 1) {
        return res.status(400).json({ message: "Món đang hết kho, cần nhập số suất (stock) khi bật lại" });
      }
      fields.stock = restock;
    }
    await product.update(fields);
    res.status(200).json({ message: isAvailable ? "Đã mở bán lại món" : "Đã báo hết món", data: product });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
