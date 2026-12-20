import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { User, Session, LoginActivity } from '../models/index.js';
import { requireAuth, jwtSecret } from '../middleware/auth.js';
import { asyncHandler, ApiError, sanitizeUser, pick } from '../utils/helpers.js';
import { upload, storeUpload } from '../utils/upload.js';

const router = Router();
const clientInfo = (req) => ({ ip: req.ip, userAgent: req.headers['user-agent'] || '' });

export async function issueToken(req, user) {
  const jti = crypto.randomUUID();
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
  const token = jwt.sign({ sub: user._id.toString(), id: user._id.toString(), role: user.role, jti, sessionId: jti }, jwtSecret(), { expiresIn });
  const decoded = jwt.decode(token);
  await Session.create({ user: user._id, jti, ...clientInfo(req), lastSeenAt: new Date(), expiresAt: new Date(decoded.exp * 1000) });
  user.lastSeenAt = new Date();
  await user.save();
  return token;
}

router.post('/auth/register', asyncHandler(async (req, res) => {
  const { name, email, password, role = 'student', department, year, usn, phone, interests, skills } = req.body || {};
  if (!name || !email || !password) throw new ApiError(400, 'Name, email and password are required');
  if (String(password).length < 6) throw new ApiError(400, 'Password must be at least 6 characters');
  if (role === 'admin') throw new ApiError(400, 'Admin accounts cannot be self-registered');
  if (!['student', 'organizer', 'faculty'].includes(role)) throw new ApiError(400, 'Invalid role');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'Invalid email');
  if (await User.exists({ email: String(email).toLowerCase() })) throw new ApiError(409, 'Email already registered');
  const user = await User.create({
    name, email, passwordHash: await bcrypt.hash(password, 10), role,
    status: role === 'student' ? 'active' : 'pending',
    department, year, usn, phone, interests: interests || [], skills: skills || [],
  });
  await LoginActivity.create({ user: user._id, email: user.email, action: 'register', success: true, ...clientInfo(req) });
  const body = {
    message: user.status === 'pending' ? 'Registration received. Your account is pending admin approval.' : 'Registered successfully',
    user: sanitizeUser(user, user),
  };
  if (user.status === 'active') body.token = await issueToken(req, user);
  res.status(201).json(body);
}));

router.post('/auth/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) throw new ApiError(400, 'Email and password are required');
  const user = await User.findOne({ email: String(email).toLowerCase() }).select('+passwordHash');
  const ok = user && await bcrypt.compare(password, user.passwordHash);
  await LoginActivity.create({ user: user?._id, email: String(email).toLowerCase(), action: ok ? 'login' : 'failed_login', success: !!ok, ...clientInfo(req) });
  if (!ok) throw new ApiError(401, 'Invalid email or password');
  if (user.status === 'pending') throw new ApiError(403, 'Your account is pending admin approval');
  if (user.status !== 'active') throw new ApiError(403, 'Your account is not active');
  const token = await issueToken(req, user);
  try { req.app.locals.io?.emit('presence:update', { userId: user._id.toString(), online: true, lastSeenAt: user.lastSeenAt }); } catch {}
  res.json({ token, user: sanitizeUser(user, user) });
}));

router.get('/auth/me', requireAuth, asyncHandler(async (req, res) => {
  res.json({ user: sanitizeUser(req.user, req.user) });
}));

router.patch('/auth/profile', requireAuth, asyncHandler(async (req, res) => {
  const updates = pick(req.body || {}, ['name', 'phone', 'department', 'year', 'usn', 'bio', 'interests', 'skills', 'avatarUrl']);
  Object.assign(req.user, updates);
  if (updates.avatarUrl) req.user.profilePhoto = updates.avatarUrl;
  await req.user.save();
  res.json({ user: sanitizeUser(req.user, req.user) });
}));

router.post('/auth/profile-photo', requireAuth, upload.any(), asyncHandler(async (req, res) => {
  const file = req.file || req.files?.[0];
  if (!file) throw new ApiError(400, 'Photo file is required (field: photo)');
  const url = await storeUpload(file, 'profiles');
  req.user.avatarUrl = url; req.user.profilePhoto = url;
  await req.user.save();
  res.json({ user: sanitizeUser(req.user, req.user), avatarUrl: url });
}));

router.post('/auth/forgot-password', asyncHandler(async (req, res) => {
  const { email } = req.body || {};
  const user = email ? await User.findOne({ email: String(email).toLowerCase() }) : null;
  const body = { message: 'If that email is registered, a password reset token has been issued.' };
  if (user) {
    const raw = crypto.randomBytes(24).toString('hex');
    user.resetTokenHash = crypto.createHash('sha256').update(raw).digest('hex');
    user.resetExpires = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();
    if (process.env.DEMO_MODE === 'true') body.resetToken = raw;
  }
  res.json(body);
}));

router.post('/auth/reset-password', asyncHandler(async (req, res) => {
  const { token, resetToken, password, newPassword } = req.body || {};
  const raw = token || resetToken; const pwd = password || newPassword;
  if (!raw || !pwd) throw new ApiError(400, 'Reset token and new password are required');
  if (String(pwd).length < 6) throw new ApiError(400, 'Password must be at least 6 characters');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  const user = await User.findOne({ resetTokenHash: hash, resetExpires: { $gt: new Date() } }).select('+resetTokenHash');
  if (!user) throw new ApiError(400, 'Invalid or expired reset token');
  user.passwordHash = await bcrypt.hash(pwd, 10);
  user.resetTokenHash = undefined; user.resetExpires = undefined;
  await user.save();
  await Session.updateMany({ user: user._id, revokedAt: null }, { revokedAt: new Date() });
  res.json({ message: 'Password reset successful. Please log in again.' });
}));

router.post('/auth/logout', requireAuth, asyncHandler(async (req, res) => {
  if (req.session) { req.session.revokedAt = new Date(); await req.session.save(); }
  req.user.lastSeenAt = new Date(); await req.user.save();
  await LoginActivity.create({ user: req.user._id, email: req.user.email, action: 'logout', success: true, ...clientInfo(req) });
  try { req.app.locals.io?.emit('presence:update', { userId: req.user._id.toString(), online: false, lastSeenAt: req.user.lastSeenAt }); } catch {}
  res.json({ message: 'Logged out' });
}));

router.post('/auth/heartbeat', requireAuth, asyncHandler(async (req, res) => {
  req.user.lastSeenAt = new Date(); await req.user.save();
  if (req.session) { req.session.lastSeenAt = new Date(); await req.session.save(); }
  try { req.app.locals.io?.emit('presence:update', { userId: req.user._id.toString(), online: true, lastSeenAt: req.user.lastSeenAt }); } catch {}
  res.json({ ok: true, online: true, lastSeenAt: req.user.lastSeenAt });
}));

export default router;
