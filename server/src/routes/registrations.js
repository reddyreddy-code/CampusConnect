import { Router } from 'express';
import QRCode from 'qrcode';
import ExcelJS from 'exceljs';
import { Event, Registration, Attendance } from '../models/index.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';
import { asyncHandler, ApiError, notify, refreshEventCounts, promoteWaitlist, uniqueRegistrationCode, sendCsv, awardPoints, ACTIVE_REG_STATUSES, isId } from '../utils/helpers.js';
import { serializeRegistration } from '../utils/serialize.js';
import { loadEvent } from './events.js';

const router = Router();

router.post('/events/:id/register', requireAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req);
  if (event.status !== 'approved') throw new ApiError(400, 'Registration is open only for approved events');
  const deadline = event.registrationDeadline || event.registrationEnd || event.startDate;
  if (deadline && new Date(deadline) < new Date()) throw new ApiError(400, 'Registration deadline has passed');
  const existing = await Registration.findOne({ event: event._id, user: req.user._id, status: { $nin: ['cancelled', 'rejected'] } });
  if (existing) throw new ApiError(409, 'You are already registered for this event');
  const { teamName, members } = req.body || {};
  if (members !== undefined && !Array.isArray(members)) throw new ApiError(400, 'members must be an array');
  const active = await Registration.countDocuments({ event: event._id, status: { $in: ACTIVE_REG_STATUSES } });
  const status = active >= event.capacity ? 'waitlisted' : 'confirmed';
  const code = await uniqueRegistrationCode();
  const qrCode = await QRCode.toDataURL(JSON.stringify({ eventId: event._id.toString(), code }));
  const reg = await Registration.create({
    event: event._id, user: req.user._id, teamName: teamName || '', members: members || [],
    code, qrCode, status, paymentStatus: event.fee > 0 ? 'unpaid' : 'free',
  });
  await refreshEventCounts(req.app, event._id);
  if (status === 'confirmed') await awardPoints(req.user._id, 10);
  await notify(req.app, req.user._id, {
    title: status === 'waitlisted' ? 'Added to waitlist' : 'Registration confirmed', type: 'registration', event: event._id,
    message: `${event.title}: your registration code is ${code}${status === 'waitlisted' ? ' (waitlisted)' : ''}.`, link: `/events/${event._id}`,
  });
  const organizerId = event.organizer?._id || event.organizer;
  if (organizerId.toString() !== req.user._id.toString()) {
    await notify(req.app, organizerId, { title: 'New registration', type: 'registration', event: event._id, message: `${req.user.name} registered for ${event.title}.`, link: `/events/${event._id}` });
  }
  const populated = await Registration.findById(reg._id).populate('event').populate('user', 'name email usn department year role');
  res.status(201).json(serializeRegistration(populated, req.user));
}));

router.get('/me/registrations', requireAuth, asyncHandler(async (req, res) => {
  const regs = await Registration.find({ user: req.user._id }).populate('event').sort({ createdAt: -1 });
  res.json(regs.map((r) => serializeRegistration(r, req.user)));
}));

router.delete('/registrations/:id', requireAuth, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(404, 'Registration not found');
  const reg = await Registration.findById(req.params.id);
  if (!reg) throw new ApiError(404, 'Registration not found');
  if (reg.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') throw new ApiError(403, 'You can only cancel your own registration');
  const wasActive = ACTIVE_REG_STATUSES.includes(reg.status);
  reg.status = 'cancelled';
  await reg.save();
  const event = await Event.findById(reg.event);
  let promoted = null;
  if (event && wasActive) promoted = await promoteWaitlist(req.app, event);
  if (event) await refreshEventCounts(req.app, event._id);
  await notify(req.app, reg.user, { title: 'Registration cancelled', type: 'registration', event: reg.event, message: `Your registration ${reg.code} was cancelled.` });
  res.json({ message: 'Registration cancelled', registration: serializeRegistration(reg, req.user), promoted: promoted ? { id: promoted._id, code: promoted.code, status: promoted.status } : null });
}));

async function participantRows(req) {
  const event = await loadEvent(req, { manage: 'moderate' });
  const regs = await Registration.find({ event: event._id, status: { $ne: 'cancelled' } })
    .populate('user', 'name email usn department year role phone').sort({ createdAt: 1 });
  return { event, regs };
}

router.get('/events/:id/registrations', requireAuth, asyncHandler(async (req, res) => {
  const { regs } = await participantRows(req);
  // Organizer/faculty participant view: name/email/USN/department/year/status/attendance — never phone.
  res.json(regs.map((r) => serializeRegistration(r, req.user, req.user.role === 'admin' ? 'admin' : 'participant')));
}));

