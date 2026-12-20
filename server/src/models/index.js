import mongoose from 'mongoose';
const { Schema } = mongoose;
const opts = { timestamps: true };
const ref = (name, required = false) => ({ type: Schema.Types.ObjectId, ref: name, required });

const userSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['student', 'organizer', 'faculty', 'admin'], default: 'student', index: true },
  status: { type: String, enum: ['active', 'pending', 'suspended', 'rejected'], default: 'active', index: true },
  department: String, departmentId: ref('Department'),
  year: Number, usn: { type: String, trim: true, uppercase: true }, phone: String,
  bio: String, avatarUrl: String, profilePhoto: String,
  interests: [String], skills: [String],
  points: { type: Number, default: 0 }, badges: [String],
  lastSeenAt: Date, resetTokenHash: { type: String, select: false }, resetExpires: Date,
}, opts);

const sessionSchema = new Schema({
  user: { ...ref('User', true), index: true }, jti: { type: String, required: true, unique: true, index: true },
  ip: String, userAgent: String, lastSeenAt: { type: Date, default: Date.now },
  expiresAt: Date, revokedAt: Date,
}, opts);

const loginActivitySchema = new Schema({
  user: { ...ref('User'), index: true }, email: String,
  action: { type: String, enum: ['login', 'logout', 'register', 'failed_login'], default: 'login' },
  success: { type: Boolean, default: true }, ip: String, userAgent: String,
}, opts);

const departmentSchema = new Schema({ name: { type: String, required: true, unique: true }, code: String, description: String }, opts);
const categorySchema = new Schema({ name: { type: String, required: true, unique: true }, slug: String, description: String, icon: String, color: String }, opts);

const clubSchema = new Schema({
  name: { type: String, required: true, unique: true }, slug: String, description: String,
  department: String, departmentId: ref('Department'), logoUrl: String, coverUrl: String,
  facultyAdvisor: ref('User'), president: ref('User'), category: String,
}, opts);
const clubMemberSchema = new Schema({
  club: { ...ref('Club', true), index: true }, user: { ...ref('User', true), index: true },
  role: { type: String, enum: ['member', 'president', 'secretary', 'treasurer', 'faculty'], default: 'member' },
}, opts);
clubMemberSchema.index({ club: 1, user: 1 }, { unique: true });
const clubPostSchema = new Schema({
  club: { ...ref('Club', true), index: true }, author: ref('User', true),
  title: String, body: { type: String, required: true }, content: String,
  type: { type: String, enum: ['announcement', 'post', 'event', 'discussion'], default: 'post' }, imageUrl: String,
}, opts);

const venueSchema = new Schema({
  name: { type: String, required: true, unique: true }, building: String, location: String,
  capacity: Number, facilities: [String], description: String,
}, opts);

const eventSchema = new Schema({
  title: { type: String, required: true, trim: true, index: true },
  description: { type: String, required: true },
  category: { type: String, default: 'General', index: true }, categoryId: ref('EventCategory'),
  department: String, departmentId: ref('Department'),
  club: String, clubId: ref('Club'),
  organizer: { ...ref('User', true), index: true }, faculty: ref('User'),
  posterUrl: String, poster: String,
  startDate: { type: Date, required: true, index: true }, endDate: Date,
  startTime: String, endTime: String,
  venue: { type: String, required: true }, venueId: ref('Venue'),
  registrationStart: Date, registrationDeadline: Date, registrationEnd: Date,
  fee: { type: Number, default: 0, min: 0 }, capacity: { type: Number, default: 100, min: 1 },
  eligibility: String, participationType: { type: String, enum: ['individual', 'team', 'both'], default: 'individual' },
  teamSize: Number, rules: [String], prizes: [String], instructions: String,
  streamUrl: String, streamStatus: { type: String, enum: ['not_scheduled', 'scheduled', 'live', 'ended'], default: 'not_scheduled' },
  status: { type: String, enum: ['draft', 'pending', 'approved', 'rejected', 'cancelled', 'completed'], default: 'pending', index: true },
  tags: [String], results: Schema.Types.Mixed, winners: [String],
  registrationsCount: { type: Number, default: 0 }, favoritesCount: { type: Number, default: 0 },
}, opts);

