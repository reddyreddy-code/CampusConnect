import { Router } from 'express';
import PDFDocument from 'pdfkit';
import crypto from 'node:crypto';
import { Venue, VenueBooking, EventMedia, Payment, Registration, BudgetItem, Poll, PollVote, LostFound, Event } from '../models/index.js';
import { requireAuth, optionalAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, ApiError, sanitizeUser, notify, pick, isId } from '../utils/helpers.js';
import { loadEvent } from './events.js';
import { upload, storeUpload } from '../utils/upload.js';

const router = Router();

// Venues + bookings
router.get('/venues', optionalAuth, asyncHandler(async (req, res) => {
  const venues = await Venue.find().sort({ name: 1 }).lean();
  res.json(venues.map((v) => ({ ...v, id: v._id })));
}));
router.post('/venues', requireAuth, requireRole('admin', 'faculty'), asyncHandler(async (req, res) => {
  const data = pick(req.body || {}, ['name', 'building', 'location', 'capacity', 'facilities', 'description']);
  if (!data.name) throw new ApiError(400, 'Venue name is required');
  if (await Venue.exists({ name: data.name })) throw new ApiError(409, 'Venue already exists');
  const venue = await Venue.create(data);
  res.status(201).json({ ...venue.toObject(), id: venue._id });
}));
const overlapFilter = (venueId, startAt, endAt, statuses) => ({
  venue: venueId, status: { $in: statuses }, startAt: { $lt: endAt }, endAt: { $gt: startAt },
});
router.get('/venue-bookings', requireAuth, asyncHandler(async (req, res) => {
  const filter = ['admin', 'faculty'].includes(req.user.role) ? {} : { bookedBy: req.user._id };
  if (req.query.venueId && isId(req.query.venueId)) filter.venue = req.query.venueId;
  const rows = await VenueBooking.find(filter).populate('venue', 'name building capacity')
    .populate('bookedBy', 'name role department avatarUrl').populate('event', 'title').sort({ startAt: 1 }).limit(200);
  res.json(rows.map((b) => {
    const o = b.toObject(); o.id = o._id;
    if (o.bookedBy?.name) o.bookedBy = sanitizeUser(b.bookedBy, req.user);
    return o;
  }));
}));
router.post('/venue-bookings', requireAuth, asyncHandler(async (req, res) => {
  const { venue, venueId, event, eventId, title, purpose, startAt, endAt, startDate, endDate } = req.body || {};
  const venueRef = venue || venueId;
  const start = new Date(startAt || startDate); const end = new Date(endAt || endDate);
  if (!isId(venueRef) || !title || isNaN(start) || isNaN(end)) throw new ApiError(400, 'venueId, title, startAt and endAt are required');
  if (end <= start) throw new ApiError(400, 'endAt must be after startAt');
  if (!(await Venue.exists({ _id: venueRef }))) throw new ApiError(404, 'Venue not found');
  const clash = await VenueBooking.findOne(overlapFilter(venueRef, start, end, ['approved', 'pending']));
  if (clash) throw new ApiError(409, 'Venue is already booked for an overlapping time');
  const booking = await VenueBooking.create({
    venue: venueRef, bookedBy: req.user._id, title, purpose, startAt: start, endAt: end,
    event: isId(event || eventId) ? (event || eventId) : undefined,
    status: ['admin', 'faculty'].includes(req.user.role) ? 'approved' : 'pending',
  });
  await booking.populate('venue', 'name building capacity');
  res.status(201).json({ ...booking.toObject(), id: booking._id });
}));
router.patch('/venue-bookings/:id/status', requireAuth, requireRole('faculty', 'admin'), asyncHandler(async (req, res) => {
  const booking = await VenueBooking.findById(req.params.id);
  if (!booking) throw new ApiError(404, 'Booking not found');
  const status = req.body?.status;
  if (!['approved', 'rejected', 'cancelled', 'pending'].includes(status)) throw new ApiError(400, 'Invalid status');
  if (status === 'approved') {
    const clash = await VenueBooking.findOne({ ...overlapFilter(booking.venue, booking.startAt, booking.endAt, ['approved']), _id: { $ne: booking._id } });
    if (clash) throw new ApiError(409, 'Venue is already booked for an overlapping time');
  }
  booking.status = status;
  await booking.save();
  await notify(req.app, booking.bookedBy, { title: 'Venue booking updated', type: 'venue', message: `Booking "${booking.title}" is now ${status}.` });
  res.json({ ...booking.toObject(), id: booking._id });
}));

