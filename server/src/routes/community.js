import { Router } from 'express';
import { Post, Club, ClubMember, ClubPost, TeamPost, TeamRequest, Event } from '../models/index.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';
import { asyncHandler, ApiError, sanitizeUser, notify, pick, isId } from '../utils/helpers.js';
import { loadEvent } from './events.js';

const router = Router();
const serializePost = (p, viewer) => {
  const o = p.toObject ? p.toObject() : { ...p };
  o.id = o._id; o.content = o.body;
  if (o.author?.name) o.author = sanitizeUser(p.author, viewer);
  return o;
};

// Event community posts
router.get('/events/:id/posts', optionalAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req);
  const filter = { event: event._id };
  if (req.query.type) filter.type = req.query.type;
  const posts = await Post.find(filter).populate('author', 'name role department avatarUrl year').sort({ createdAt: -1 }).limit(200);
  res.json(posts.map((p) => serializePost(p, req.user)));
}));
router.post('/events/:id/posts', requireAuth, asyncHandler(async (req, res) => {
  const event = await loadEvent(req);
  const { type = 'question', title, body, content, rating, parent } = req.body || {};
  const text = body || content;
  if (!text) throw new ApiError(400, 'Post body is required');
  if (!['announcement', 'question', 'feedback', 'rating', 'reply'].includes(type)) throw new ApiError(400, 'Invalid post type');
  if (type === 'announcement' && !req.canModerateEvent) throw new ApiError(403, 'Only organizers/faculty/admin can post announcements');
  if (type === 'rating' && (rating < 1 || rating > 5)) throw new ApiError(400, 'Rating must be between 1 and 5');
  const post = await Post.create({
    event: event._id, author: req.user._id, type, title, body: text, content: text,
    rating: type === 'rating' || rating ? rating : undefined,
    parent: parent && isId(parent) ? parent : undefined,
  });
  await post.populate('author', 'name role department avatarUrl year');
  res.status(201).json(serializePost(post, req.user));
}));
async function loadPostForModeration(req) {
  if (!isId(req.params.id)) throw new ApiError(404, 'Post not found');
  const post = await Post.findById(req.params.id);
  if (!post) throw new ApiError(404, 'Post not found');
  if (post.author.toString() === req.user._id.toString() || req.user.role === 'admin' || req.user.role === 'faculty') return post;
  const event = await Event.findById(post.event).select('organizer');
  if (event?.organizer?.toString() === req.user._id.toString()) return post;
  throw new ApiError(403, 'You cannot modify this post');
}
router.patch('/posts/:id', requireAuth, asyncHandler(async (req, res) => {
  const post = await loadPostForModeration(req);
  const updates = pick(req.body || {}, ['title', 'rating']);
  if (req.body.body || req.body.content) { updates.body = req.body.body || req.body.content; updates.content = updates.body; }
  Object.assign(post, updates);
  await post.save();
  await post.populate('author', 'name role department avatarUrl year');
  res.json(serializePost(post, req.user));
}));
router.delete('/posts/:id', requireAuth, asyncHandler(async (req, res) => {
  const post = await loadPostForModeration(req);
  await post.deleteOne();
  res.json({ message: 'Post deleted' });
}));

// Clubs
async function serializeClub(club, viewer) {
  const o = club.toObject ? club.toObject() : { ...club };
  o.id = o._id;
  o.memberCount = await ClubMember.countDocuments({ club: o._id });
  o.isMember = viewer ? !!(await ClubMember.exists({ club: o._id, user: viewer._id })) : false;
  if (o.facultyAdvisor?.name) o.facultyAdvisor = sanitizeUser(club.facultyAdvisor, viewer);
  if (o.president?.name) o.president = sanitizeUser(club.president, viewer);
  return o;
}
router.get('/clubs', optionalAuth, asyncHandler(async (req, res) => {
  const clubs = await Club.find().populate('facultyAdvisor', 'name role department avatarUrl')
    .populate('president', 'name role department avatarUrl').sort({ name: 1 });
  res.json(await Promise.all(clubs.map((c) => serializeClub(c, req.user))));
}));
router.post('/clubs/:id/join', requireAuth, asyncHandler(async (req, res) => {
  const club = await Club.findById(req.params.id);
  if (!club) throw new ApiError(404, 'Club not found');
  await ClubMember.updateOne({ club: club._id, user: req.user._id },
    { $setOnInsert: { club: club._id, user: req.user._id, role: 'member' } }, { upsert: true });
  res.status(201).json({ message: `Joined ${club.name}`, club: await serializeClub(club, req.user) });
}));
router.post('/clubs/:id/leave', requireAuth, asyncHandler(async (req, res) => {
  await ClubMember.deleteOne({ club: req.params.id, user: req.user._id });
  res.json({ message: 'Left club' });
}));
router.get('/clubs/:id/members', optionalAuth, asyncHandler(async (req, res) => {
  const members = await ClubMember.find({ club: req.params.id }).populate('user', 'name role department avatarUrl year email usn phone').sort({ createdAt: 1 });
  res.json(members.filter((m) => m.user).map((m) => ({
    id: m._id, role: m.role, joinedAt: m.createdAt, user: sanitizeUser(m.user, req.user?.role === 'admin' ? req.user : null),
  })));
}));
router.get('/clubs/:id/posts', optionalAuth, asyncHandler(async (req, res) => {
  const posts = await ClubPost.find({ club: req.params.id }).populate('author', 'name role department avatarUrl year').sort({ createdAt: -1 }).limit(100);
  res.json(posts.map((p) => serializePost(p, req.user)));
}));
router.post('/clubs/:id/posts', requireAuth, asyncHandler(async (req, res) => {
  const club = await Club.findById(req.params.id);
  if (!club) throw new ApiError(404, 'Club not found');
  const isMember = await ClubMember.exists({ club: club._id, user: req.user._id });
  if (!isMember && req.user.role === 'student') throw new ApiError(403, 'Join the club to post');
  const { title, body, content, type = 'post', imageUrl } = req.body || {};
  if (!(body || content)) throw new ApiError(400, 'Post body is required');
  const post = await ClubPost.create({ club: club._id, author: req.user._id, title, body: body || content, content: body || content, type, imageUrl });
  await post.populate('author', 'name role department avatarUrl year');
  res.status(201).json(serializePost(post, req.user));
}));

