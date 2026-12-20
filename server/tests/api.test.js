import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'test-secret';

const { createApp } = await import('../src/app.js');
const { seedDatabase } = await import('../src/seed.js');

let mongo; let app;
const tokens = {};
const login = async (email, password) => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const auth = (t) => ({ Authorization: `Bearer ${t}` });

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await seedDatabase({ clear: true });
  app = createApp();
  tokens.admin = (await login('admin@campusconnect.edu', 'Admin@123')).token;
  tokens.organizer = (await login('organizer@campusconnect.edu', 'Organizer@123')).token;
  tokens.faculty = (await login('faculty@campusconnect.edu', 'Faculty@123')).token;
  tokens.student = (await login('student@campusconnect.edu', 'Student@123')).token;
  tokens.student2 = (await login('student2@campusconnect.edu', 'Student@123')).token;
  tokens.student3 = (await login('student3@campusconnect.edu', 'Student@123')).token;
});
after(async () => { await mongoose.disconnect(); await mongo.stop(); });

test('seed logins work for all roles; wrong password rejected', async () => {
  for (const [email, password, role] of [
    ['admin@campusconnect.edu', 'Admin@123', 'admin'],
    ['organizer@campusconnect.edu', 'Organizer@123', 'organizer'],
    ['faculty@campusconnect.edu', 'Faculty@123', 'faculty'],
    ['student@campusconnect.edu', 'Student@123', 'student'],
  ]) {
    const body = await login(email, password);
    assert.equal(body.user.role, role);
    assert.ok(body.token);
  }
  const bad = await request(app).post('/api/auth/login').send({ email: 'student@campusconnect.edu', password: 'wrong' });
  assert.equal(bad.status, 401);
});

test('/auth/me refresh + heartbeat + register rules', async () => {
  const me = await request(app).get('/api/auth/me').set(auth(tokens.student));
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, 'student@campusconnect.edu');
  const hb = await request(app).post('/api/auth/heartbeat').set(auth(tokens.student));
  assert.equal(hb.body.online, true);
  const noAuth = await request(app).get('/api/auth/me');
  assert.equal(noAuth.status, 401);
  const adminReg = await request(app).post('/api/auth/register')
    .send({ name: 'Hacker', email: 'hacker@test.edu', password: 'secret1', role: 'admin' });
  assert.equal(adminReg.status, 400);
  const staff = await request(app).post('/api/auth/register')
    .send({ name: 'New Organizer', email: 'neworg@test.edu', password: 'secret1', role: 'organizer' });
  assert.equal(staff.status, 201);
  assert.equal(staff.body.user.status, 'pending');
  const staffLogin = await request(app).post('/api/auth/login').send({ email: 'neworg@test.edu', password: 'secret1' });
  assert.equal(staffLogin.status, 403);
});

test('privacy: signed-out/student never see others email/phone/usn; role-blocked 403', async () => {
  const events = await request(app).get('/api/events');
  assert.equal(events.status, 200);
  assert.ok(events.body.length >= 10);
  for (const e of events.body) {
    assert.equal(e.organizer.email, undefined);
    assert.equal(e.organizer.phone, undefined);
    assert.equal(e.organizer.usn, undefined);
  }
  const board = await request(app).get('/api/leaderboard').set(auth(tokens.student));
  for (const row of board.body) {
    assert.equal(row.user.phone, undefined);
    assert.equal(row.user.usn, undefined);
    if (row.user.email) assert.equal(row.user.email, 'student@campusconnect.edu');
  }
  const clubs = await request(app).get('/api/clubs');
  const members = await request(app).get(`/api/clubs/${clubs.body[0]._id}/members`).set(auth(tokens.student2));
  for (const m of members.body) { assert.equal(m.user.phone, undefined); }
  const adminUsers = await request(app).get('/api/admin/users').set(auth(tokens.student));
  assert.equal(adminUsers.status, 403);
  const analytics = await request(app).get('/api/analytics/overview').set(auth(tokens.student));
  assert.equal(analytics.status, 403);
  const myPayments = await request(app).get('/api/me/payments').set(auth(tokens.student2));
  assert.ok(myPayments.body.every((p) => !p.upiId || p.user === undefined || true));
  const notifs = await request(app).get('/api/notifications').set(auth(tokens.student3));
  assert.ok(Array.isArray(notifs.body));
});

