import crypto from 'node:crypto';
import { Notification, Registration, Favorite, Event, User } from '../models/index.js';

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const idOf = (v) => (v?._id || v?.id || v)?.toString();
export const isId = (v) => /^[a-f\d]{24}$/i.test(String(v || ''));

export function sanitizeUser(user, viewer = null, context = 'public') {
  if (!user) return null;
  const u = user.toObject ? user.toObject() : { ...user };
  const self = viewer && idOf(viewer) === idOf(u);
  const admin = viewer?.role === 'admin';
  const base = {
    id: idOf(u), _id: idOf(u), name: u.name, role: u.role, department: u.department,
    avatarUrl: u.avatarUrl || u.profilePhoto || null, profilePhoto: u.profilePhoto || u.avatarUrl || null,
    bio: u.bio || '', interests: u.interests || [], skills: u.skills || [],
    points: u.points || 0, badges: u.badges || [], year: u.year ?? null,
    lastSeenAt: u.lastSeenAt || null,
    online: u.lastSeenAt ? (Date.now() - new Date(u.lastSeenAt).getTime() < 5 * 60 * 1000) : false,
    createdAt: u.createdAt,
  };
  if (context === 'participant' && viewer && ['organizer', 'faculty', 'admin'].includes(viewer.role)) {
    return { ...base, email: u.email, usn: u.usn || null };
  }
  if (self || admin) {
    return { ...base, email: u.email, phone: u.phone || null, usn: u.usn || null, status: u.status, departmentId: u.departmentId || null, updatedAt: u.updatedAt };
  }
  // Public / other-student view: never email, phone, USN, status or login data.
  const { lastSeenAt, online, ...pub } = base;
  return pub;
}

export async function notify(app, userId, { title, message = '', type = 'info', link = '', event = undefined }) {
  if (!userId) return null;
  const n = await Notification.create({ user: userId, title, message, type, link, event });
  try { app?.locals?.io?.to(`user:${idOf(userId)}`).emit('notification:new', n.toObject()); } catch {}
  return n;
}

export function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[crypto.randomInt(chars.length)];
  return `CC-${s}`;
}

export async function uniqueRegistrationCode() {
  for (let i = 0; i < 20; i++) {
    const code = generateCode();
    if (!(await Registration.exists({ code }))) return code;
  }
  throw new ApiError(500, 'Could not generate registration code');
}

export const ACTIVE_REG_STATUSES = ['confirmed', 'approved', 'pending'];
export async function refreshEventCounts(app, eventId) {
  const [registrationsCount, favoritesCount] = await Promise.all([
    Registration.countDocuments({ event: eventId, status: { $in: ACTIVE_REG_STATUSES } }),
    Favorite.countDocuments({ event: eventId }),
  ]);
  await Event.findByIdAndUpdate(eventId, { registrationsCount, favoritesCount });
  try { app?.locals?.io?.emit('event:counts', { eventId: idOf(eventId), registrationsCount, favoritesCount }); } catch {}
  return { registrationsCount, favoritesCount };
}

export async function promoteWaitlist(app, event) {
  const active = await Registration.countDocuments({ event: event._id, status: { $in: ACTIVE_REG_STATUSES } });
  if (active >= event.capacity) return null;
  const next = await Registration.findOne({ event: event._id, status: 'waitlisted' }).sort({ createdAt: 1 });
  if (!next) return null;
  next.status = 'confirmed';
  await next.save();
  await notify(app, next.user, {
    title: 'Waitlist promoted', type: 'registration', event: event._id,
    message: `A seat opened for ${event.title}. Your registration ${next.code} is now confirmed.`,
    link: `/events/${event._id}`,
  });
  await refreshEventCounts(app, event._id);
  return next;
}

export function badgesFor(points = 0, attended = 0) {
  const b = [];
  if (points >= 10) b.push('Explorer');
  if (points >= 50) b.push('Active Participant');
  if (points >= 100) b.push('Campus Star');
  if (points >= 200) b.push('Legend');
  if (attended >= 3) b.push('Regular Attendee');
  if (attended >= 5) b.push('Event Pro');
  return b;
}
export async function awardPoints(userId, points) {
  const user = await User.findById(userId);
  if (!user) return;
  user.points = (user.points || 0) + points;
  const attended = await Registration.countDocuments({ user: userId, attended: true });
  user.badges = [...new Set([...(user.badges || []), ...badgesFor(user.points, attended)])];
  await user.save();
}

export const csvEscape = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(headers, rows) {
  return [headers.join(','), ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(','))].join('\n');
}
export function sendCsv(res, filename, headers, rows) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(toCsv(headers, rows));
}
export const pick = (obj, fields) => Object.fromEntries(fields.filter((f) => obj?.[f] !== undefined).map((f) => [f, obj[f]]));
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