// Event media
router.get('/events/:id/media', optionalAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req);
  const rows = await EventMedia.find({ event: event._id }).populate('uploader', 'name role department avatarUrl').sort({ createdAt: -1 });
  res.json(rows.map((m) => {
    const o = m.toObject(); o.id = o._id;
    if (o.uploader?.name) o.uploader = sanitizeUser(m.uploader, req.user);
    return o;
  }));
}));
router.post('/events/:id/media', requireAuth, upload.any(), asyncHandler(async (req, res) => {
  const event = await loadEvent(req);
  req.file = req.file || req.files?.[0];
  let url = req.body?.url;
  if (req.file) url = await storeUpload(req.file, 'media');
  if (!url) throw new ApiError(400, 'Media file (field: media) or url is required');
  const type = req.body?.type || (req.file?.mimetype?.startsWith('video') ? 'video' : 'image');
  const media = await EventMedia.create({ event: event._id, uploader: req.user._id, url, type, caption: req.body?.caption, title: req.body?.title });
  res.status(201).json({ ...media.toObject(), id: media._id });
}));

// Demo payments
const serializePayment = (p, viewer) => {
  const o = p.toObject ? p.toObject() : { ...p };
  o.id = o._id;
  if (o.user?.name) o.user = sanitizeUser(p.user, viewer);
  if (o.event?.title) o.event = { id: o.event._id, _id: o.event._id, title: o.event.title, startDate: o.event.startDate, venue: o.event.venue };
  return o;
};
router.post('/registrations/:id/payments/demo', requireAuth, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(404, 'Registration not found');
  const reg = await Registration.findById(req.params.id).populate('event');
  if (!reg) throw new ApiError(404, 'Registration not found');
  if (reg.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') throw new ApiError(403, 'You can only pay for your own registration');
  const upiId = req.body?.upiId;
  if (!upiId || !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upiId)) throw new ApiError(400, 'A valid demo UPI id (e.g. name@upi) is required');
  if (reg.status === 'cancelled' || reg.status === 'rejected') throw new ApiError(400, 'Cannot pay for a cancelled/rejected registration');
  const existing = await Payment.findOne({ registration: reg._id, status: 'success' });
  if (existing) return res.json({ message: 'Already paid (demo)', payment: serializePayment(existing, req.user) });
  const amount = reg.event?.fee || 0;
  const payment = await Payment.create({
    registration: reg._id, user: reg.user, event: reg.event._id, amount,
    method: 'demo-upi', upiId, status: 'success', isDemo: true,
    transactionId: `DEMO-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
    receiptNumber: `RCPT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
  });
  reg.paymentStatus = 'paid';
  await reg.save();
  await notify(req.app, reg.user, { title: 'Demo payment successful', type: 'payment', event: reg.event._id, message: `Demo UPI payment of ₹${amount} for ${reg.event.title} recorded. Receipt ${payment.receiptNumber}.` });
  res.status(201).json({ message: 'Demo payment successful (no real money moved)', payment: serializePayment(payment, req.user) });
}));
router.get('/me/payments', requireAuth, asyncHandler(async (req, res) => {
  const rows = await Payment.find({ user: req.user._id }).populate('event', 'title startDate venue').sort({ createdAt: -1 });
  res.json(rows.map((p) => serializePayment(p, req.user)));
}));
async function loadPayment(req) {
  if (!isId(req.params.id)) throw new ApiError(404, 'Payment not found');
  const payment = await Payment.findById(req.params.id).populate('event').populate('user', 'name email');
  if (!payment) throw new ApiError(404, 'Payment not found');
  return payment;
}
router.get('/payments/:id/receipt.pdf', requireAuth, asyncHandler(async (req, res) => {
  const payment = await loadPayment(req);
  const ownerId = (payment.user?._id || payment.user)?.toString();
  if (ownerId !== req.user._id.toString() && req.user.role !== 'admin') throw new ApiError(403, 'You cannot access this receipt');
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="receipt-${payment.receiptNumber}.pdf"`);
  doc.pipe(res);
  doc.fontSize(24).text('CampusConnect', { align: 'center' });
  doc.moveDown().fontSize(16).text('Demo Payment Receipt', { align: 'center' });
  doc.fontSize(11).text('(Demo transaction — no real money was moved)', { align: 'center' });
  doc.moveDown(2).fontSize(13);
  doc.text(`Receipt No: ${payment.receiptNumber}`);
  doc.text(`Transaction ID: ${payment.transactionId}`);
  doc.text(`Event: ${payment.event?.title || ''}`);
  doc.text(`Paid by: ${payment.user?.name || ''}`);
  doc.text(`Method: Demo UPI (${payment.upiId || ''})`);
  doc.text(`Amount: Rs. ${payment.amount}`);
  doc.text(`Status: ${payment.status}`);
  doc.text(`Date: ${new Date(payment.createdAt).toLocaleString('en-IN')}`);
  doc.end();
}));
router.post('/payments/:id/refund', requireAuth, asyncHandler(async (req, res) => {
  const payment = await loadPayment(req);
  const organizerId = payment.event?.organizer?.toString();
  if (!['admin', 'faculty'].includes(req.user.role) && organizerId !== req.user._id.toString()) {
    throw new ApiError(403, 'Only staff can refund payments');
  }
  if (payment.status === 'refunded') throw new ApiError(409, 'Payment already refunded');
  payment.status = 'refunded';
  await payment.save();
  await Registration.findByIdAndUpdate(payment.registration, { paymentStatus: 'refunded' });
  await notify(req.app, payment.user?._id || payment.user, { title: 'Demo payment refunded', type: 'payment', message: `Receipt ${payment.receiptNumber} was refunded (demo).` });
  res.json({ message: 'Demo payment refunded', payment: serializePayment(payment, req.user) });
}));

// Budget
router.get('/events/:id/budget', requireAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req, { manage: 'moderate' });
  const items = await BudgetItem.find({ event: event._id }).sort({ createdAt: -1 }).lean();
  const totals = { income: 0, expense: 0, sponsor: 0 };
  items.forEach((i) => { totals[i.type] = (totals[i.type] || 0) + i.amount; });
  res.json({ items: items.map((i) => ({ ...i, id: i._id })), totals, balance: totals.income + totals.sponsor - totals.expense });
}));
router.post('/events/:id/budget', requireAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req, { manage: 'moderate' });
  const data = pick(req.body || {}, ['type', 'title', 'category', 'amount', 'description', 'sponsorName', 'date']);
  if (!['income', 'expense', 'sponsor'].includes(data.type) || !data.title || data.amount === undefined) {
    throw new ApiError(400, 'type (income/expense/sponsor), title and amount are required');
  }
  const item = await BudgetItem.create({ ...data, event: event._id, createdBy: req.user._id });
  res.status(201).json({ ...item.toObject(), id: item._id });
}));
async function loadBudgetItem(req) {
  const item = await BudgetItem.findById(req.params.id);
  if (!item) throw new ApiError(404, 'Budget item not found');
  req.params.id = item.event.toString();
  await loadEvent(req, { manage: 'moderate' });
  return item;
}
router.patch('/budget/:id', requireAuth, asyncHandler(async (req, res) => {
  const item = await loadBudgetItem(req);
  Object.assign(item, pick(req.body || {}, ['type', 'title', 'category', 'amount', 'description', 'sponsorName', 'date']));
  await item.save();
  res.json({ ...item.toObject(), id: item._id });
}));
router.delete('/budget/:id', requireAuth, asyncHandler(async (req, res) => {
  const item = await loadBudgetItem(req);
  await item.deleteOne();
  res.json({ message: 'Budget item deleted' });
}));

// Polls
const serializePoll = async (poll, viewer) => {
  const o = poll.toObject ? poll.toObject() : { ...poll };
  o.id = o._id;
  o.totalVotes = (o.options || []).reduce((s, x) => s + (x.votes || 0), 0);
  if (o.createdBy?.name) o.createdBy = sanitizeUser(poll.createdBy, viewer);
  o.userVote = viewer ? (await PollVote.findOne({ poll: o._id, user: viewer._id }))?.optionIndex ?? null : null;
  return o;
};
router.get('/polls', optionalAuth, asyncHandler(async (req, res) => {
  const polls = await Poll.find().populate('createdBy', 'name role department avatarUrl').sort({ createdAt: -1 }).limit(50);
  res.json(await Promise.all(polls.map((p) => serializePoll(p, req.user))));
}));
router.post('/polls', requireAuth, asyncHandler(async (req, res) => {
  const { question, options, event, eventId, endsAt } = req.body || {};
  if (!question || !Array.isArray(options) || options.length < 2) throw new ApiError(400, 'Question and at least 2 options are required');
  const poll = await Poll.create({
    question, createdBy: req.user._id, endsAt,
    options: options.map((o) => ({ text: typeof o === 'string' ? o : o.text, votes: 0 })),
    event: isId(event || eventId) ? (event || eventId) : undefined,
  });
  res.status(201).json(await serializePoll(poll, req.user));
}));
router.post('/polls/:id/vote', requireAuth, asyncHandler(async (req, res) => {
  const poll = await Poll.findById(req.params.id);
  if (!poll) throw new ApiError(404, 'Poll not found');
  if (poll.endsAt && poll.endsAt < new Date()) throw new ApiError(400, 'Poll has ended');
  let idx = req.body?.optionIndex;
  if (idx === undefined && req.body?.option) idx = poll.options.findIndex((o) => o.text === req.body.option);
  if (idx === undefined || idx < 0 || idx >= poll.options.length) throw new ApiError(400, 'Valid optionIndex is required');
  if (await PollVote.exists({ poll: poll._id, user: req.user._id })) throw new ApiError(409, 'You have already voted in this poll');
  await PollVote.create({ poll: poll._id, user: req.user._id, optionIndex: idx });
  poll.options[idx].votes += 1;
  await poll.save();
  res.json(await serializePoll(poll, req.user));
}));

// Lost & found
const serializeLostFound = (item, viewer) => {
  const o = item.toObject ? item.toObject() : { ...item };
  o.id = o._id;
  const ownerId = (item.reporter?._id || item.reporter)?.toString();
  if (o.reporter?.name) o.reporter = sanitizeUser(item.reporter, viewer);
  if (!viewer || (viewer._id.toString() !== ownerId && viewer.role !== 'admin')) delete o.contact;
  return o;
};
router.get('/lost-found', optionalAuth, asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.type) filter.type = req.query.type;
  if (req.query.status) filter.status = req.query.status;
  const rows = await LostFound.find(filter).populate('reporter', 'name role department avatarUrl').sort({ createdAt: -1 }).limit(100);
  res.json(rows.map((r) => serializeLostFound(r, req.user)));
}));
router.post('/lost-found', requireAuth, asyncHandler(async (req, res) => {
  const data = pick(req.body || {}, ['type', 'title', 'description', 'location', 'contact', 'imageUrl', 'date']);
  if (!['lost', 'found'].includes(data.type) || !data.title) throw new ApiError(400, 'type (lost/found) and title are required');
  const item = await LostFound.create({ ...data, reporter: req.user._id });
  await item.populate('reporter', 'name role department avatarUrl');
  res.status(201).json(serializeLostFound(item, req.user));
}));
router.patch('/lost-found/:id', requireAuth, asyncHandler(async (req, res) => {
  const item = await LostFound.findById(req.params.id);
  if (!item) throw new ApiError(404, 'Item not found');
  const isOwner = item.reporter.toString() === req.user._id.toString();
  if (!isOwner && req.user.role !== 'admin') {
    if (req.body?.status !== 'claimed' || item.status !== 'open') throw new ApiError(403, 'Only the reporter or an admin can update this item');
    item.status = 'claimed'; item.claimedBy = req.user._id;
    await item.save();
    await notify(req.app, item.reporter, { title: 'Lost & found claim', type: 'lost_found', message: `${req.user.name} claimed "${item.title}".` });
    await item.populate('reporter', 'name role department avatarUrl');
    return res.json(serializeLostFound(item, req.user));
  }
  Object.assign(item, pick(req.body || {}, ['type', 'title', 'description', 'location', 'contact', 'imageUrl', 'status']));
  await item.save();
  await item.populate('reporter', 'name role department avatarUrl');
  res.json(serializeLostFound(item, req.user));
}));

export default router;