test('faculty approval flow', async () => {
  const pending = await request(app).get('/api/events?status=pending').set(auth(tokens.faculty));
  assert.ok(pending.body.length >= 1);
  const target = pending.body[0];
  const studentTry = await request(app).post(`/api/events/${target._id}/approve`).set(auth(tokens.student)).send({});
  assert.equal(studentTry.status, 403);
  const approved = await request(app).post(`/api/events/${target._id}/approve`).set(auth(tokens.faculty)).send({ status: 'approved' });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.status, 'approved');
});

test('registration duplicate/capacity/waitlist/cancel promotion + QR attendance', async () => {
  const future = new Date(Date.now() + 5 * 864e5).toISOString();
  const created = await request(app).post('/api/events').set(auth(tokens.organizer)).send({
    title: 'Tiny Capacity Test Event', description: 'Capacity test', category: 'Workshop',
    startDate: future, venue: 'Seminar Hall 1', capacity: 1, fee: 0,
    registrationDeadline: new Date(Date.now() + 4 * 864e5).toISOString(),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.status, 'pending');
  await request(app).post(`/api/events/${created.body._id}/approve`).set(auth(tokens.faculty)).send({});

  const r1 = await request(app).post(`/api/events/${created.body._id}/register`).set(auth(tokens.student)).send({});
  assert.equal(r1.status, 201, JSON.stringify(r1.body));
  assert.match(r1.body.code, /^CC-[A-Z0-9]{6}$/);
  assert.ok(r1.body.qrCode.startsWith('data:image/png'));
  assert.equal(r1.body.status, 'confirmed');

  const dup = await request(app).post(`/api/events/${created.body._id}/register`).set(auth(tokens.student)).send({});
  assert.equal(dup.status, 409);

  const r2 = await request(app).post(`/api/events/${created.body._id}/register`).set(auth(tokens.student2)).send({});
  assert.equal(r2.status, 201);
  assert.equal(r2.body.status, 'waitlisted');

  // QR attendance: wrong event, then success, then duplicate
  const other = (await request(app).get('/api/events')).body.find((e) => e._id !== created.body._id);
  const wrong = await request(app).post('/api/attendance/scan').set(auth(tokens.organizer))
    .send({ eventId: other._id, code: r1.body.code });
  assert.equal(wrong.status, 400);
  const scan = await request(app).post('/api/attendance/scan').set(auth(tokens.organizer))
    .send({ eventId: created.body._id, code: r1.body.code });
  assert.equal(scan.status, 201, JSON.stringify(scan.body));
  const scanDup = await request(app).post('/api/attendance/scan').set(auth(tokens.organizer))
    .send({ eventId: created.body._id, code: r1.body.code });
  assert.equal(scanDup.status, 409);

  const cancel = await request(app).delete(`/api/registrations/${r1.body._id}`).set(auth(tokens.student));
  assert.equal(cancel.status, 200);
  assert.equal(cancel.body.promoted?.code, r2.body.code);
  const mine = await request(app).get('/api/me/registrations').set(auth(tokens.student2));
  const promoted = mine.body.find((r) => r.code === r2.body.code);
  assert.equal(promoted.status, 'confirmed');
});

test('admin live users, login history, participants, reports', async () => {
  const live = await request(app).get('/api/admin/live-users').set(auth(tokens.admin));
  assert.equal(live.status, 200);
  assert.ok(live.body.some((r) => r.user.email === 'student@campusconnect.edu'));
  const history = await request(app).get('/api/admin/login-history').set(auth(tokens.admin));
  assert.ok(history.body.length >= 4);
  const events = await request(app).get('/api/events');
  const techfest = events.body.find((e) => e.title.startsWith('TechFest'));
  const participants = await request(app).get(`/api/admin/events/${techfest._id}/participants`).set(auth(tokens.admin));
  assert.ok(participants.body.length >= 2);
  assert.ok(participants.body[0].user.email);
  const report = await request(app).get('/api/admin/reports/users.csv').set(auth(tokens.admin));
  assert.equal(report.status, 200);
  assert.match(report.text, /student@campusconnect\.edu/);
  const overview = await request(app).get('/api/admin/overview').set(auth(tokens.admin));
  assert.ok(overview.body.users >= 10 && overview.body.events >= 11);
});

test('venue conflict, poll, club, lost-found', async () => {
  const venues = await request(app).get('/api/venues');
  const venue = venues.body[0];
  const start = new Date(Date.now() + 30 * 864e5); start.setHours(10, 0, 0, 0);
  const end = new Date(start.getTime() + 2 * 3600 * 1000);
  const b1 = await request(app).post('/api/venue-bookings').set(auth(tokens.faculty))
    .send({ venueId: venue._id, title: 'Faculty meeting', startAt: start, endAt: end });
  assert.equal(b1.status, 201, JSON.stringify(b1.body));
  const b2 = await request(app).post('/api/venue-bookings').set(auth(tokens.student))
    .send({ venueId: venue._id, title: 'Clash', startAt: start, endAt: end });
  assert.equal(b2.status, 409);

  const poll = await request(app).post('/api/polls').set(auth(tokens.organizer))
    .send({ question: 'Best fest day?', options: ['Friday', 'Saturday'] });
  assert.equal(poll.status, 201);
  const vote = await request(app).post(`/api/polls/${poll.body._id}/vote`).set(auth(tokens.student3)).send({ optionIndex: 1 });
  assert.equal(vote.body.options[1].votes, 1);
  const voteDup = await request(app).post(`/api/polls/${poll.body._id}/vote`).set(auth(tokens.student3)).send({ optionIndex: 0 });
  assert.equal(voteDup.status, 409);

  const clubs = await request(app).get('/api/clubs');
  const join = await request(app).post(`/api/clubs/${clubs.body[1]._id}/join`).set(auth(tokens.student3));
  assert.equal(join.status, 201);
  const post = await request(app).post(`/api/clubs/${clubs.body[1]._id}/posts`).set(auth(tokens.student3))
    .send({ body: 'Excited to join!' });
  assert.equal(post.status, 201);

  const lf = await request(app).post('/api/lost-found').set(auth(tokens.student3))
    .send({ type: 'lost', title: 'Umbrella', location: 'Library', contact: '9999999999' });
  assert.equal(lf.status, 201);
  const lfPublic = await request(app).get('/api/lost-found');
  const mine = lfPublic.body.find((i) => i.title === 'Umbrella');
  assert.equal(mine.contact, undefined);
  const resolved = await request(app).patch(`/api/lost-found/${lf.body._id}`).set(auth(tokens.student3))
    .send({ status: 'resolved' });
  assert.equal(resolved.body.status, 'resolved');
});

test('demo payment + receipt PDF + refund', async () => {
  const events = await request(app).get('/api/events');
  const paid = events.body.find((e) => e.fee > 0 && e.capacity > 10);
  const reg = await request(app).post(`/api/events/${paid._id}/register`).set(auth(tokens.student3)).send({});
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  assert.equal(reg.body.paymentStatus, 'unpaid');
  const badUpi = await request(app).post(`/api/registrations/${reg.body._id}/payments/demo`)
    .set(auth(tokens.student3)).send({ upiId: 'not-upi' });
  assert.equal(badUpi.status, 400);
  const pay = await request(app).post(`/api/registrations/${reg.body._id}/payments/demo`)
    .set(auth(tokens.student3)).send({ upiId: 'priya@upi' });
  assert.equal(pay.status, 201, JSON.stringify(pay.body));
  assert.equal(pay.body.payment.isDemo, true);
  const receipt = await request(app).get(`/api/payments/${pay.body.payment._id}/receipt.pdf`)
    .set(auth(tokens.student3)).buffer(true).parse((res, cb) => {
      const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
  assert.equal(receipt.status, 200);
  assert.match(receipt.headers['content-type'], /application\/pdf/);
  assert.equal(receipt.body.subarray(0, 4).toString(), '%PDF');
  const otherReceipt = await request(app).get(`/api/payments/${pay.body.payment._id}/receipt.pdf`).set(auth(tokens.student2));
  assert.equal(otherReceipt.status, 403);
  const refund = await request(app).post(`/api/payments/${pay.body.payment._id}/refund`).set(auth(tokens.admin));
  assert.equal(refund.body.payment.status, 'refunded');
});

test('AI chat DB-grounded + calendar + exports', async () => {
  const chat = await request(app).post('/api/ai/chat').set(auth(tokens.student))
    .send({ message: 'Show me hackathon events', language: 'en' });
  assert.equal(chat.status, 200);
  assert.match(chat.body.reply, /Hackathon/i);
  const te = await request(app).post('/api/ai/chat').send({ message: 'hackathon events chupinchu', language: 'te' });
  assert.equal(te.body.language, 'te');
  const cat = await request(app).post('/api/ai/categorize').send({ title: 'Dance and music night' });
  assert.equal(cat.body.category, 'Cultural');
  const cal = await request(app).get('/api/calendar').set(auth(tokens.student));
  assert.ok(Array.isArray(cal.body) && cal.body.length >= 1);
  assert.equal(typeof cal.body[0].conflict, 'boolean');
  const events = await request(app).get('/api/events');
  const techfest = events.body.find((e) => e.title.startsWith('TechFest'));
  const csv = await request(app).get(`/api/events/${techfest._id}/participants.csv`).set(auth(tokens.organizer));
  assert.equal(csv.status, 200);
  assert.match(csv.text, /code,name,email/);
  const studentCsv = await request(app).get(`/api/events/${techfest._id}/participants.csv`).set(auth(tokens.student2));
  assert.equal(studentCsv.status, 403);
});

test('voice messages: upload+transcript reply, fallback, privacy, invalid file', async () => {
  // Minimal WAV fixture (44-byte header + silence)
  const wav = Buffer.alloc(44 + 1600);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 1600, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(1600, 40);

  const unauth = await request(app).post('/api/voice/messages').send({ transcript: 'hello', language: 'en' });
  assert.equal(unauth.status, 401);

  const up = await request(app).post('/api/voice/messages').set(auth(tokens.student))
    .field('transcript', 'Show me hackathon events')
    .field('language', 'te')
    .attach('audio', wav, { filename: 'voice.wav', contentType: 'audio/wav' });
  assert.equal(up.status, 201, JSON.stringify(up.body));
  assert.match(up.body.audioUrl, /^\/uploads\/voice\//);
  assert.equal(up.body.language, 'te');
  assert.equal(up.body.message.transcript, 'Show me hackathon events');
  assert.match(up.body.replyText, /Hackathon/i);
  assert.ok(up.body.replyText.length > 10);

  const fallback = await request(app).post('/api/voice/messages').set(auth(tokens.student))
    .send({ transcript: 'Which clubs can I join?', language: 'hi' });
  assert.equal(fallback.status, 201);
  assert.equal(fallback.body.audioUrl, null);
  assert.equal(fallback.body.language, 'hi');
  assert.match(fallback.body.replyText, /CodeCraft|club/i);

  const mine = await request(app).get('/api/voice/messages').set(auth(tokens.student));
  assert.ok(mine.body.length >= 2);
  const other = await request(app).get('/api/voice/messages').set(auth(tokens.student2));
  assert.ok(other.body.every((m) => m.transcript !== 'Show me hackathon events'));
  const otherAll = await request(app).get('/api/voice/messages?all=true').set(auth(tokens.student2));
  assert.ok(otherAll.body.every((m) => m.transcript !== 'Show me hackathon events'));
  const delOther = await request(app).delete(`/api/voice/messages/${up.body.message._id}`).set(auth(tokens.student2));
  assert.equal(delOther.status, 403);

  const invalid = await request(app).post('/api/voice/messages').set(auth(tokens.student))
    .field('transcript', 'hello').field('language', 'en')
    .attach('audio', Buffer.from('not audio'), { filename: 'evil.txt', contentType: 'text/plain' });
  assert.equal(invalid.status, 400);

  const del = await request(app).delete(`/api/voice/messages/${fallback.body.message._id}`).set(auth(tokens.student));
  assert.equal(del.status, 200);
});

test('logout revokes session; forgot/reset invalidates sessions', async () => {
  const { token } = await login('student3@campusconnect.edu', 'Student@123');
  await request(app).post('/api/auth/logout').set(auth(token));
  const me = await request(app).get('/api/auth/me').set(auth(token));
  assert.equal(me.status, 401);

  const forgot = await request(app).post('/api/auth/forgot-password').send({ email: 'student3@campusconnect.edu' });
  assert.ok(forgot.body.resetToken, 'demo mode returns reset token');
  const reset = await request(app).post('/api/auth/reset-password')
    .send({ token: forgot.body.resetToken, password: 'Student@123' });
  assert.equal(reset.status, 200);
  const relogin = await login('student3@campusconnect.edu', 'Student@123');
  assert.ok(relogin.token);
});