const memberSchema = new Schema({ name: String, email: String, usn: String, department: String, year: Number }, { _id: false });
const registrationSchema = new Schema({
  event: { ...ref('Event', true), index: true }, user: { ...ref('User', true), index: true },
  teamName: String, members: [memberSchema],
  code: { type: String, required: true, unique: true, index: true }, qrCode: String,
  status: { type: String, enum: ['confirmed', 'approved', 'pending', 'waitlisted', 'cancelled', 'rejected'], default: 'confirmed', index: true },
  paymentStatus: { type: String, enum: ['free', 'unpaid', 'paid', 'refunded'], default: 'free' },
  attended: { type: Boolean, default: false }, attendedAt: Date,
}, opts);
registrationSchema.index({ event: 1, user: 1 });

const attendanceSchema = new Schema({
  event: { ...ref('Event', true), index: true }, registration: { ...ref('Registration', true), unique: true },
  user: ref('User', true), code: String, scannedBy: ref('User'), scannedAt: { type: Date, default: Date.now },
}, opts);

const notificationSchema = new Schema({
  user: { ...ref('User', true), index: true }, title: { type: String, required: true },
  message: String, type: { type: String, default: 'info' }, link: String, event: ref('Event'),
  isRead: { type: Boolean, default: false }, read: { type: Boolean, default: false },
}, opts);

const favoriteSchema = new Schema({ user: ref('User', true), event: ref('Event', true) }, opts);
favoriteSchema.index({ user: 1, event: 1 }, { unique: true });

const postSchema = new Schema({
  event: { ...ref('Event', true), index: true }, author: ref('User', true),
  type: { type: String, enum: ['announcement', 'question', 'feedback', 'rating', 'reply'], default: 'question' },
  title: String, body: { type: String, required: true }, content: String,
  rating: { type: Number, min: 1, max: 5 }, parent: ref('Post'),
}, opts);

const certificateSchema = new Schema({
  event: ref('Event', true), user: { ...ref('User', true), index: true }, registration: ref('Registration'),
  certificateId: { type: String, required: true, unique: true }, title: String, issuedAt: { type: Date, default: Date.now },
}, opts);
certificateSchema.index({ event: 1, user: 1 }, { unique: true });

const paymentSchema = new Schema({
  registration: { ...ref('Registration', true), index: true }, user: { ...ref('User', true), index: true },
  event: ref('Event', true), amount: { type: Number, required: true },
  method: { type: String, default: 'demo-upi' }, upiId: String,
  status: { type: String, enum: ['success', 'failed', 'refunded'], default: 'success' },
  transactionId: { type: String, unique: true }, receiptNumber: { type: String, unique: true },
  isDemo: { type: Boolean, default: true },
}, opts);

