import { Router } from 'express';
import { User, Session, LoginActivity, Event, Registration, Department, Club, EventCategory, Payment, Attendance } from '../models/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, ApiError, sanitizeUser, sendCsv, pick, escapeRegex, isId } from '../utils/helpers.js';
import { serializeRegistration } from '../utils/serialize.js';

const router = Router();
router.use('/admin', requireAuth, requireRole('admin'));

router.get('/admin/overview', asyncHandler(async (req, res) => {
  const [users, students, organizers, faculty, pendingUsers, events, approvedEvents, pendingEvents, registrations, attendance, payments, clubs, departments] = await Promise.all([
    User.countDocuments(), User.countDocuments({ role: 'student' }), User.countDocuments({ role: 'organizer' }),
    User.countDocuments({ role: 'faculty' }), User.countDocuments({ status: 'pending' }),
    Event.countDocuments(), Event.countDocuments({ status: 'approved' }), Event.countDocuments({ status: 'pending' }),
    Registration.countDocuments({ status: { $ne: 'cancelled' } }), Attendance.countDocuments(),
    Payment.find({ status: 'success' }).select('amount').lean(),
    Club.countDocuments(), Department.countDocuments(),
  ]);
  const revenue = payments.reduce((s, p) => s + (p.amount || 0), 0);
  const liveSessions = await Session.countDocuments({ revokedAt: null, expiresAt: { $gt: new Date() }, lastSeenAt: { $gt: new Date(Date.now() - 5 * 60 * 1000) } });
  res.json({ users, students, organizers, faculty, pendingUsers, events, approvedEvents, pendingEvents, registrations, attendance, payments: payments.length, revenue, demoRevenue: revenue, clubs, departments, liveUsers: liveSessions });
}));

router.get('/admin/users', asyncHandler(async (req, res) => {
  const { role, status, search } = req.query;
  const filter = {};
  if (role) filter.role = role;
  if (status) filter.status = status;
  if (search) { const rx = new RegExp(escapeRegex(search), 'i'); filter.$or = [{ name: rx }, { email: rx }, { usn: rx }, { department: rx }]; }
  const users = await User.find(filter).sort({ createdAt: -1 }).limit(500);
  res.json(users.map((u) => sanitizeUser(u, req.user)));
}));

router.patch('/admin/users/:id', asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(404, 'User not found');
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  const updates = pick(req.body || {}, ['name', 'role', 'status', 'department', 'year', 'usn', 'phone', 'bio', 'points', 'badges']);
  if (updates.role && !['student', 'organizer', 'faculty', 'admin'].includes(updates.role)) throw new ApiError(400, 'Invalid role');
  if (updates.status && !['active', 'pending', 'suspended', 'rejected'].includes(updates.status)) throw new ApiError(400, 'Invalid status');
  Object.assign(user, updates);
  await user.save();
  if (updates.status && updates.status !== 'active') await Session.updateMany({ user: user._id, revokedAt: null }, { revokedAt: new Date() });
  res.json(sanitizeUser(user, req.user));
}));

router.delete('/admin/users/:id', asyncHandler(async (req, res) => {
  if (req.params.id === req.user._id.toString()) throw new ApiError(400, 'You cannot delete your own admin account');
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  await Session.deleteMany({ user: user._id });
  res.json({ message: 'User deleted' });
}));

router.get('/admin/live-users', asyncHandler(async (req, res) => {
  const sessions = await Session.find({ revokedAt: null, expiresAt: { $gt: new Date() } })
    .populate('user').sort({ lastSeenAt: -1 }).limit(200);
  const byUser = new Map();
  for (const s of sessions) {
    if (!s.user) continue;
    const key = s.user._id.toString();
    if (!byUser.has(key)) {
      const lastSeenAt = s.user.lastSeenAt && s.user.lastSeenAt > s.lastSeenAt ? s.user.lastSeenAt : s.lastSeenAt;
      byUser.set(key, {
        user: sanitizeUser(s.user, req.user), sessionId: s.jti, ip: s.ip, userAgent: s.userAgent,
        lastSeenAt, online: Date.now() - new Date(lastSeenAt).getTime() < 5 * 60 * 1000, loginAt: s.createdAt,
      });
    }
  }
  res.json([...byUser.values()]);
}));

router.get('/admin/login-history', asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.userId && isId(req.query.userId)) filter.user = req.query.userId;
  const rows = await LoginActivity.find(filter).populate('user').sort({ createdAt: -1 }).limit(300);
  res.json(rows.map((r) => {
    const o = r.toObject(); o.id = o._id;
    if (o.user?.name) o.user = sanitizeUser(r.user, req.user);
    return o;
  }));
}));

