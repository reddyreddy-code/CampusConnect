import axios from 'axios';
import { io } from 'socket.io-client';

const envUrl = import.meta.env.VITE_API_URL;
// In dev without .env, use Vite proxy (/api -> localhost:5000)
export const API_BASE = envUrl || '/api';
export const api = axios.create({ baseURL: API_BASE, timeout: 30000 });

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem('cc_token');
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});
api.interceptors.response.use(r => r, (err) => {
  if (err?.response?.status === 401 && !location.pathname.includes('/login')) {
    // keep token clearing to AuthProvider via event
    window.dispatchEvent(new CustomEvent('cc:unauthorized'));
  }
  return Promise.reject(err);
});

export const errMsg = (e, fallback = 'Something went wrong. Please try again.') =>
  e?.response?.data?.message || e?.response?.data?.error || e?.message || fallback;

export const idOf = (x) => (x && typeof x === 'object' ? (x._id || x.id || '') : (x || ''));
export const nameOf = (x) => {
  if (!x) return '—';
  if (typeof x === 'string') return x;
  return x.name || x.title || x.fullName || x.email || idOf(x) || '—';
};
/** Tolerant normalizer: arrays, {items}, {data}, {events}, {users}, etc. */
export function asArray(data, keys = []) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  const candidates = [...keys, 'items','data','results','events','users','registrations','participants','notifications','clubs','polls','venues','bookings','posts','certificates','payments','leaderboard','teams','lostFound','itemsList','records','history','liveUsers','departments','categories','announcements','media','favorites','recommendations'];
  for (const k of candidates) if (Array.isArray(data[k])) return data[k];
  // single object wrapped
  if (data._id || data.id || data.title) return [data];
  return [];
}
export const unwrap = (data) => data?.data ?? data?.item ?? data?.event ?? data?.user ?? data?.registration ?? data?.payment ?? data ?? {};
export async function getList(url, params, keys) {
  const { data } = await api.get(url, { params });
  return asArray(data, keys);
}
/** Try several plausible endpoints, return first success (for contract groups without exact paths). */
export async function tryGetList(urls, params) {
  let last;
  for (const u of urls) { try { return await getList(u, params); } catch (e) { last = e; if (e?.response?.status !== 404) throw e; } }
  throw last || new Error('Not available');
}
export async function tryGet(urls, params) {
  let last;
  for (const u of urls) { try { const { data } = await api.get(u, { params }); return unwrap(data); } catch (e) { last = e; if (e?.response?.status !== 404) throw e; } }
  throw last || new Error('Not available');
}
export function fmtDate(v, opts) {
  if (!v) return '—';
  const d = new Date(v); if (isNaN(d)) return String(v);
  return d.toLocaleDateString('en-IN', opts || { day:'numeric', month:'short', year:'numeric' });
}
export function fmtTime(v) {
  if (!v) return '';
  if (/^\d{1,2}:\d{2}/.test(String(v))) {
    const [h,m] = String(v).split(':').map(Number);
    const d = new Date(); d.setHours(h,m||0);
    return d.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'});
  }
  const d = new Date(v); return isNaN(d) ? String(v) : d.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'});
}
export const fmtDateTime = (v) => v ? `${fmtDate(v)} ${fmtTime(v)}`.trim() : '—';
export const money = (v) => `₹${Number(v||0).toLocaleString('en-IN')}`;
export function posterSrc(ev) {
  const p = ev?.posterUrl || ev?.poster || ev?.imageUrl || ev?.image;
  if (!p) return '';
  if (/^https?:|^data:|^blob:/.test(p)) return p;
  const origin = envUrl ? envUrl.replace(/\/api\/?$/,'') : '';
  return `${origin}${p.startsWith('/') ? '' : '/'}${p}`;
}
export async function downloadFile(url, filename) {
  const res = await api.get(url, { responseType: 'blob' });
  const blobUrl = URL.createObjectURL(res.data);
  const a = document.createElement('a'); a.href = blobUrl; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
}
export function connectSocket() {
  const token = localStorage.getItem('cc_token');
  if (!token) return null;
  const origin = envUrl ? envUrl.replace(/\/api\/?$/,'') : window.location.origin;
  try {
    return io(origin, { auth: { token }, transports: ['websocket','polling'], reconnectionAttempts: 5 });
  } catch { return null; }
}
export const CATEGORIES = ['Technical','Cultural','Sports','Workshop','Seminar','Hackathon','Club','Placement','Social','Other'];
