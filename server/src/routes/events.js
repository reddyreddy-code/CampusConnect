import { Router } from 'express';
import { Event, Favorite, Department, EventCategory, Club, Registration } from '../models/index.js';
import { requireAuth, optionalAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, ApiError, pick, notify, escapeRegex, refreshEventCounts, isId } from '../utils/helpers.js';
import { serializeEvent, serializeEvents } from '../utils/serialize.js';
import { upload, storeUpload } from '../utils/upload.js';

const router = Router();
const EVENT_FIELDS = ['title', 'description', 'category', 'categoryId', 'department', 'departmentId', 'club', 'clubId', 'faculty', 'posterUrl', 'startDate', 'endDate', 'startTime', 'endTime', 'venue', 'venueId', 'registrationStart', 'registrationDeadline', 'registrationEnd', 'fee', 'capacity', 'eligibility', 'participationType', 'teamSize', 'rules', 'prizes', 'instructions', 'streamUrl', 'streamStatus', 'tags', 'results', 'winners'];

export async function loadEvent(req, { manage = false } = {}) {
  if (!isId(req.params.id)) throw new ApiError(404, 'Event not found');
  const event = await Event.findById(req.params.id).populate('organizer', 'name role department avatarUrl').populate('faculty', 'name role department avatarUrl');
  if (!event) throw new ApiError(404, 'Event not found');
  const u = req.user;
  const ownerId = (event.organizer?._id || event.organizer)?.toString();
  const facultyId = (event.faculty?._id || event.faculty)?.toString();
  const canManage = u && (u.role === 'admin' || ownerId === u._id.toString());
  const canModerate = canManage || (u && u.role === 'faculty' && (!facultyId || facultyId === u._id.toString()));
  if (manage === 'owner' && !canManage) throw new ApiError(403, 'Only the event organizer or an admin can do this');
  if (manage === 'moderate' && !canModerate) throw new ApiError(403, 'You do not have permission for this event');
  if (!manage) {
    const visible = ['approved', 'completed'].includes(event.status) || canManage || (u?.role === 'faculty');
    if (!visible) throw new ApiError(404, 'Event not found');
  }
  req.eventDoc = event; req.canManageEvent = canManage; req.canModerateEvent = canModerate;
  return event;
}

async function resolveNames(data) {
  if (data.categoryId && isId(data.categoryId)) { const c = await EventCategory.findById(data.categoryId); if (c) data.category = c.name; }
  if (data.departmentId && isId(data.departmentId)) { const d = await Department.findById(data.departmentId); if (d) data.department = d.name; }
  if (data.clubId && isId(data.clubId)) { const c = await Club.findById(data.clubId); if (c) data.club = c.name; }
  for (const f of ['categoryId', 'departmentId', 'clubId', 'venueId', 'faculty']) if (data[f] && !isId(data[f])) delete data[f];
  if (data.registrationEnd && !data.registrationDeadline) data.registrationDeadline = data.registrationEnd;
  if (data.registrationDeadline && !data.registrationEnd) data.registrationEnd = data.registrationDeadline;
  return data;
}

router.get('/events/recommendations/me', requireAuth, asyncHandler(async (req, res) => {
  const [favIds, regIds] = await Promise.all([
    Favorite.find({ user: req.user._id }).distinct('event'),
    Registration.find({ user: req.user._id }).distinct('event'),
  ]);
  const seen = await Event.find({ _id: { $in: [...favIds, ...regIds] } }).select('category department tags').lean();
  const cats = new Set([...seen.map((e) => e.category), ...(req.user.interests || [])]);
  const events = await Event.find({ status: 'approved', startDate: { $gte: new Date(Date.now() - 864e5) } })
    .populate('organizer', 'name role department avatarUrl').sort({ startDate: 1 }).limit(50);
  const scored = events.map((e) => ({
    e, score: (cats.has(e.category) ? 3 : 0) + (e.department === req.user.department ? 2 : 0) +
      (e.tags || []).filter((t) => (req.user.interests || []).includes(t)).length + Math.min(2, (e.registrationsCount || 0) / 20),
  })).sort((a, b) => b.score - a.score).slice(0, 10).map((x) => x.e);
  res.json(await serializeEvents(scored, req.user));
}));