const venueBookingSchema = new Schema({
  venue: { ...ref('Venue', true), index: true }, event: ref('Event'), bookedBy: ref('User', true),
  title: { type: String, required: true }, purpose: String,
  startAt: { type: Date, required: true }, endAt: { type: Date, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending', index: true },
}, opts);

const teamPostSchema = new Schema({
  author: ref('User', true), event: ref('Event'), title: { type: String, required: true },
  description: String, skillsNeeded: [String], teamSize: Number, membersNeeded: Number,
  status: { type: String, enum: ['open', 'closed'], default: 'open' },
}, opts);
const teamRequestSchema = new Schema({
  teamPost: { ...ref('TeamPost', true), index: true }, requester: ref('User', true),
  message: String, status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
}, opts);
teamRequestSchema.index({ teamPost: 1, requester: 1 });

const budgetItemSchema = new Schema({
  event: { ...ref('Event', true), index: true }, createdBy: ref('User'),
  type: { type: String, enum: ['income', 'expense', 'sponsor'], required: true },
  title: { type: String, required: true }, category: String, amount: { type: Number, required: true },
  description: String, sponsorName: String, date: Date,
}, opts);

const pollSchema = new Schema({
  question: { type: String, required: true }, createdBy: ref('User'), event: ref('Event'),
  options: [{ text: { type: String, required: true }, votes: { type: Number, default: 0 } }],
  endsAt: Date, isActive: { type: Boolean, default: true },
}, opts);
const pollVoteSchema = new Schema({
  poll: { ...ref('Poll', true), index: true }, user: ref('User', true), optionIndex: Number,
}, opts);
pollVoteSchema.index({ poll: 1, user: 1 }, { unique: true });

const lostFoundSchema = new Schema({
  reporter: ref('User', true), type: { type: String, enum: ['lost', 'found'], required: true },
  title: { type: String, required: true }, description: String, location: String,
  contact: String, imageUrl: String, date: Date, claimedBy: ref('User'),
  status: { type: String, enum: ['open', 'claimed', 'resolved', 'closed'], default: 'open' },
}, opts);

const eventMediaSchema = new Schema({
  event: { ...ref('Event', true), index: true }, uploader: ref('User'),
  type: { type: String, enum: ['image', 'video', 'link'], default: 'image' },
  url: { type: String, required: true }, caption: String, title: String,
}, opts);

const voiceMessageSchema = new Schema({
  user: { ...ref('User', true), index: true },
  audioUrl: String, fileName: String, mimeType: String, size: Number, duration: Number,
  transcript: { type: String, default: '' },
  language: { type: String, enum: ['en', 'te', 'hi', 'kn'], default: 'en' },
  replyText: String, replyLanguage: { type: String, enum: ['en', 'te', 'hi', 'kn'], default: 'en' },
}, opts);

const chatMessageSchema = new Schema({
  user: ref('User'), role: { type: String, enum: ['user', 'assistant'], default: 'user' },
  content: String, language: String,
}, opts);

const make = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
export const User = make('User', userSchema);
export const Session = make('Session', sessionSchema);
export const LoginActivity = make('LoginActivity', loginActivitySchema);
export const Department = make('Department', departmentSchema);
export const EventCategory = make('EventCategory', categorySchema);
export const Club = make('Club', clubSchema);
export const ClubMember = make('ClubMember', clubMemberSchema);
export const ClubPost = make('ClubPost', clubPostSchema);
export const Venue = make('Venue', venueSchema);
export const Event = make('Event', eventSchema);
export const Registration = make('Registration', registrationSchema);
export const Attendance = make('Attendance', attendanceSchema);
export const Notification = make('Notification', notificationSchema);
export const Favorite = make('Favorite', favoriteSchema);
export const Post = make('Post', postSchema);
export const Announcement = Post;
export const Certificate = make('Certificate', certificateSchema);
export const Payment = make('Payment', paymentSchema);
export const VenueBooking = make('VenueBooking', venueBookingSchema);
export const TeamPost = make('TeamPost', teamPostSchema);
export const TeamRequest = make('TeamRequest', teamRequestSchema);
export const BudgetItem = make('BudgetItem', budgetItemSchema);
export const Poll = make('Poll', pollSchema);
export const PollVote = make('PollVote', pollVoteSchema);
export const LostFound = make('LostFound', lostFoundSchema);
export const EventMedia = make('EventMedia', eventMediaSchema);
export const VoiceMessage = make('VoiceMessage', voiceMessageSchema);
export const ChatMessage = make('ChatMessage', chatMessageSchema);
export const allModels = [User, Session, LoginActivity, Department, EventCategory, Club, ClubMember, ClubPost, Venue, Event, Registration, Attendance, Notification, Favorite, Post, Certificate, Payment, VenueBooking, TeamPost, TeamRequest, BudgetItem, Poll, PollVote, LostFound, EventMedia, VoiceMessage, ChatMessage];
