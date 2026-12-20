import jwt from 'jsonwebtoken';
import { User, Session } from '../models/index.js';
import { ApiError } from '../utils/helpers.js';

export const jwtSecret = () => process.env.JWT_SECRET || 'dev-only-change-me-in-env';

export async function resolveUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  let payload;
  try { payload = jwt.verify(token, jwtSecret()); } catch { throw new ApiError(401, 'Invalid or expired token'); }
  const user = await User.findById(payload.sub || payload.id);
  if (!user || user.status !== 'active') throw new ApiError(401, 'Account is not active');
  if (payload.jti) {
    const session = await Session.findOne({ jti: payload.jti, user: user._id });
    if (!session || session.revokedAt || (session.expiresAt && session.expiresAt < new Date())) {
      throw new ApiError(401, 'Session has been revoked');
    }
    req.session = session;
  }
  req.user = user;
  req.tokenPayload = payload;
  return user;
}

export const optionalAuth = async (req, res, next) => {
  try { await resolveUser(req); next(); } catch (e) { next(e); }
};
export const requireAuth = async (req, res, next) => {
  try {
    const user = await resolveUser(req);
    if (!user) return next(new ApiError(401, 'Authentication required'));
    next();
  } catch (e) { next(e); }
};
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return next(new ApiError(401, 'Authentication required'));
  if (!roles.includes(req.user.role)) return next(new ApiError(403, 'You do not have permission for this action'));
  next();
};
export const isStaff = (user) => user && ['organizer', 'faculty', 'admin'].includes(user.role);
