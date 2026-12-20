import { Router } from 'express';
import PDFDocument from 'pdfkit';
import crypto from 'node:crypto';
import { Notification, Registration, Event, Certificate, User, ChatMessage } from '../models/index.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';
import { asyncHandler, ApiError, notify, sanitizeUser, badgesFor, isId } from '../utils/helpers.js';
import { serializeEvents } from '../utils/serialize.js';
import { loadEvent } from './events.js';
import { assistantReply, categorizeText, describeEvent, searchEvents, normalizeLanguage } from '../utils/ai.js';

const router = Router();

// Notifications (own only)
router.get('/notifications', requireAuth, asyncHandler(async (req, res) => {
  const rows = await Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(100).lean();
  res.json(rows.map((n) => ({ ...n, id: n._id, read: n.isRead || n.read })));
}));
router.patch('/notifications/read-all', requireAuth, asyncHandler(async (req, res) => {
  await Notification.updateMany({ user: req.user._id }, { isRead: true, read: true });
  res.json({ message: 'All notifications marked read' });
}));
router.patch('/notifications/:id/read', requireAuth, asyncHandler(async (req, res) => {
  const n = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id }, { isRead: true, read: true }, { new: true });
  if (!n) throw new ApiError(404, 'Notification not found');
  res.json({ ...n.toObject(), id: n._id });
}));

// Calendar with conflict flags
router.get('/calendar', requireAuth, asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const regs = await Registration.find({ user: req.user._id, status: { $in: ['confirmed', 'approved', 'pending', 'waitlisted'] } })
    .populate('event').sort({ createdAt: 1 });
  let items = regs.filter((r) => r.event).map((r) => ({
    id: r.event._id, eventId: r.event._id, registrationId: r._id, code: r.code, status: r.status,
    title: r.event.title, startDate: r.event.startDate, endDate: r.event.endDate || r.event.startDate,
    startTime: r.event.startTime, endTime: r.event.endTime, venue: r.event.venue, category: r.event.category,
  }));
  if (from) items = items.filter((i) => new Date(i.endDate) >= new Date(from));
  if (to) items = items.filter((i) => new Date(i.startDate) <= new Date(to));
  items.sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
  for (const item of items) {
    const conflicts = items.filter((o) => o !== item &&
      new Date(item.startDate) < new Date(o.endDate) && new Date(o.startDate) < new Date(item.endDate));
    item.conflict = conflicts.length > 0;
    item.conflictsWith = conflicts.map((c) => ({ eventId: c.eventId, title: c.title }));
  }
  res.json(items);
}));

// AI
router.post('/ai/search', optionalAuth, asyncHandler(async (req, res) => {
  const query = req.body?.query || req.body?.message || '';
  const found = await searchEvents(query, 10);
  const events = await Event.find({ _id: { $in: found.map((e) => e._id) } })
    .populate('organizer', 'name role department avatarUrl').sort({ startDate: 1 });
  const { reply } = await assistantReply(query, req.body?.language || 'en', req.user);
  res.json({ events: await serializeEvents(events, req.user), answer: reply, reply });
}));
router.post('/ai/describe', optionalAuth, asyncHandler(async (req, res) => {
  const description = describeEvent(req.body || {});
  res.json({ description });
}));
router.post('/ai/categorize', optionalAuth, asyncHandler(async (req, res) => {
  const text = `${req.body?.title || ''} ${req.body?.description || ''} ${req.body?.text || ''}`;
  res.json(categorizeText(text));
}));
router.get('/ai/recommendations', optionalAuth, asyncHandler(async (req, res) => {
  let events;
  if (req.user) {
    const cats = req.user.interests || [];
    events = await Event.find({ status: 'approved', startDate: { $gte: new Date() } })
      .populate('organizer', 'name role department avatarUrl').sort({ registrationsCount: -1 }).limit(30);
    events.sort((a, b) => ((cats.includes(b.category) ? 1 : 0) - (cats.includes(a.category) ? 1 : 0)));
    events = events.slice(0, 10);
  } else {
    events = await Event.find({ status: 'approved', startDate: { $gte: new Date() } })
      .populate('organizer', 'name role department avatarUrl').sort({ registrationsCount: -1, startDate: 1 }).limit(10);
  }
  res.json(await serializeEvents(events, req.user));
}));
router.post('/ai/chat', optionalAuth, asyncHandler(async (req, res) => {
  const message = req.body?.message || req.body?.query || '';
  if (!message) throw new ApiError(400, 'message is required');
  const language = normalizeLanguage(req.body?.language);
  const result = await assistantReply(message, language, req.user);
  if (req.user) {
    await ChatMessage.create([
      { user: req.user._id, role: 'user', content: message, language },
      { user: req.user._id, role: 'assistant', content: result.reply, language },
    ]);
  }
  const events = await Event.find({ _id: { $in: result.events.map((e) => e._id) } })
    .populate('organizer', 'name role department avatarUrl');
  res.json({ reply: result.reply, answer: result.reply, language, source: result.source, events: await serializeEvents(events, req.user) });
}));