router.get('/events', optionalAuth, asyncHandler(async (req, res) => {
  const { search, q, category, department, club, status, date, from, to, sort } = req.query;
  const u = req.user;
  let visibility;
  if (u?.role === 'admin') visibility = {};
  else if (u?.role === 'faculty') visibility = { status: { $in: ['approved', 'completed', 'pending'] } };
  else if (u?.role === 'organizer') visibility = { $or: [{ status: { $in: ['approved', 'completed'] } }, { organizer: u._id }] };
  else visibility = { status: { $in: ['approved', 'completed'] } };
  const filter = { ...visibility };
  if (status) {
    // Intersect requested status with visibility rules above.
    if (u?.role === 'admin') filter.status = status;
    else if (u?.role === 'organizer' && !['approved', 'completed'].includes(status)) { delete filter.$or; filter.organizer = u._id; filter.status = status; }
    else if (['approved', 'completed', 'pending'].includes(status) && (u?.role === 'faculty' || status !== 'pending')) filter.status = status;
    else filter.status = '__none__';
    if (filter.$or && filter.status) { /* organizer + approved: keep $or, status narrows via $and */ filter.$and = [{ status: filter.status }]; delete filter.status; }
  }
  const term = search || q;
  if (term) {
    const rx = new RegExp(escapeRegex(term), 'i');
    const searchOr = [{ title: rx }, { description: rx }, { category: rx }, { department: rx }, { club: rx }, { venue: rx }, { tags: rx }];
    filter.$and = [...(filter.$and || []), { $or: searchOr }];
  }
  if (category) filter.category = new RegExp(`^${escapeRegex(category)}$`, 'i');
  if (department) filter.department = new RegExp(`^${escapeRegex(department)}$`, 'i');
  if (club) filter.club = new RegExp(`^${escapeRegex(club)}$`, 'i');
  if (date) { const d = new Date(date); const next = new Date(d); next.setDate(next.getDate() + 1); filter.startDate = { $gte: d, $lt: next }; }
  if (from || to) filter.startDate = { ...(from ? { $gte: new Date(from) } : {}), ...(to ? { $lte: new Date(to) } : {}) };
  const sortMap = { date: { startDate: 1 }, '-date': { startDate: -1 }, popular: { registrationsCount: -1, startDate: 1 }, newest: { createdAt: -1 }, created: { createdAt: -1 } };
  const events = await Event.find(filter).populate('organizer', 'name role department avatarUrl')
    .populate('faculty', 'name role department avatarUrl').sort(sortMap[sort] || { startDate: 1 }).limit(200);
  res.json(await serializeEvents(events, u));
}));

router.get('/events/:id', optionalAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req);
  res.json(await serializeEvent(event, req.user));
}));

router.post('/events', requireAuth, requireRole('organizer', 'admin'), asyncHandler(async (req, res) => {
  const data = await resolveNames(pick(req.body || {}, EVENT_FIELDS));
  if (!data.title || !data.description || !data.startDate || !data.venue) throw new ApiError(400, 'Title, description, startDate and venue are required');
  if (data.capacity !== undefined && Number(data.capacity) < 1) throw new ApiError(400, 'Capacity must be at least 1');
  const requested = req.body.status;
  const status = req.user.role === 'admin' ? (requested || 'approved') : (requested === 'draft' ? 'draft' : 'pending');
  const event = await Event.create({ ...data, organizer: req.user._id, status, endDate: data.endDate || data.startDate });
  await event.populate('organizer', 'name role department avatarUrl');
  res.status(201).json(await serializeEvent(event, req.user));
}));

router.patch('/events/:id', requireAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req, { manage: 'owner' });
  const data = await resolveNames(pick(req.body || {}, EVENT_FIELDS));
  if (req.body.status && (req.user.role === 'admin' || req.body.status === 'cancelled')) data.status = req.body.status;
  Object.assign(event, data);
  await event.save();
  await refreshEventCounts(req.app, event._id);
  res.json(await serializeEvent(event, req.user));
}));

router.delete('/events/:id', requireAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req, { manage: 'owner' });
  await Registration.deleteMany({ event: event._id });
  await Favorite.deleteMany({ event: event._id });
  await event.deleteOne();
  res.json({ message: 'Event deleted' });
}));

router.post('/events/:id/approve', requireAuth, requireRole('faculty', 'admin'), asyncHandler(async (req, res) => {
  const event = await loadEvent(req);
  const decision = req.body?.status === 'rejected' ? 'rejected' : 'approved';
  event.status = decision;
  if (req.user.role === 'faculty' && !event.faculty) event.faculty = req.user._id;
  await event.save();
  const organizerId = (event.organizer?._id || event.organizer);
  await notify(req.app, organizerId, {
    title: `Event ${decision}`, type: 'event', event: event._id,
    message: `Your event "${event.title}" was ${decision}.`, link: `/events/${event._id}`,
  });
  res.json(await serializeEvent(event, req.user));
}));

router.post('/events/:id/poster', requireAuth, upload.any(), asyncHandler(async (req, res) => {
  const event = await loadEvent(req, { manage: 'owner' });
  req.file = req.file || req.files?.[0];
  if (!req.file) throw new ApiError(400, 'Poster file is required (field: poster)');
  const url = await storeUpload(req.file, 'posters');
  event.posterUrl = url; event.poster = url;
  await event.save();
  res.json(await serializeEvent(event, req.user));
}));

router.post('/events/:id/favorite', requireAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req);
  await Favorite.updateOne({ user: req.user._id, event: event._id }, { $setOnInsert: { user: req.user._id, event: event._id } }, { upsert: true });
  const counts = await refreshEventCounts(req.app, event._id);
  res.status(201).json({ message: 'Added to favorites', isFavorite: true, ...counts });
}));
router.delete('/events/:id/favorite', requireAuth, asyncHandler(async (req, res) => {
  await Favorite.deleteOne({ user: req.user._id, event: req.params.id });
  const counts = await refreshEventCounts(req.app, req.params.id);
  res.json({ message: 'Removed from favorites', isFavorite: false, ...counts });
}));
router.get('/me/favorites', requireAuth, asyncHandler(async (req, res) => {
  const favs = await Favorite.find({ user: req.user._id }).populate({
    path: 'event', populate: { path: 'organizer', select: 'name role department avatarUrl' },
  }).sort({ createdAt: -1 });
  res.json(await serializeEvents(favs.map((f) => f.event).filter(Boolean), req.user));
}));

export default router;