router.patch('/registrations/:id/status', requireAuth, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(404, 'Registration not found');
  const reg = await Registration.findById(req.params.id);
  if (!reg) throw new ApiError(404, 'Registration not found');
  req.params.id = reg.event.toString();
  const event = await loadEvent(req, { manage: 'moderate' });
  const wanted = req.body?.status;
  const map = { approve: 'confirmed', approved: 'confirmed', confirmed: 'confirmed', reject: 'rejected', rejected: 'rejected', waitlisted: 'waitlisted', pending: 'pending' };
  if (!map[wanted]) throw new ApiError(400, 'Status must be approved, confirmed, rejected, waitlisted or pending');
  const wasActive = ACTIVE_REG_STATUSES.includes(reg.status);
  if (map[wanted] === 'confirmed' && !wasActive) {
    const active = await Registration.countDocuments({ event: event._id, status: { $in: ACTIVE_REG_STATUSES } });
    if (active >= event.capacity) throw new ApiError(409, 'Event is at full capacity');
  }
  reg.status = map[wanted];
  await reg.save();
  if (wasActive && !ACTIVE_REG_STATUSES.includes(reg.status)) await promoteWaitlist(req.app, event);
  await refreshEventCounts(req.app, event._id);
  await notify(req.app, reg.user, { title: 'Registration updated', type: 'registration', event: event._id, message: `Your registration for ${event.title} is now ${reg.status}.` });
  const populated = await Registration.findById(reg._id).populate('user', 'name email usn department year role').populate('event');
  res.json(serializeRegistration(populated, req.user, 'participant'));
}));

const participantCsvRows = (regs) => regs.map((r) => ({
  code: r.code, name: r.user?.name || '', email: r.user?.email || '', usn: r.user?.usn || '',
  department: r.user?.department || '', year: r.user?.year ?? '', teamName: r.teamName || '',
  status: r.status, paymentStatus: r.paymentStatus, attended: r.attended ? 'yes' : 'no',
  registeredAt: r.createdAt?.toISOString?.() || '',
}));
const PARTICIPANT_HEADERS = ['code', 'name', 'email', 'usn', 'department', 'year', 'teamName', 'status', 'paymentStatus', 'attended', 'registeredAt'];

router.get('/events/:id/participants.csv', requireAuth, asyncHandler(async (req, res) => {
  const { event, regs } = await participantRows(req);
  sendCsv(res, `${event.title.replace(/\W+/g, '-')}-participants.csv`, PARTICIPANT_HEADERS, participantCsvRows(regs));
}));
router.get('/events/:id/participants.xlsx', requireAuth, asyncHandler(async (req, res) => {
  const { event, regs } = await participantRows(req);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Participants');
  ws.columns = PARTICIPANT_HEADERS.map((h) => ({ header: h, key: h, width: 18 }));
  participantCsvRows(regs).forEach((r) => ws.addRow(r));
  const buffer = await wb.xlsx.writeBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${event.title.replace(/\W+/g, '-')}-participants.xlsx"`);
  res.send(Buffer.from(buffer));
}));

router.post('/attendance/scan', requireAuth, asyncHandler(async (req, res) => {
  const { eventId, code } = req.body || {};
  if (!eventId || !code) throw new ApiError(400, 'eventId and code are required');
  req.params.id = eventId;
  const event = await loadEvent(req, { manage: 'moderate' });
  const reg = await Registration.findOne({ code: String(code).trim().toUpperCase() }).populate('user', 'name email usn department year role');
  if (!reg) throw new ApiError(404, 'Registration code not found');
  if (reg.event.toString() !== event._id.toString()) throw new ApiError(400, 'This code belongs to a different event');
  if (!ACTIVE_REG_STATUSES.includes(reg.status)) throw new ApiError(400, `Registration is ${reg.status} and cannot check in`);
  if (reg.attended || await Attendance.exists({ registration: reg._id })) throw new ApiError(409, 'Attendance already marked for this registration');
  const attendance = await Attendance.create({ event: event._id, registration: reg._id, user: reg.user._id || reg.user, code: reg.code, scannedBy: req.user._id, scannedAt: new Date() });
  reg.attended = true; reg.attendedAt = new Date();
  await reg.save();
  await awardPoints(reg.user._id || reg.user, 20);
  await notify(req.app, reg.user._id || reg.user, { title: 'Attendance marked', type: 'attendance', event: event._id, message: `You checked in to ${event.title}.` });
  res.status(201).json({ message: 'Attendance marked', attendance, registration: serializeRegistration(reg, req.user, 'participant') });
}));

router.get('/events/:id/attendance', requireAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req, { manage: 'moderate' });
  const rows = await Attendance.find({ event: event._id }).populate('user', 'name email usn department year role').sort({ scannedAt: 1 });
  res.json(rows.map((a) => {
    const o = a.toObject();
    o.id = o._id;
    if (o.user?.name) { const { phone, ...rest } = o.user; o.user = req.user.role === 'admin' ? o.user : rest; }
    return o;
  }));
}));
router.get('/events/:id/attendance.csv', requireAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req, { manage: 'moderate' });
  const rows = await Attendance.find({ event: event._id }).populate('user', 'name email usn department year').sort({ scannedAt: 1 });
  sendCsv(res, `${event.title.replace(/\W+/g, '-')}-attendance.csv`,
    ['code', 'name', 'email', 'usn', 'department', 'year', 'scannedAt'],
    rows.map((a) => ({ code: a.code, name: a.user?.name || '', email: a.user?.email || '', usn: a.user?.usn || '', department: a.user?.department || '', year: a.user?.year ?? '', scannedAt: a.scannedAt?.toISOString?.() || '' })));
}));

export default router;