// Certificates
router.post('/events/:id/certificates', requireAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req, { manage: 'moderate' });
  const filter = { event: event._id, status: { $in: ['confirmed', 'approved'] } };
  if (!req.body?.all) filter.attended = true;
  const regs = await Registration.find(filter);
  const issued = [];
  for (const reg of regs) {
    let cert = await Certificate.findOne({ event: event._id, user: reg.user });
    if (!cert) {
      cert = await Certificate.create({
        event: event._id, user: reg.user, registration: reg._id,
        certificateId: `CERT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        title: `Certificate of Participation - ${event.title}`,
      });
      await notify(req.app, reg.user, { title: 'Certificate issued', type: 'certificate', event: event._id, message: `Your certificate for ${event.title} is ready.` });
    }
    issued.push(cert);
  }
  res.status(201).json({ message: `${issued.length} certificate(s) issued`, certificates: issued });
}));
router.get('/me/certificates', requireAuth, asyncHandler(async (req, res) => {
  const certs = await Certificate.find({ user: req.user._id }).populate('event', 'title startDate venue category').sort({ issuedAt: -1 }).lean();
  res.json(certs.map((c) => ({ ...c, id: c._id })));
}));
router.get('/certificates/:id/pdf', requireAuth, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(404, 'Certificate not found');
  const cert = await Certificate.findById(req.params.id).populate('event').populate('user', 'name');
  if (!cert) throw new ApiError(404, 'Certificate not found');
  const ownerId = (cert.user?._id || cert.user)?.toString();
  const organizerId = (cert.event?.organizer)?.toString();
  if (ownerId !== req.user._id.toString() && req.user.role !== 'admin' && organizerId !== req.user._id.toString()) {
    throw new ApiError(403, 'You cannot access this certificate');
  }
  const doc = new PDFDocument({ layout: 'landscape', size: 'A4', margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="certificate-${cert.certificateId}.pdf"`);
  doc.pipe(res);
  doc.fontSize(28).text('CampusConnect', { align: 'center' });
  doc.moveDown().fontSize(22).text('Certificate of Participation', { align: 'center' });
  doc.moveDown().fontSize(14).text('This is to certify that', { align: 'center' });
  doc.moveDown().fontSize(24).text(cert.user?.name || 'Participant', { align: 'center' });
  doc.moveDown().fontSize(14).text(`participated in "${cert.event?.title || 'a campus event'}"`, { align: 'center' });
  doc.text(`on ${new Date(cert.event?.startDate || cert.issuedAt).toLocaleDateString('en-IN')} at ${cert.event?.venue || 'campus'}`, { align: 'center' });
  doc.moveDown(2).fontSize(11).text(`Certificate ID: ${cert.certificateId}`, { align: 'center' });
  doc.end();
}));

// Analytics (staff, scoped)
router.get('/analytics/overview', requireAuth, asyncHandler(async (req, res) => {
  if (!['organizer', 'faculty', 'admin'].includes(req.user.role)) throw new ApiError(403, 'Analytics is available to staff only');
  const eventFilter = req.user.role === 'admin' ? {}
    : req.user.role === 'organizer' ? { organizer: req.user._id }
    : { $or: [{ faculty: req.user._id }, { department: req.user.department }] };
  const events = await Event.find(eventFilter).lean();
  const eventIds = events.map((e) => e._id);
  const regs = await Registration.find({ event: { $in: eventIds }, status: { $ne: 'cancelled' } }).lean();
  const group = (rows, key) => Object.entries(rows.reduce((acc, r) => {
    const k = typeof key === 'function' ? key(r) : r[key] || 'Unknown';
    acc[k] = (acc[k] || 0) + 1; return acc;
  }, {})).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  const monthlyMap = {};
  for (const r of regs) {
    const d = new Date(r.createdAt);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthlyMap[k] = (monthlyMap[k] || 0) + 1;
  }
  const monthly = Object.entries(monthlyMap).sort().map(([month, count]) => ({ month, count }));
  const attended = regs.filter((r) => r.attended).length;
  const popular = [...events].sort((a, b) => (b.registrationsCount || 0) - (a.registrationsCount || 0)).slice(0, 5)
    .map((e) => ({ id: e._id, title: e.title, category: e.category, registrationsCount: e.registrationsCount || 0, startDate: e.startDate }));
  res.json({
    totalEvents: events.length, totalRegistrations: regs.length, totalAttendance: attended,
    attendanceRate: regs.length ? Math.round((attended / regs.length) * 100) : 0,
    byCategory: group(events, 'category'), byDepartment: group(events, 'department'),
    registrationsByCategory: group(regs.map((r) => ({ category: events.find((e) => e._id.toString() === r.event.toString())?.category })), 'category'),
    monthly, trend: monthly, popular, popularEvents: popular,
    byStatus: group(events, 'status'),
  });
}));

// Leaderboard (public-safe)
router.get('/leaderboard', optionalAuth, asyncHandler(async (req, res) => {
  const users = await User.find({ role: 'student', status: 'active' }).sort({ points: -1 }).limit(50);
  const rows = [];
  for (const [i, u] of users.entries()) {
    const attended = await Registration.countDocuments({ user: u._id, attended: true });
    const registrations = await Registration.countDocuments({ user: u._id, status: { $in: ['confirmed', 'approved'] } });
    rows.push({
      rank: i + 1, user: sanitizeUser(u, req.user?.role === 'admin' ? req.user : null), points: u.points || 0,
      badges: [...new Set([...(u.badges || []), ...badgesFor(u.points || 0, attended)])],
      attended, registrations,
    });
  }
  res.json(rows);
}));

export default router;
