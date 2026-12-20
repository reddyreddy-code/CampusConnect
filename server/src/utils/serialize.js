import { Favorite, Registration } from '../models/index.js';
import { sanitizeUser, idOf, ACTIVE_REG_STATUSES } from './helpers.js';

export async function serializeEvent(event, viewer = null) {
  if (!event) return null;
  const e = event.toObject ? event.toObject() : { ...event };
  const organizer = e.organizer && typeof e.organizer === 'object' && e.organizer.name
    ? sanitizeUser(e.organizer, viewer) // public view unless self/admin
    : e.organizer;
  const faculty = e.faculty && typeof e.faculty === 'object' && e.faculty.name
    ? sanitizeUser(e.faculty, viewer) : e.faculty;
  let isFavorite = false; let myRegistration = null;
  if (viewer) {
    isFavorite = !!(await Favorite.exists({ user: viewer._id, event: e._id }));
    const reg = await Registration.findOne({ user: viewer._id, event: e._id, status: { $ne: 'cancelled' } }).lean();
    if (reg) myRegistration = { id: idOf(reg), code: reg.code, status: reg.status, paymentStatus: reg.paymentStatus, attended: reg.attended };
  }
  const registrationsCount = e.registrationsCount ?? await Registration.countDocuments({ event: e._id, status: { $in: ACTIVE_REG_STATUSES } });
  return {
    ...e, id: idOf(e), organizer, faculty,
    poster: e.posterUrl || e.poster || null, posterUrl: e.posterUrl || e.poster || null,
    registrationDeadline: e.registrationDeadline || e.registrationEnd || null,
    registrationsCount, seatsLeft: Math.max(0, (e.capacity || 0) - registrationsCount),
    isFavorite, myRegistration,
  };
}
export const serializeEvents = async (events, viewer) => Promise.all(events.map((e) => serializeEvent(e, viewer)));

export function serializeRegistration(reg, viewer = null, context = 'own') {
  const r = reg.toObject ? reg.toObject() : { ...reg };
  const out = { ...r, id: idOf(r) };
  if (r.user && typeof r.user === 'object' && r.user.name) out.user = sanitizeUser(r.user, viewer, context);
  if (r.event && typeof r.event === 'object' && r.event.title) {
    const ev = r.event;
    out.event = { id: idOf(ev), _id: idOf(ev), title: ev.title, startDate: ev.startDate, endDate: ev.endDate, venue: ev.venue, category: ev.category, fee: ev.fee, posterUrl: ev.posterUrl || null, status: ev.status, streamUrl: ev.streamUrl || null, streamStatus: ev.streamStatus };
  }
  return out;
}
