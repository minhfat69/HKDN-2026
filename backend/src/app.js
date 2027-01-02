const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const os = require('os');
const QRCode = require('qrcode');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./docs/swagger');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const app = express();

const customerDir = path.join(__dirname, '..', '..', 'customer');
const adminDir = path.join(__dirname, '..', '..', 'admin');
const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
const docsDir = path.join(__dirname, '..', '..', 'docs');

// Static Folder for Uploads
app.use('/uploads', express.static(uploadsDir));
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

// Modern Interactive API Documentation Portal
app.use('/docs', express.static(docsDir, { etag: false, maxAge: 0, setHeaders: (res) => { res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate'); } }));
app.get('/docs', (req, res) => {
    res.sendFile(path.join(docsDir, 'index.html'));
});

// Swagger UI & Specification
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
    explorer: true,
    customSiteTitle: 'AppDatMon API Docs'
}));

app.get('/api-docs.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(swaggerSpec);
});

app.use('/admin', express.static(adminDir, { etag: false, maxAge: 0, setHeaders: (res) => { res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate'); } }));
app.get('/admin', (req, res) => {
    res.sendFile(path.join(adminDir, 'index.html'));
});
app.get('/admin/*', (req, res) => {
    res.sendFile(path.join(adminDir, 'index.html'));
});

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Import Routes
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const productRoutes = require('./routes/productRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const reservationRoutes = require('./routes/reservationRoutes');
const tableRoutes = require('./routes/tableRoutes');
const orderRoutes = require('./routes/orderRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const pointRoutes = require('./routes/pointRoutes');
const statRoutes = require('./routes/statRoutes');
const payosRoutes = require('./routes/payosRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const waitlistRoutes = require('./routes/waitlistRoutes');
const operationsRoutes = require('./routes/operationsRoutes');
const chatbotRoutes = require('./routes/chatbotRoutes');
const contactRoutes = require('./routes/contactRoutes');
const cartRoutes = require('./routes/cartRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/reservations', reservationRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/points', pointRoutes);
app.use('/api/stats', statRoutes);
app.use('/api/payos', payosRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/waitlist', waitlistRoutes);
app.use('/api/ops', operationsRoutes);
app.use('/api/chatbot', chatbotRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api', contactRoutes);

// Trả về IP LAN thật (hoặc PUBLIC_BASE_URL nếu đã triển khai công khai) để tạo link mã QR bàn mở được trực tiếp trên điện thoại
app.get('/api/system/network-info', (req, res) => {
    const lanIps = Object.values(os.networkInterfaces())
        .flat()
        .filter(x => x && x.family === 'IPv4' && !x.internal)
        .map(x => x.address);
    const primaryLanIp = lanIps[0] || null;
    const httpPort = Number(process.env.PORT || 3000);
    const httpsPort = Number(process.env.HTTPS_PORT || 3443);
    const publicBaseUrl = String(process.env.PUBLIC_BASE_URL || '').trim().replace(/\/$/, '') || null;
    res.json({
        lanIp: primaryLanIp,
        lanIps,
        httpPort,
        httpsPort,
        publicBaseUrl,
        lanHttpOrigin: publicBaseUrl || (primaryLanIp ? `http://${primaryLanIp}:${httpPort}` : null),
        lanHttpsOrigin: publicBaseUrl || (primaryLanIp ? `https://${primaryLanIp}:${httpsPort}` : null)
    });
});

// Tự tạo ảnh PNG mã QR ngay tại backend (không phụ thuộc api.qrserver.com bên ngoài hay bị timeout)
app.get('/api/system/qr', async (req, res) => {
    try {
        const data = String(req.query.data || '').trim();
        if (!data) {
            return res.status(400).json({ message: 'Thiếu tham số data để tạo mã QR' });
        }
        const size = Math.min(800, Math.max(120, Number(req.query.size || 320)));
        const pngBuffer = await QRCode.toBuffer(data, {
            type: 'png',
            width: size,
            margin: 2,
            color: { dark: '#0f172a', light: '#ffffff' }
        });
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.send(pngBuffer);
    } catch (error) {
        return res.status(500).json({ message: 'Không thể tạo ảnh QR: ' + error.message });
    }
});

// Customer Static files
app.use(express.static(customerDir, { etag: false, maxAge: 0, setHeaders: (res) => { res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate'); } }));
app.use('/customer', express.static(customerDir, { etag: false, maxAge: 0, setHeaders: (res) => { res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate'); } }));

// Customer Root route: Serve customer login.html by default (which auto-redirects if already logged in)
app.get('/', (req, res) => {
    res.sendFile(path.join(customerDir, 'login.html'));
});

app.get('/customer', (req, res) => {
    res.sendFile(path.join(customerDir, 'login.html'));
});

// Error Handling Middleware
app.use((err, req, res, next) => {
    const statusCode = err.statusCode || 500;
    res.status(statusCode).json({
        status: 'error',
        statusCode: statusCode,
        message: err.message
    });
});

module.exports = app;

