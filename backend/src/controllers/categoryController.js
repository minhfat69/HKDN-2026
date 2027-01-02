const { Category, Product } = require('../models');
const { Op } = require('sequelize');

function parsePositiveId(raw) {
    const num = Number(raw);
    return Number.isInteger(num) && num > 0 ? num : null;
}

exports.getAllCategories = async (req, res) => {
    try {
        const { search } = req.query;
        let where = {};

        if (search) {
            where = {
                [Op.or]: [
                    { name: { [Op.like]: `%${search}%` } },
                    { description: { [Op.like]: `%${search}%` } }
                ]
            };
        }

        const categories = await Category.findAll({
            where,
            include: [{
                model: Product,
                as: 'products',
                attributes: ['id']
            }]
        });

        // Map to include product count
        const result = categories.map(cat => {
            const data = cat.toJSON();
            data.productCount = data.products ? data.products.length : 0;
            delete data.products;
            return data;
        });

        res.json(result);
    } catch (error) {
        console.error("Get All Categories Error:", error);
        res.status(500).json({ message: error.message });
    }
};

exports.getCategoryById = async (req, res) => {
    try {
        const id = parsePositiveId(req.params.id);
        if (!id) return res.status(400).json({ message: "Mã danh mục không hợp lệ!" });

        const category = await Category.findByPk(id);
        if (!category) return res.status(404).json({ message: "Not found" });
        res.json(category);
    } catch (error) {
        console.error("Get Category By Id Error:", error);
        res.status(500).json({ message: error.message });
    }
};

exports.createCategory = async (req, res) => {
    try {
        const name = String(req.body?.name || '').trim();
        const description = req.body?.description !== undefined && req.body?.description !== null
            ? String(req.body.description).trim()
            : null;
        const image = req.body?.image !== undefined && req.body?.image !== null
            ? String(req.body.image).trim()
            : null;

        if (!name || name.length < 2 || name.length > 100) {
            return res.status(400).json({ message: "Tên danh mục bắt buộc và phải từ 2–100 ký tự!" });
        }

        const existing = await Category.findOne({ where: { name } });
        if (existing) {
            return res.status(400).json({ message: `Danh mục "${name}" đã tồn tại!` });
        }

        const category = await Category.create({ name, description, image });
        res.status(201).json(category);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

exports.updateCategory = async (req, res) => {
    try {
        const id = parsePositiveId(req.params.id);
        if (!id) return res.status(400).json({ message: "Mã danh mục không hợp lệ!" });

        const updatePayload = {};
        if (req.body?.name !== undefined) {
            const name = String(req.body.name || '').trim();
            if (!name || name.length < 2 || name.length > 100) {
                return res.status(400).json({ message: "Tên danh mục phải từ 2–100 ký tự!" });
            }
            const dup = await Category.findOne({ where: { name, id: { [Op.ne]: id } } });
            if (dup) {
                return res.status(400).json({ message: `Danh mục "${name}" đã tồn tại!` });
            }
            updatePayload.name = name;
        }
        if (req.body?.description !== undefined) {
            updatePayload.description = req.body.description === null ? null : String(req.body.description).trim();
        }
        if (req.body?.image !== undefined) {
            updatePayload.image = req.body.image === null ? null : String(req.body.image).trim();
        }

        if (Object.keys(updatePayload).length === 0) {
            return res.status(400).json({ message: "Không có dữ liệu hợp lệ để cập nhật!" });
        }

        const [updated] = await Category.update(updatePayload, {
            where: { id }
        });
        if (!updated) return res.status(404).json({ message: "Not found" });
        const updatedCategory = await Category.findByPk(id);
        res.json(updatedCategory);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

exports.deleteCategory = async (req, res) => {
    try {
        const id = parsePositiveId(req.params.id);
        if (!id) return res.status(400).json({ message: "Mã danh mục không hợp lệ!" });

        if (Product && typeof Product.count === 'function') {
            const productCount = await Product.count({ where: { category_id: id } });
            if (productCount > 0) {
                return res.status(400).json({ message: `Không thể xóa danh mục đang chứa ${productCount} món ăn!` });
            }
        }

        const deleted = await Category.destroy({
            where: { id }
        });
        if (!deleted) return res.status(404).json({ message: "Not found" });
        res.status(204).send();
    } catch (error) {
        if (error.name === 'SequelizeForeignKeyConstraintError') {
            return res.status(400).json({ message: "Không thể xóa danh mục đang có món ăn liên kết!" });
        }
        console.error("Delete Category Error:", error);
        res.status(500).json({ message: error.message });
    }
};
