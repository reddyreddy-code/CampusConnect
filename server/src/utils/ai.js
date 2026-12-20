import { Event, Club, Venue } from '../models/index.js';
import { escapeRegex } from './helpers.js';

export const LANGUAGES = ['en', 'te', 'hi', 'kn'];
export const normalizeLanguage = (l) => {
  const v = String(l || 'en').toLowerCase();
  if (v.startsWith('te') || v.includes('telugu')) return 'te';
  if (v.startsWith('hi') || v.includes('hindi')) return 'hi';
  if (v.startsWith('kn') || v.includes('kannada')) return 'kn';
  return 'en';
};

const CATEGORY_KEYWORDS = [
  ['Hackathon', ['hackathon', 'hack', 'coding contest', 'buildathon']],
  ['Workshop', ['workshop', 'hands-on', 'bootcamp', 'training', 'masterclass']],
  ['Technical', ['coding', 'programming', 'ai', 'ml', 'data', 'robotics', 'iot', 'software', 'tech', 'seminar', 'lecture']],
  ['Cultural', ['dance', 'music', 'singing', 'drama', 'cultural', 'fashion', 'art']],
  ['Sports', ['cricket', 'football', 'basketball', 'sports', 'tournament', 'athletics', 'chess']],
  ['Career', ['placement', 'career', 'internship', 'resume', 'interview', 'job']],
  ['Fest', ['fest', 'festival', 'carnival', 'celebration']],
];
export function categorizeText(text = '') {
  const t = text.toLowerCase();
  let best = { category: 'General', confidence: 0.4 };
  for (const [category, words] of CATEGORY_KEYWORDS) {
    const hits = words.filter((w) => t.includes(w)).length;
    if (hits && 0.55 + hits * 0.15 > best.confidence) best = { category, confidence: Math.min(0.95, 0.55 + hits * 0.15) };
  }
  return best;
}
export function describeEvent({ title = 'Campus Event', category = 'General', keywords = [], venue = '', department = '' }) {
  const kw = Array.isArray(keywords) ? keywords.join(', ') : String(keywords || '');
  return `${title} is an exciting ${category.toLowerCase()} event${department ? ` from the ${department} department` : ''}${venue ? ` at ${venue}` : ''}. ` +
    `Join fellow students for a memorable campus experience${kw ? ` focused on ${kw}` : ''}. ` +
    `Participants will learn, collaborate and showcase their talent, with certificates and prizes for outstanding performers. ` +
    `Register early on CampusConnect to secure your seat!`;
}

export async function searchEvents(query = '', limit = 5) {
  const terms = String(query).split(/\s+/).filter((w) => w.length > 2).slice(0, 6);
  const filter = { status: 'approved' };
  if (terms.length) {
    const rx = terms.map((t) => new RegExp(escapeRegex(t), 'i'));
    filter.$or = rx.flatMap((r) => [{ title: r }, { description: r }, { category: r }, { department: r }, { club: r }, { tags: r }, { venue: r }]);
  }
  let events = await Event.find(filter).sort({ startDate: 1 }).limit(limit).lean();
  if (!events.length && terms.length) {
    events = await Event.find({ status: 'approved', startDate: { $gte: new Date() } }).sort({ registrationsCount: -1 }).limit(limit).lean();
  }
  return events;
}

const STRINGS = {
  en: { found: 'Here are events that match your request', none: 'I could not find a matching event yet. Here are popular upcoming events', clubs: 'Clubs you can join', venues: 'Venues on campus', help: 'You can ask me about upcoming events, hackathons, workshops, clubs, venues or registration deadlines.', on: 'on', at: 'at', fee: 'fee', free: 'free' },
  te: { found: 'Meeru adigina daniki saripoye events ivvi', none: 'Saripoye event inka dorakaledu. Popular upcoming events ivvi', clubs: 'Meeru join avagala clubs', venues: 'Campus lo venues', help: 'Upcoming events, hackathons, workshops, clubs, venues leda registration deadlines gurinchi nannu adagandi.', on: 'na', at: 'lo', fee: 'fee', free: 'free' },
  hi: { found: 'Aapke sawal se milte-julte events ye hain', none: 'Abhi koi matching event nahi mila. Popular upcoming events ye hain', clubs: 'Aap in clubs ko join kar sakte hain', venues: 'Campus ke venues', help: 'Aap mujhse upcoming events, hackathons, workshops, clubs, venues ya registration deadlines ke baare mein pooch sakte hain.', on: 'ko', at: 'par', fee: 'fee', free: 'free' },
  kn: { found: 'Nimma kelikege hondikolluva events ivu', none: 'Hondikolluva event innu sikkilla. Popular upcoming events ivu', clubs: 'Neevu serabahudada clubs', venues: 'Campus nalli venues', help: 'Upcoming events, hackathons, workshops, clubs, venues athava registration deadlines bagge nannannu kelabahudu.', on: 'randu', at: 'nalli', fee: 'fee', free: 'free' },
};
const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export async function dbGroundedReply(message = '', language = 'en') {
  const lang = normalizeLanguage(language);
  const s = STRINGS[lang];
  const lower = message.toLowerCase();
  const events = await searchEvents(message, 5);
  let reply;
  if (/\b(club|society|join)\b/.test(lower)) {
    const clubs = await Club.find().limit(6).lean();
    reply = `${s.clubs}: ${clubs.map((c) => c.name).join(', ')}.`;
  } else if (/\b(venue|hall|auditorium|where)\b/.test(lower) && !events.length) {
    const venues = await Venue.find().limit(6).lean();
    reply = `${s.venues}: ${venues.map((v) => v.name).join(', ')}.`;
  } else if (events.length) {
    const lines = events.map((e) => `• ${e.title} ${s.on} ${fmtDate(e.startDate)} ${s.at} ${e.venue} (${e.fee ? `${s.fee} ₹${e.fee}` : s.free})`);
    reply = `${s.found}:\n${lines.join('\n')}`;
  } else {
    reply = `${s.none}. ${s.help}`;
  }
  return { reply, events, language: lang };
}

/** Optional external OpenAI-compatible chat; falls back to DB-grounded reply. */
export async function assistantReply(message = '', language = 'en', user = null) {
  const lang = normalizeLanguage(language);
  const { AI_API_URL, AI_API_KEY, AI_MODEL } = process.env;
  const grounded = await dbGroundedReply(message, lang);
  if (AI_API_URL && AI_API_KEY) {
    try {
      const context = grounded.events.map((e) => `${e.title} | ${fmtDate(e.startDate)} | ${e.venue} | fee ₹${e.fee || 0} | ${e.category}`).join('\n');
      const res = await fetch(AI_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AI_API_KEY}` },
        body: JSON.stringify({
          model: AI_MODEL || 'gpt-4o-mini',
          messages: [
            { role: 'system', content: `You are Chiku, the CampusConnect assistant. Reply in language code "${lang}" (te/hi/kn may use Roman script if the user did). Use only these real events when relevant:\n${context}` },
            { role: 'user', content: message },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data.choices?.[0]?.message?.content || data.reply || data.output_text;
        if (text) return { reply: text, events: grounded.events, language: lang, source: 'external-ai' };
      }
    } catch { /* fall through to grounded reply */ }
  }
  return { ...grounded, source: 'db-fallback' };
}
