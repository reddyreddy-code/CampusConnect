import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { Server as SocketServer } from 'socket.io';
import { uploadsRoot } from './utils/upload.js';
import { jwtSecret } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import eventRoutes from './routes/events.js';
import registrationRoutes from './routes/registrations.js';
import engagementRoutes from './routes/engagement.js';
import communityRoutes from './routes/community.js';
import operationRoutes from './routes/operations.js';
import voiceRoutes from './routes/voice.js';

export function createApp({ io } = {}) {
  const app = express();
  app.locals.io = io || null;
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',') : true,
    credentials: true,
  }));
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
  app.use('/uploads', express.static(uploadsRoot));

  app.get('/api/health', (req, res) => res.json({ ok: true, service: 'campusconnect-server', time: new Date().toISOString() }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, max: 200, standardHeaders: true, legacyHeaders: false,
    message: { message: 'Too many attempts, please try again later' },
  });
  app.use('/api/auth', authLimiter);

  app.use('/api', authRoutes);
  app.use('/api', adminRoutes);
  app.use('/api', eventRoutes);
  app.use('/api', registrationRoutes);
  app.use('/api', engagementRoutes);
  app.use('/api', communityRoutes);
  app.use('/api', operationRoutes);
  app.use('/api', voiceRoutes);

  app.use('/api', (req, res) => res.status(404).json({ message: 'API route not found' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.name === 'MulterError') return res.status(400).json({ message: err.message });
    if (err?.code === 11000) return res.status(409).json({ message: 'Duplicate value: a record with this unique field already exists' });
    if (err?.name === 'ValidationError') return res.status(400).json({ message: Object.values(err.errors).map((e) => e.message).join(', ') });
    if (err?.name === 'CastError') return res.status(400).json({ message: 'Invalid id format' });
    const status = err.status || 500;
    if (status >= 500 && process.env.NODE_ENV !== 'test') console.error(err);
    res.status(status).json({ message: err.message || 'Server error' });
  });
  return app;
}

export function attachSocket(server, app) {
  const io = new SocketServer(server, {
    cors: { origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',') : true, credentials: true },
  });
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (token) {
      try {
        const payload = jwt.verify(token, jwtSecret());
        socket.data.userId = payload.sub || payload.id;
      } catch { /* anonymous socket may still receive public event counts */ }
    }
    next();
  });
  io.on('connection', (socket) => {
    if (socket.data.userId) {
      socket.join(`user:${socket.data.userId}`);
      io.emit('presence:update', { userId: socket.data.userId, online: true });
    }
    socket.on('disconnect', () => {
      if (socket.data.userId) io.emit('presence:update', { userId: socket.data.userId, online: false });
    });
  });
  if (app) app.locals.io = io;
  return io;
}

const app = createApp();
export default app;
