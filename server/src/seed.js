import 'dotenv/config';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { connectDB, disconnectDB } from './config/db.js';
import {
  allModels, User, Session, LoginActivity, Department, EventCategory, Club, ClubMember, ClubPost,
  Venue, Event, Registration, Notification, Payment, Poll, PollVote, LostFound, BudgetItem,
  TeamPost, Post, Favorite, VenueBooking,
} from './models/index.js';
import { generateCode, badgesFor } from './utils/helpers.js';

const day = (n, hour = 10) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(hour, 0, 0, 0); return d; };

export async function seedDatabase({ clear = false } = {}) {
  if (clear) {
    for (const Model of allModels) await Model.deleteMany({});
  } else if (await User.exists({ email: 'admin@campusconnect.edu' })) {
    return { seeded: false, message: 'Seed data already present (use CLI seed to clear and reseed)' };
  }
  const hash = (p) => bcrypt.hash(p, 10);

  const departments = await Department.create([
    { name: 'Computer Science', code: 'CSE', description: 'Computer Science and Engineering' },
    { name: 'AI & ML', code: 'AIML', description: 'Artificial Intelligence and Machine Learning' },
    { name: 'Electronics', code: 'ECE', description: 'Electronics and Communication Engineering' },
    { name: 'Mechanical', code: 'ME', description: 'Mechanical Engineering' },
    { name: 'Civil', code: 'CE', description: 'Civil Engineering' },
  ]);
  const categories = await EventCategory.create([
    { name: 'Technical', slug: 'technical', icon: 'cpu', color: '#2563eb' },
    { name: 'Hackathon', slug: 'hackathon', icon: 'code', color: '#7c3aed' },
    { name: 'Workshop', slug: 'workshop', icon: 'tools', color: '#059669' },
    { name: 'Cultural', slug: 'cultural', icon: 'music', color: '#db2777' },
    { name: 'Sports', slug: 'sports', icon: 'trophy', color: '#ea580c' },
    { name: 'Career', slug: 'career', icon: 'briefcase', color: '#0891b2' },
    { name: 'Fest', slug: 'fest', icon: 'sparkles', color: '#ca8a04' },
  ]);
  const venues = await Venue.create([
    { name: 'Main Auditorium', building: 'A Block', location: 'Ground floor, A Block', capacity: 800, facilities: ['Stage', 'Projector', 'Sound system'] },
    { name: 'Seminar Hall 1', building: 'B Block', location: 'First floor, B Block', capacity: 200, facilities: ['Projector', 'AC'] },
    { name: 'Innovation Lab', building: 'C Block', location: 'Second floor, C Block', capacity: 80, facilities: ['Computers', 'Whiteboard', 'Wi-Fi'] },
    { name: 'Open Amphitheatre', building: 'Central Lawn', location: 'Central lawn', capacity: 500, facilities: ['Stage', 'Lighting'] },
    { name: 'Sports Ground', building: 'Sports Complex', location: 'Behind D Block', capacity: 1000, facilities: ['Floodlights', 'Pavilion'] },
  ]);

  const [admin, organizer, faculty, student] = await User.create([
    { name: 'Campus Admin', email: 'admin@campusconnect.edu', passwordHash: await hash('Admin@123'), role: 'admin', status: 'active', department: 'Computer Science', phone: '9000000001', lastSeenAt: new Date() },
    { name: 'Ananya Organizer', email: 'organizer@campusconnect.edu', passwordHash: await hash('Organizer@123'), role: 'organizer', status: 'active', department: 'AI & ML', usn: '1BG21AI001', phone: '9000000002', interests: ['Hackathon', 'Technical'], lastSeenAt: new Date() },
    { name: 'Dr. Meera Faculty', email: 'faculty@campusconnect.edu', passwordHash: await hash('Faculty@123'), role: 'faculty', status: 'active', department: 'AI & ML', phone: '9000000003', lastSeenAt: new Date() },
    { name: 'Rahul Student', email: 'student@campusconnect.edu', passwordHash: await hash('Student@123'), role: 'student', status: 'active', department: 'AI & ML', year: 3, usn: '1BG22AI045', phone: '9000000004', interests: ['Hackathon', 'Cultural', 'Technical'], skills: ['React', 'Python'], points: 120, badges: badgesFor(120, 3), lastSeenAt: new Date() },
  ]);
  const extraNames = ['Priya Sharma', 'Kiran Kumar', 'Sneha Reddy', 'Arjun Patel', 'Divya Nair', 'Vikram Singh'];
  const extraStudents = await User.create(await Promise.all(extraNames.map(async (name, i) => ({
    name, email: `student${i + 2}@campusconnect.edu`, passwordHash: await hash('Student@123'),
    role: 'student', status: 'active', department: departments[i % departments.length].name,
    year: 2 + (i % 3), usn: `1BG22AI${String(50 + i)}`, phone: `900000001${i}`,
    interests: [categories[i % categories.length].name], points: 20 + i * 15,
    badges: badgesFor(20 + i * 15, i % 3), lastSeenAt: new Date(Date.now() - i * 3600 * 1000),
  }))));

  const clubs = await Club.create([
    { name: 'CodeCraft Club', slug: 'codecraft', description: 'Coding, hackathons and open source.', department: 'AI & ML', facultyAdvisor: faculty._id, president: organizer._id, category: 'Technical' },
    { name: 'Nritya Dance Crew', slug: 'nritya', description: 'Classical and fusion dance performances.', department: 'Computer Science', facultyAdvisor: faculty._id, category: 'Cultural' },
    { name: 'RoboTech Society', slug: 'robotech', description: 'Robotics, IoT and automation projects.', department: 'Electronics', facultyAdvisor: faculty._id, category: 'Technical' },
    { name: 'Shutterbugs Photography', slug: 'shutterbugs', description: 'Photography walks and campus media.', department: 'Mechanical', category: 'Cultural' },
  ]);
  await ClubMember.create([
    { club: clubs[0]._id, user: student._id, role: 'member' },
    { club: clubs[0]._id, user: organizer._id, role: 'president' },
    { club: clubs[0]._id, user: extraStudents[0]._id, role: 'member' },
    { club: clubs[0]._id, user: extraStudents[1]._id, role: 'member' },
    { club: clubs[1]._id, user: student._id, role: 'member' },
    { club: clubs[1]._id, user: extraStudents[2]._id, role: 'president' },
    { club: clubs[2]._id, user: extraStudents[3]._id, role: 'member' },
    { club: clubs[3]._id, user: extraStudents[4]._id, role: 'member' },
  ]);
  await ClubPost.create([
    { club: clubs[0]._id, author: organizer._id, title: 'Hackathon prep session', body: 'Join us this Friday in the Innovation Lab for hackathon team formation and Git basics.', type: 'announcement' },
    { club: clubs[1]._id, author: extraStudents[2]._id, title: 'Fusion rehearsals begin', body: 'Rehearsals for the cultural fest fusion performance start Monday evening in the amphitheatre.', type: 'post' },
  ]);

  const eventDefs = [
    ['TechFest 2026', 'Technical', 'AI & ML', 'CodeCraft Club', 7, 'Main Auditorium', 199, 300, 'approved', ['ai', 'tech', 'fest']],
    ['Smart India Hackathon - Campus Round', 'Hackathon', 'AI & ML', 'CodeCraft Club', 12, 'Innovation Lab', 0, 120, 'approved', ['hackathon', 'coding']],
    ['AI & ML Hands-on Workshop', 'Workshop', 'AI & ML', 'CodeCraft Club', 5, 'Innovation Lab', 99, 60, 'approved', ['ai', 'ml', 'workshop']],
    ['Nritya Cultural Night', 'Cultural', 'Computer Science', 'Nritya Dance Crew', 9, 'Open Amphitheatre', 0, 500, 'approved', ['dance', 'music', 'cultural']],
    ['Inter-Department Cricket Tournament', 'Sports', 'Mechanical', null, 14, 'Sports Ground', 0, 200, 'approved', ['cricket', 'sports']],
    ['Placement Prep Bootcamp', 'Career', 'Computer Science', null, 4, 'Seminar Hall 1', 0, 200, 'approved', ['placement', 'career', 'resume']],
    ['Robotics Workshop: Line Follower', 'Workshop', 'Electronics', 'RoboTech Society', 6, 'Innovation Lab', 149, 2, 'approved', ['robotics', 'iot']],
    ['Web Development Sprint', 'Hackathon', 'Computer Science', 'CodeCraft Club', 16, 'Innovation Lab', 0, 80, 'pending', ['web', 'coding', 'hackathon']],
    ['Photography Walk & Exhibition', 'Cultural', 'Mechanical', 'Shutterbugs Photography', 11, 'Open Amphitheatre', 0, 100, 'approved', ['photography', 'art']],
    ['Data Science Seminar', 'Technical', 'AI & ML', null, 8, 'Seminar Hall 1', 0, 200, 'approved', ['data', 'ai', 'seminar']],
    ['Annual College Fest - Utsav', 'Fest', 'Computer Science', 'Nritya Dance Crew', 20, 'Main Auditorium', 299, 800, 'approved', ['fest', 'music', 'dance']],
  ];
  const events = [];
  for (const [title, category, department, club, inDays, venue, fee, capacity, status, tags] of eventDefs) {
    const cat = categories.find((c) => c.name === category);
    const dept = departments.find((d) => d.name === department);
    const clubDoc = clubs.find((c) => c.name === club);
    const venueDoc = venues.find((v) => v.name === venue);
    events.push(await Event.create({
      title, category, categoryId: cat?._id, department, departmentId: dept?._id,
      club: club || undefined, clubId: clubDoc?._id, organizer: organizer._id, faculty: faculty._id,
      description: `${title} brings students together for learning, collaboration and celebration on campus. Expect expert sessions, friendly competition, certificates and prizes.`,
      startDate: day(inDays, 10), endDate: day(inDays, 16), startTime: '10:00', endTime: '16:00',
      venue, venueId: venueDoc?._id,
      registrationStart: day(-2), registrationDeadline: day(Math.max(1, inDays - 1), 23), registrationEnd: day(Math.max(1, inDays - 1), 23),
      fee, capacity, eligibility: 'All students', participationType: category === 'Hackathon' ? 'team' : 'individual',
      teamSize: category === 'Hackathon' ? 4 : 1,
      rules: ['Carry your college ID', 'Reach 30 minutes early'], prizes: ['Certificates', 'Cash prizes for winners'],
      instructions: 'Show your QR registration code at the entry desk.',
      streamUrl: status === 'approved' ? 'https://example.edu/live' : undefined,
      streamStatus: status === 'approved' ? 'scheduled' : 'not_scheduled',
      status, tags,
    }));
  }

  async function makeRegistration(event, user, status = 'confirmed', paymentStatus) {
    let code = generateCode();
    while (await Registration.exists({ code })) code = generateCode();
    const qrCode = await QRCode.toDataURL(JSON.stringify({ eventId: event._id.toString(), code }));
    return Registration.create({
      event: event._id, user: user._id, code, qrCode, status,
      teamName: event.participationType === 'team' ? 'Team Chiku' : '',
      members: event.participationType === 'team' ? [{ name: extraStudents[0].name, email: extraStudents[0].email, usn: extraStudents[0].usn }] : [],
      paymentStatus: paymentStatus || (event.fee > 0 ? 'unpaid' : 'free'),
    });
  }
  // Student: paid TechFest + hackathon + cultural
  const paidReg = await makeRegistration(events[0], student, 'confirmed', 'paid');
  await makeRegistration(events[1], student);
  await makeRegistration(events[3], student);
  await makeRegistration(events[2], extraStudents[0], 'confirmed', 'paid');
  await makeRegistration(events[0], extraStudents[1], 'confirmed', 'paid');
  await makeRegistration(events[1], extraStudents[2]);
  await makeRegistration(events[4], extraStudents[3]);
  // Robotics workshop capacity 2: two confirmed + one waitlisted example
  await makeRegistration(events[6], extraStudents[0], 'confirmed', 'paid');
  await makeRegistration(events[6], extraStudents[1], 'confirmed', 'paid');
  await makeRegistration(events[6], student, 'waitlisted');
  for (const e of events) {
    e.registrationsCount = await Registration.countDocuments({ event: e._id, status: { $in: ['confirmed', 'approved', 'pending'] } });
    await e.save();
  }
  await Payment.create({
    registration: paidReg._id, user: student._id, event: events[0]._id, amount: events[0].fee,
    method: 'demo-upi', upiId: 'rahul@upi', status: 'success', isDemo: true,
    transactionId: `DEMO-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
    receiptNumber: `RCPT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
  });
  await Favorite.create([{ user: student._id, event: events[10]._id }, { user: student._id, event: events[1]._id }]);

  await Notification.create([
    { user: student._id, title: 'Registration confirmed', message: `You are registered for ${events[0].title}.`, type: 'registration', event: events[0]._id },
    { user: student._id, title: 'Waitlisted', message: `You are on the waitlist for ${events[6].title}.`, type: 'registration', event: events[6]._id },
    { user: organizer._id, title: 'Event pending approval', message: `${events[7].title} is awaiting faculty approval.`, type: 'event', event: events[7]._id },
    { user: faculty._id, title: 'Approval requested', message: `${events[7].title} needs your approval.`, type: 'event', event: events[7]._id },
  ]);
  await Post.create([
    { event: events[0]._id, author: organizer._id, type: 'announcement', title: 'Schedule released', body: 'TechFest schedule is live. Keynote starts at 10 AM in the Main Auditorium.' },
    { event: events[0]._id, author: student._id, type: 'question', body: 'Can first-year students participate in the coding contest?' },
    { event: events[1]._id, author: extraStudents[0]._id, type: 'feedback', body: 'Loved the problem statements last year, excited for this round!', rating: 5 },
  ]);
  const poll = await Poll.create({
    question: 'Which workshop should we conduct next?', createdBy: organizer._id,
    options: [{ text: 'Generative AI', votes: 2 }, { text: 'Cybersecurity', votes: 1 }, { text: 'Cloud Computing', votes: 0 }],
    endsAt: day(10),
  });
  await PollVote.create([
    { poll: poll._id, user: student._id, optionIndex: 0 },
    { poll: poll._id, user: extraStudents[0]._id, optionIndex: 0 },
    { poll: poll._id, user: extraStudents[1]._id, optionIndex: 1 },
  ]);
  await LostFound.create([
    { reporter: student._id, type: 'lost', title: 'Black wallet', description: 'Lost near the canteen, contains college ID.', location: 'Canteen', contact: '9000000004', date: day(-1), status: 'open' },
    { reporter: extraStudents[2]._id, type: 'found', title: 'Blue water bottle', description: 'Found in Seminar Hall 1 after the seminar.', location: 'Seminar Hall 1', contact: '9000000012', date: day(-1), status: 'open' },
  ]);
  await BudgetItem.create([
    { event: events[0]._id, createdBy: organizer._id, type: 'sponsor', title: 'Tech sponsor', sponsorName: 'EduTech Labs', amount: 50000, category: 'Sponsorship' },
    { event: events[0]._id, createdBy: organizer._id, type: 'income', title: 'Registration fees', amount: 39800, category: 'Tickets' },
    { event: events[0]._id, createdBy: organizer._id, type: 'expense', title: 'Stage and sound', amount: 25000, category: 'Production' },
  ]);
  await TeamPost.create([
    { author: student._id, event: events[1]._id, title: 'Need a UI designer for hackathon', description: 'Building a smart campus app. Looking for a Figma/React teammate.', skillsNeeded: ['React', 'Figma'], teamSize: 4, membersNeeded: 1 },
    { author: extraStudents[3]._id, event: events[7]._id, title: 'Backend developer wanted', description: 'Node.js developer for the web sprint.', skillsNeeded: ['Node.js', 'MongoDB'], teamSize: 3, membersNeeded: 1 },
  ]);
  await VenueBooking.create({
    venue: venues[0]._id, event: events[0]._id, bookedBy: organizer._id,
    title: 'TechFest main stage', startAt: day(7, 9), endAt: day(7, 17), status: 'approved',
  });
  await LoginActivity.create([
    { user: student._id, email: student.email, action: 'login', success: true, ip: '127.0.0.1' },
    { user: organizer._id, email: organizer.email, action: 'login', success: true, ip: '127.0.0.1' },
    { user: student._id, email: student.email, action: 'failed_login', success: false, ip: '127.0.0.1' },
  ]);
  await Session.create({
    user: student._id, jti: crypto.randomUUID(), ip: '127.0.0.1', userAgent: 'seed',
    lastSeenAt: new Date(), expiresAt: day(7),
  });

  return {
    seeded: true,
    users: { admin: admin.email, organizer: organizer.email, faculty: faculty.email, student: student.email },
    events: events.length, clubs: clubs.length, departments: departments.length,
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  connectDB()
    .then(() => seedDatabase({ clear: true }))
    .then(async (result) => { console.log('Seed complete:', result); await disconnectDB(); })
    .catch(async (err) => { console.error('Seed failed:', err); await disconnectDB().catch(() => {}); process.exit(1); });
}