// Team finder
const serializeTeamPost = async (p, viewer) => {
  const o = p.toObject ? p.toObject() : { ...p };
  o.id = o._id;
  if (o.author?.name) o.author = sanitizeUser(p.author, viewer);
  if (o.event?.title) o.event = { id: o.event._id, _id: o.event._id, title: o.event.title, startDate: o.event.startDate };
  o.requests = await TeamRequest.find({ teamPost: o._id }).populate('requester', 'name role department avatarUrl year').lean()
    .then((rows) => rows.map((r) => ({ ...r, id: r._id, requester: r.requester?.name ? sanitizeUser(r.requester, viewer) : r.requester })));
  return o;
};
router.get('/team-posts', optionalAuth, asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.eventId && isId(req.query.eventId)) filter.event = req.query.eventId;
  if (req.query.status) filter.status = req.query.status;
  const posts = await TeamPost.find(filter).populate('author', 'name role department avatarUrl year')
    .populate('event', 'title startDate').sort({ createdAt: -1 }).limit(100);
  res.json(await Promise.all(posts.map((p) => serializeTeamPost(p, req.user))));
}));
router.post('/team-posts', requireAuth, asyncHandler(async (req, res) => {
  const { title, description, skillsNeeded, teamSize, membersNeeded, event, eventId } = req.body || {};
  if (!title) throw new ApiError(400, 'Title is required');
  const post = await TeamPost.create({
    author: req.user._id, title, description, skillsNeeded: skillsNeeded || [], teamSize, membersNeeded,
    event: isId(event || eventId) ? (event || eventId) : undefined,
  });
  await post.populate('author', 'name role department avatarUrl year');
  res.status(201).json(await serializeTeamPost(post, req.user));
}));
router.post('/team-posts/:id/request', requireAuth, asyncHandler(async (req, res) => {
  const post = await TeamPost.findById(req.params.id);
  if (!post) throw new ApiError(404, 'Team post not found');
  if (post.author.toString() === req.user._id.toString()) throw new ApiError(400, 'You cannot request to join your own team post');
  if (await TeamRequest.exists({ teamPost: post._id, requester: req.user._id, status: 'pending' })) {
    throw new ApiError(409, 'You already have a pending request for this team');
  }
  const request = await TeamRequest.create({ teamPost: post._id, requester: req.user._id, message: req.body?.message || '' });
  await notify(req.app, post.author, { title: 'Team join request', type: 'team', message: `${req.user.name} wants to join "${post.title}".` });
  res.status(201).json({ ...request.toObject(), id: request._id });
}));
router.patch('/team-requests/:id', requireAuth, asyncHandler(async (req, res) => {
  const request = await TeamRequest.findById(req.params.id).populate('teamPost');
  if (!request) throw new ApiError(404, 'Team request not found');
  if (request.teamPost.author.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    throw new ApiError(403, 'Only the team post author can respond');
  }
  const status = req.body?.status;
  if (!['accepted', 'rejected', 'pending'].includes(status)) throw new ApiError(400, 'Status must be accepted or rejected');
  request.status = status;
  await request.save();
  await notify(req.app, request.requester, { title: 'Team request updated', type: 'team', message: `Your request for "${request.teamPost.title}" was ${status}.` });
  const o = request.toObject(); o.id = o._id; o.teamPost = request.teamPost._id;
  res.json(o);
}));

export default router;