router.get('/admin/events/:id/participants', asyncHandler(async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) throw new ApiError(404, 'Event not found');
  const regs = await Registration.find({ event: event._id }).populate('user').populate('event').sort({ createdAt: 1 });
  res.json(regs.map((r) => serializeRegistration(r, req.user, 'admin')));
}));

function crud(path, Model, fields, label) {
  router.get(`/admin/${path}`, asyncHandler(async (req, res) => {
    res.json(await Model.find().sort({ name: 1 }).lean());
  }));
  router.post(`/admin/${path}`, asyncHandler(async (req, res) => {
    const data = pick(req.body || {}, fields);
    if (!data.name) throw new ApiError(400, 'Name is required');
    if (await Model.exists({ name: data.name })) throw new ApiError(409, `${label} already exists`);
    res.status(201).json(await Model.create(data));
  }));
  router.patch(`/admin/${path}/:id`, asyncHandler(async (req, res) => {
    const doc = await Model.findByIdAndUpdate(req.params.id, pick(req.body || {}, fields), { new: true, runValidators: true });
    if (!doc) throw new ApiError(404, `${label} not found`);
    res.json(doc);
  }));
  router.delete(`/admin/${path}/:id`, asyncHandler(async (req, res) => {
    const doc = await Model.findByIdAndDelete(req.params.id);
    if (!doc) throw new ApiError(404, `${label} not found`);
    res.json({ message: `${label} deleted` });
  }));
}
crud('departments', Department, ['name', 'code', 'description'], 'Department');
crud('clubs', Club, ['name', 'slug', 'description', 'department', 'departmentId', 'logoUrl', 'coverUrl', 'facultyAdvisor', 'president', 'category'], 'Club');
crud('categories', EventCategory, ['name', 'slug', 'description', 'icon', 'color'], 'Category');

router.get('/admin/payments', asyncHandler(async (req, res) => {
  const rows = await Payment.find().populate('user').populate('event', 'title').sort({ createdAt: -1 }).limit(500);
  res.json(rows.map((p) => { const o = p.toObject(); o.id = o._id; if (o.user?.name) o.user = sanitizeUser(p.user, req.user); return o; }));
}));

router.get('/admin/reports/:type', asyncHandler(async (req, res) => {
  const type = req.params.type.replace(/\.csv$/i, '');
  const reports = {
    users: async () => {
      const rows = await User.find().sort({ createdAt: 1 }).lean();
      return [['name', 'email', 'role', 'status', 'department', 'year', 'usn', 'phone', 'points'],
        rows.map((u) => ({ ...u, points: u.points || 0 }))];
    },
    events: async () => {
      const rows = await Event.find().populate('organizer', 'name email').sort({ startDate: 1 }).lean();
      return [['title', 'category', 'department', 'club', 'organizer', 'venue', 'startDate', 'fee', 'capacity', 'registrationsCount', 'status'],
        rows.map((e) => ({ ...e, organizer: e.organizer?.name || '', startDate: e.startDate?.toISOString?.() }))];
    },
    registrations: async () => {
      const rows = await Registration.find().populate('user', 'name email usn').populate('event', 'title').sort({ createdAt: 1 }).lean();
      return [['code', 'event', 'name', 'email', 'usn', 'teamName', 'status', 'paymentStatus', 'attended'],
        rows.map((r) => ({ code: r.code, event: r.event?.title || '', name: r.user?.name || '', email: r.user?.email || '', usn: r.user?.usn || '', teamName: r.teamName, status: r.status, paymentStatus: r.paymentStatus, attended: r.attended }))];
    },
    attendance: async () => {
      const rows = await Attendance.find().populate('user', 'name email usn').populate('event', 'title').sort({ scannedAt: 1 }).lean();
      return [['code', 'event', 'name', 'email', 'usn', 'scannedAt'],
        rows.map((a) => ({ code: a.code, event: a.event?.title || '', name: a.user?.name || '', email: a.user?.email || '', usn: a.user?.usn || '', scannedAt: a.scannedAt?.toISOString?.() }))];
    },
    payments: async () => {
      const rows = await Payment.find().populate('user', 'name email').populate('event', 'title').sort({ createdAt: 1 }).lean();
      return [['receiptNumber', 'transactionId', 'event', 'name', 'email', 'amount', 'method', 'status', 'isDemo'],
        rows.map((p) => ({ ...p, event: p.event?.title || '', name: p.user?.name || '', email: p.user?.email || '' }))];
    },
  };
  if (!reports[type]) throw new ApiError(404, 'Report type must be users, events, registrations, attendance or payments');
  const [headers, rows] = await reports[type]();
  sendCsv(res, `${type}-report.csv`, headers, rows);
}));

export default router;
