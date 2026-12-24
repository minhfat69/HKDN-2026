const app = require('./src/app');
const dotenv = require('dotenv');
const { connectDB, sequelize } = require('./src/models');
const { startCleanupTask } = require('./src/services/reservationCleanup');
const { seedTables } = require('./src/seeders/tableSeeder');
const { seedProducts } = require('./src/seeders/productSeeder');
const seedInventory = require('./src/seeders/inventorySeeder');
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
        // Bổ sung minTier & isSecret cho Voucher & customerPhone cho Order để kiểm soát giới hạn 1 lần/mã & voucher bí mật
        await sequelize.query("ALTER TABLE vouchers ADD COLUMN minTier ENUM('ALL','MEMBER','SILVER','GOLD','VIP') NOT NULL DEFAULT 'ALL';").catch(() => {});
        await sequelize.query("ALTER TABLE vouchers ADD COLUMN isSecret TINYINT(1) NOT NULL DEFAULT 0;").catch(() => {});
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
    await seedInventory();
    await seedReviews();
    await seedOrders();
    await seedReservations();
    // Khởi động dọn dẹp đặt bàn quá hạn
    startCleanupTask();

    const os = require('os');
    const fs = require('fs');
    const path = require('path');
    const https = require('https');
    const { execFileSync } = require('child_process');

    const lanIps = Object.values(os.networkInterfaces())
        .flat()
        .filter(x => x && x.family === 'IPv4' && !x.internal)
        .map(x => x.address);

    app.listen(PORT, '0.0.0.0', () => {
        console.log(`Server PC (Local): http://localhost:${PORT}/customer/  |  Admin: http://localhost:${PORT}/admin/`);
        lanIps.forEach(ip => {
            console.log(`LAN Mobile (HTTP - Quét QR bằng Camera điện thoại / Chụp ảnh): http://${ip}:${PORT}/customer/`);
        });
    });

    // Tự động bật HTTPS nội bộ (cổng 3443) để điện thoại mở Camera quét QR trực tiếp qua mạng LAN
    const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);
    try {
        const certDir = path.join(__dirname, 'certs');
        const keyPath = path.join(certDir, 'server.key');
        const certPath = path.join(certDir, 'server.cert');

        if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
            fs.mkdirSync(certDir, { recursive: true });
            const opensslCandidates = [
                'openssl',
                'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
                'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe'
            ];
            const opensslBin = opensslCandidates.find(cmd => {
                if (cmd === 'openssl') {
                    try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); return true; } catch { return false; }
                }
                return fs.existsSync(cmd);
            });

            if (opensslBin) {
                const sanEntries = ['DNS:localhost', 'IP:127.0.0.1', ...lanIps.map(ip => `IP:${ip}`)].join(',');
                const cfgPath = path.join(certDir, 'openssl.cnf');
                fs.writeFileSync(cfgPath, [
                    '[req]',
                    'default_bits = 2048',
                    'prompt = no',
                    'default_md = sha256',
                    'x509_extensions = v3_req',
                    'distinguished_name = dn',
                    '[dn]',
                    'CN = FutureSuShi Local HTTPS',
                    '[v3_req]',
                    `subjectAltName = ${sanEntries}`
                ].join('\n'));
                execFileSync(opensslBin, [
                    'req', '-x509', '-nodes', '-days', '365',
                    '-newkey', 'rsa:2048',
                    '-keyout', keyPath,
                    '-out', certPath,
                    '-config', cfgPath
                ], { stdio: 'ignore' });
            }
        }

        if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
            const sslOptions = {
                key: fs.readFileSync(keyPath),
                cert: fs.readFileSync(certPath)
            };
            https.createServer(sslOptions, app).listen(HTTPS_PORT, '0.0.0.0', () => {
                lanIps.forEach(ip => {
                    console.log(`LAN Mobile (HTTPS - Khuyên dùng: Full web + Live Camera QR trên trình duyệt): https://${ip}:${HTTPS_PORT}/customer/`);
                });
            });
        }
    } catch (sslErr) {
        console.warn('[HTTPS] Không thể khởi tạo cổng HTTPS nội bộ (vẫn dùng bình thường qua HTTP + Chụp ảnh QR):', sslErr.message);
    }
}).catch(err => {
    console.error('Failed to sync database:', err);
});
