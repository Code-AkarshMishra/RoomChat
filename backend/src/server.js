require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const chatRoutes = require('./routes/chatRoutes');
const healthRoutes = require('./routes/healthRoutes');
const setupSocketHandlers = require('./sockets/socketHandler');
const { initWebPush } = require('./utils/webPush');

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 5000;
const isProduction = process.env.NODE_ENV === 'production';
const allowedOrigins = (process.env.CLIENT_URL || (isProduction ? '' : 'http://localhost:5173'))
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
  .map((origin) => new URL(origin).origin);

const validateProductionConfig = () => {
  if (!isProduction) return;

  const required = [
    'JWT_SECRET',
    'CLIENT_URL',
    'MONGO_URI',
    'PARTNER_ONE_USER_ID',
    'PARTNER_ONE_PASS',
    'PARTNER_ONE_PIN',
    'PARTNER_TWO_USER_ID',
    'PARTNER_TWO_PASS',
    'PARTNER_TWO_PIN',
  ];
  const missing = required.filter((name) => !process.env[name]?.trim());
  if (missing.length) {
    throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  }

  if (process.env.JWT_SECRET.length < 32 || /change|replace|example|sample/i.test(process.env.JWT_SECRET)) {
    throw new Error('JWT_SECRET must be a unique, random value of at least 32 characters.');
  }
  if (allowedOrigins.length === 0) {
    throw new Error('CLIENT_URL must contain at least one valid frontend origin in production.');
  }
  if (allowedOrigins.some((origin) => !origin.startsWith('https://'))) {
    throw new Error('Production CLIENT_URL origins must use HTTPS.');
  }

  const demoValues = new Set([
    'SecretPass@123', 'SecretPass@456', '1337', '7331',
  ]);
  const configuredValues = [
    process.env.PARTNER_ONE_PASS,
    process.env.PARTNER_ONE_PIN,
    process.env.PARTNER_TWO_PASS,
    process.env.PARTNER_TWO_PIN,
  ];
  if (configuredValues.some((value) => demoValues.has(value))) {
    throw new Error('Production partner credentials must not use the documented demo values.');
  }
};

const isOriginAllowed = (origin) => {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  return !isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
};

// Setup CORS
app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) return callback(null, true);
      return callback(new Error(`Origin is not allowed by CORS: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Anti-Sleep & Health Routes
app.use('/', healthRoutes);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/chat', chatRoutes);

// Socket.io Setup
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) return callback(null, true);
      return callback(new Error(`Origin is not allowed by Socket.IO CORS: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST'],
  },
  pingTimeout: 20000,
  pingInterval: 10000,
});

setupSocketHandlers(io);

// Initialize Web Push
initWebPush();

// Optional internal keep-alive self-ping for free tier hosting (Render/Railway)
if (process.env.AUTO_PING_URL) {
  const autoPingInterval = 14 * 60 * 1000; // 14 mins
  setInterval(async () => {
    try {
      const fetch = (await import('node-fetch')).default;
      await fetch(`${process.env.AUTO_PING_URL}/ping`);
      console.log('⏰ [Self-Ping] Sent keep-alive signal to preserve warm instance.');
    } catch (err) {
      console.warn('⚠️ Self-ping failed:', err.message);
    }
  }, autoPingInterval);
}

// Start Server
const startServer = async () => {
  validateProductionConfig();
  await connectDB();

  server.listen(PORT, () => {
    console.log('====================================================');
    console.log(`🥷 ROOMCHAT SECURE GATEWAY RUNNING ON PORT ${PORT}`);
    console.log(`📡 Anti-Sleep Ping: http://localhost:${PORT}/ping`);
    console.log(`🔒 Zero-Trace In-Memory Auth Policy Active`);
    console.log('====================================================');
  });
};

startServer();

module.exports = { app, server, io };

