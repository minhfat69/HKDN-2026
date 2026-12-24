const { Ingredient, InventoryBatch, Recipe, Product, sequelize } = require('../models');
const { syncProductMetricsFromRecipes } = require('../controllers/operationsController');

function addDaysYmd(days) {
    const d = new Date(Date.now() + days * 86400000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

const seedInventory = async () => {
    try {
        const existingCount = await Ingredient.count();
        if (existingCount > 0) {
            console.log(`[InventorySeeder] Đã có ${existingCount} nguyên liệu trong kho.`);
            return;
        }

        const t = await sequelize.transaction();
        try {
            const sampleIngredients = [
                {
                    barcode: '8938501001',
                    name: 'Cá hồi Na Uy phi lê tươi',
                    unit: 'gram',
                    costPerUnit: 420,
                    minThreshold: 1000,
                    batches: [
                        { batchCode: 'LOT-SALMON-A1', qty: 1800, mfgDays: -1, expDays: 3 },
                        { batchCode: 'LOT-SALMON-B2', qty: 3200, mfgDays: 0, expDays: 7 }
                    ]
                },
                {
                    barcode: '8938501002',
                    name: 'Gạo Nhật Koshihikari',
                    unit: 'gram',
                    costPerUnit: 45,
                    minThreshold: 2500,
                    batches: [
                        { batchCode: 'LOT-RICE-A1', qty: 6000, mfgDays: -10, expDays: 45 },
                        { batchCode: 'LOT-RICE-B2', qty: 10000, mfgDays: -2, expDays: 90 }
                    ]
                },
                {
                    barcode: '8938501003',
                    name: 'Rong biển Nori cao cấp',
                    unit: 'lá',
                    costPerUnit: 2500,
                    minThreshold: 40,
                    batches: [
                        { batchCode: 'LOT-NORI-A1', qty: 180, mfgDays: -7, expDays: 60 }
                    ]
                },
                {
                    barcode: '8938501004',
                    name: 'Cá ngừ đại dương Sashimi',
                    unit: 'gram',
                    costPerUnit: 480,
                    minThreshold: 800,
                    batches: [
                        { batchCode: 'LOT-TUNA-A1', qty: 1200, mfgDays: -1, expDays: 3 },
                        { batchCode: 'LOT-TUNA-B2', qty: 2400, mfgDays: 0, expDays: 6 }
                    ]
                },
                {
                    barcode: '8938501005',
                    name: 'Tôm sú tươi Nhật Bản',
                    unit: 'gram',
                    costPerUnit: 350,
                    minThreshold: 600,
                    batches: [
                        { batchCode: 'LOT-SHRIMP-A1', qty: 2400, mfgDays: 0, expDays: 5 }
                    ]
                },
                {
                    barcode: '8938501006',
                    name: 'Thịt heo Chashu hầm mềm',
                    unit: 'gram',
                    costPerUnit: 220,
                    minThreshold: 1000,
                    batches: [
                        { batchCode: 'LOT-CHASHU-A1', qty: 1500, mfgDays: -1, expDays: 4 },
                        { batchCode: 'LOT-CHASHU-B2', qty: 2500, mfgDays: 0, expDays: 8 }
                    ]
                },
                {
                    barcode: '8938501007',
                    name: 'Sợi mì Ramen tươi',
                    unit: 'gram',
                    costPerUnit: 60,
                    minThreshold: 1600,
                    batches: [
                        { batchCode: 'LOT-RAMEN-A1', qty: 7200, mfgDays: 0, expDays: 10 }
                    ]
                },
                {
                    barcode: '8938501008',
                    name: 'Nước dùng xương hầm Tonkotsu',
                    unit: 'ml',
                    costPerUnit: 35,
                    minThreshold: 3500,
                    batches: [
                        { batchCode: 'LOT-BROTH-A1', qty: 15750, mfgDays: 0, expDays: 4 }
                    ]
                },
                {
                    barcode: '8938501009',
                    name: 'Thịt gà băm sốt Teriyaki (Soboro)',
                    unit: 'gram',
                    costPerUnit: 180,
                    minThreshold: 900,
                    batches: [
                        { batchCode: 'LOT-CHICKEN-A1', qty: 3600, mfgDays: 0, expDays: 5 }
                    ]
                },
                {
                    barcode: '8938501010',
                    name: 'Gia vị Nhật (Giấm, Wasabi, Trứng Ajitama)',
                    unit: 'phần',
                    costPerUnit: 8000,
                    minThreshold: 25,
                    batches: [
                        { batchCode: 'LOT-SPICE-A1', qty: 140, mfgDays: -3, expDays: 30 }
                    ]
                }
            ];

            const ingByBarcode = new Map();
            for (const item of sampleIngredients) {
                const totalQty = item.batches.reduce((s, b) => s + b.qty, 0);
                const ing = await Ingredient.create({
                    barcode: item.barcode,
                    name: item.name,
                    unit: item.unit,
                    totalQuantity: totalQty,
                    costPerUnit: item.costPerUnit,
                    minThreshold: item.minThreshold
                }, { transaction: t });

                for (const b of item.batches) {
                    await InventoryBatch.create({
                        ingredient_id: ing.id,
                        batchCode: b.batchCode,
                        quantityImported: b.qty,
                        quantityRemaining: b.qty,
                        unitCost: item.costPerUnit,
                        mfgDate: addDaysYmd(b.mfgDays),
                        expDate: addDaysYmd(b.expDays)
                    }, { transaction: t });
                }
                ingByBarcode.set(item.barcode, ing);
            }

            // Gán công thức định lượng (Recipe) tự động cho toàn bộ món ăn đang có trong bảng products
            const products = await Product.findAll({ transaction: t });
            const recipeRules = [
                {
                    match: name => name.includes('sushi cá hồi') || name.includes('sushi ca hoi'),
                    lines: [['8938501001', 80], ['8938501002', 120], ['8938501003', 1], ['8938501010', 1]]
                },
                {
                    match: name => name.includes('sashimi'),
                    lines: [['8938501001', 150], ['8938501004', 120], ['8938501005', 80], ['8938501010', 1]]
                },
                {
                    match: name => name.includes('ramen'),
                    lines: [['8938501006', 100], ['8938501007', 160], ['8938501008', 350], ['8938501010', 1]]
                },
                {
                    match: name => name.includes('cơm cá hồi') || name.includes('com ca hoi'),
                    lines: [['8938501001', 160], ['8938501002', 200], ['8938501010', 1]]
                },
                {
                    match: name => name.includes('soboro') || name.includes('thịt gà') || name.includes('thit ga'),
                    lines: [['8938501009', 120], ['8938501002', 200], ['8938501010', 1]]
                },
                {
                    match: name => name.includes('cuộn sushi') || name.includes('cuon sushi') || name.includes('maki'),
                    lines: [['8938501001', 45], ['8938501002', 100], ['8938501003', 2], ['8938501010', 1]]
                },
                {
                    match: name => name.includes('temaki'),
                    lines: [['8938501001', 50], ['8938501002', 80], ['8938501003', 1], ['8938501010', 1]]
                }
            ];

            let recipeCreated = 0;
            for (const p of products) {
                const lower = String(p.name || '').toLowerCase();
                const rule = recipeRules.find(r => r.match(lower)) || {
                    lines: [['8938501001', 60], ['8938501002', 120], ['8938501010', 1]]
                };
                for (const [bc, amt] of rule.lines) {
                    const ing = ingByBarcode.get(bc);
                    if (!ing) continue;
                    await Recipe.findOrCreate({
                        where: { product_id: p.id, ingredient_id: ing.id },
                        defaults: { amountRequired: amt },
                        transaction: t
                    });
                    recipeCreated++;
                }
            }

            await syncProductMetricsFromRecipes(t);
            await t.commit();
            console.log(`[InventorySeeder] Đã khởi tạo ${sampleIngredients.length} nguyên liệu FEFO và ${recipeCreated} công thức định lượng (tự động tính Số suất & Giá vốn COGS).`);
        } catch (err) {
            await t.rollback();
            throw err;
        }
    } catch (error) {
        console.error('[InventorySeeder] Lỗi khởi tạo dữ liệu mẫu kho:', error.message);
    }
};

module.exports = seedInventory;
