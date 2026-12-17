const app = require('./src/app');
const dotenv = require('dotenv');
const { connectDB, sequelize } = require('./src/models');
const { startCleanupTask } = require('./src/services/reservationCleanup');
const { seedTables } = require('./src/seeders/tableSeeder');
const { seedProducts } = require('./src/seeders/productSeeder');
const { seedReservations } = require('./src/seeders/reservationSeeder');
const { seedOrders } = require('./src/seeders/orderSeeder');
const { seedAdmin } = require('./src/seeders/adminSeeder');
const { seedReviews } = require('./src/seeders/reviewSeeder');
dotenv.config();

const PORT = process.env.PORT || 3000;

// Connect to Database and sync models
connectDB();

// Đồng bộ database (tránh alter:true gây lỗi ER_TOO_MANY_KEYS trên MySQL khi restart nhiều lần)
sequelize.sync().then(async () => {
    console.log('Database synced successfully.');
    try {
        await sequelize.query("ALTER TABLE payments MODIFY COLUMN paymentMethod VARCHAR(50) NOT NULL DEFAULT 'CASH';");
        await sequelize.query("ALTER TABLE orders MODIFY COLUMN paymentMethod VARCHAR(50) NULL;");
        console.log('Database schema column paymentMethod altered successfully.');
        // Cho DB cũ: thêm role HOST vào cột ENUM (sync() không tự sửa ENUM đã tồn tại)
        await sequelize.query("ALTER TABLE users MODIFY COLUMN role ENUM('CUSTOMER','HOST','STAFF','KITCHEN','ADMIN') NOT NULL DEFAULT 'CUSTOMER';");
        // Mở rộng trạng thái OrderItem hỗ trợ Chờ duyệt QR (PENDING_APPROVAL), Lượt gọi (roundNumber) & Đã phục vụ (SERVED)
        await sequelize.query("ALTER TABLE order_items MODIFY COLUMN status ENUM('PENDING_APPROVAL','WAITING','COOKING','DONE','SERVED','CANCELLED') NOT NULL DEFAULT 'WAITING';");
        await sequelize.query("ALTER TABLE order_items ADD COLUMN roundNumber INT NOT NULL DEFAULT 1;").catch(() => {});
        // Bổ sung minTier cho Voucher & customerPhone cho Order để kiểm soát giới hạn 1 lần/mã theo tài khoản/SĐT
        await sequelize.query("ALTER TABLE vouchers ADD COLUMN minTier ENUM('ALL','MEMBER','SILVER','GOLD','VIP') NOT NULL DEFAULT 'ALL';").catch(() => {});
        await sequelize.query("ALTER TABLE orders ADD COLUMN customerPhone VARCHAR(20) NULL;").catch(() => {});
        // Cập nhật minTier chuẩn cho các mã mẫu cũ nếu đang để ALL
        await sequelize.query("UPDATE vouchers SET minTier='VIP' WHERE code='VIP10' AND minTier='ALL';").catch(() => {});
        await sequelize.query("UPDATE vouchers SET minTier='SILVER' WHERE code='SUSHI50K' AND minTier='ALL';").catch(() => {});
    } catch (err) {
        console.log('Column alter note:', err.message);
    }
    await seedAdmin();
    await seedTables();
    await seedProducts();
    await seedReviews();
    await seedOrders();
    await seedReservations();
    // Khởi động dọn dẹp đặt bàn quá hạn
    startCleanupTask();

    const os = require('os');
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`Server is running on http://localhost:${PORT}`);
        const lanIps = Object.values(os.networkInterfaces())
            .flat()
            .filter(x => x && x.family === 'IPv4' && !x.internal)
            .map(x => x.address);
        lanIps.forEach(ip => {
            console.log(`LAN Mobile Access: http://${ip}:${PORT}/customer/`);
        });
    });
}).catch(err => {
    console.error('Failed to sync database:', err);
});
