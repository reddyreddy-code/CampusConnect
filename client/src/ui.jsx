import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Heart, MapPin, Sparkles, Users, X } from 'lucide-react';
import { api, fmtDate, fmtTime, idOf, money, nameOf, posterSrc } from './api.js';
import { tFor } from './i18n.js';

export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export function AppProvider({ children }) {
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem('cc_user') || 'null'); } catch { return null; } });
  const [lang, setLangState] = useState(localStorage.getItem('cc_lang') || 'en');
  const [theme, setTheme] = useState(localStorage.getItem('cc_theme') || 'light');
  const [toasts, setToasts] = useState([]);
  const [liveCount, setLiveCount] = useState(null);
  const t = tFor(lang);

  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); localStorage.setItem('cc_theme', theme); }, [theme]);
  const setLang = (l) => { setLangState(l); localStorage.setItem('cc_lang', l); };
  const toast = useCallback((msg, kind = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts(x => [...x, { id, msg, kind }]);
    setTimeout(() => setToasts(x => x.filter(y => y.id !== id)), 4200);
  }, []);
  const saveAuth = useCallback((token, u) => {
    if (token) localStorage.setItem('cc_token', token);
    if (u) { localStorage.setItem('cc_user', JSON.stringify(u)); setUser(u); }
  }, []);
  const clearAuth = useCallback(() => { localStorage.removeItem('cc_token'); localStorage.removeItem('cc_user'); setUser(null); }, []);

  useEffect(() => {
    if (!localStorage.getItem('cc_token')) return;
    api.get('/auth/me').then(({ data }) => { const u = data.user || data.data || data; if (u && (u.email || u.name)) saveAuth(null, u); }).catch(() => {});
    const beat = () => api.post('/auth/heartbeat').catch(() => {});
    beat(); const iv = setInterval(beat, 60000);
    const onUnauth = () => clearAuth();
    window.addEventListener('cc:unauthorized', onUnauth);
    return () => { clearInterval(iv); window.removeEventListener('cc:unauthorized', onUnauth); };
  }, [saveAuth, clearAuth]);

  return <AppCtx.Provider value={{ user, setUser, saveAuth, clearAuth, lang, setLang, t, theme, setTheme, toast, liveCount, setLiveCount }}>
    {children}
    <div className="toast-wrap" aria-live="polite">{toasts.map(x => <div key={x.id} className={`toast ${x.kind}`}>{x.msg}</div>)}</div>
  </AppCtx.Provider>;
}

export const roleOf = (u) => String(u?.role || 'student').toLowerCase();
export const isStaff = (u) => ['admin','organizer','faculty'].includes(roleOf(u));

export function PageHead({ title, sub, action }) {
  return <div className="flex flex-wrap items-end justify-between gap-3 mb-5 fade-up">
    <div><h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">{title}</h1>
    {sub && <p className="text-sm mt-1" style={{color:'var(--muted)'}}>{sub}</p>}</div>{action}</div>;
}
export function SkeletonGrid({ n = 6 }) {
  return <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{Array.from({length:n}).map((_,i)=><div key={i} className="skeleton h-52"/>)}</div>;
}
export function Empty({ title, sub, action }) {
  const { t } = useApp();
  return <div className="card p-10 text-center fade-up">
    <div className="mx-auto w-14 h-14 rounded-2xl grid place-items-center mb-3" style={{background:'rgba(124,58,237,.12)'}}><Sparkles className="text-violet-600"/></div>
    <h3 className="font-display font-bold text-lg">{title || t('empty')}</h3>
    {sub && <p className="text-sm mt-1" style={{color:'var(--muted)'}}>{sub}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>;
}
export function ErrorBox({ msg, retry }) {
  const { t } = useApp();
  return <div className="card p-6 text-center border-red-300">
    <p className="font-semibold text-red-600">{msg || t('error')}</p>
    <p className="text-sm mt-1" style={{color:'var(--muted)'}}>{t('backendHint')}</p>
    {retry && <button className="btn mt-4" onClick={retry}>Retry</button>}
  </div>;
}
export function Modal({ open, onClose, title, children, wide }) {
  if (!open) return null;
  return <div className="modal-back" onClick={onClose}>
    <div className={`card w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[92vh] overflow-y-auto p-5 sm:p-6 fade-up`} onClick={e=>e.stopPropagation()} role="dialog" aria-label={title}>
      <div className="flex items-center justify-between mb-4"><h3 className="font-display font-bold text-lg">{title}</h3>
      <button className="btn !p-2" onClick={onClose} aria-label="Close"><X size={18}/></button></div>
      {children}
    </div></div>;
}
export function Field({ label, children }) {
  return <label className="block"><span className="label">{label}</span>{children}</label>;
}
export function StatusChip({ status }) {
  const s = String(status || 'pending').toLowerCase();
  const cls = ['approved','confirmed','present','paid','live','active','completed','resolved','published'].includes(s) ? 'chip-green'
    : ['rejected','cancelled','canceled','absent','failed','blocked','refunded'].includes(s) ? 'chip-red'
    : ['pending','waitlist','draft','upcoming'].includes(s) ? 'chip-amber' : '';
  return <span className={`chip ${cls}`}>{s.replace(/_/g,' ')}</span>;
}
export function CountUp({ value, suffix = '' }) {
  const [n, setN] = useState(0); const ref = useRef();
  useEffect(() => {
    const target = Number(value) || 0; let raf; const start = performance.now();
    const tick = (now) => { const p = Math.min(1, (now-start)/900); setN(Math.round(target * (1-Math.pow(1-p,3)))); if (p<1) raf=requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span ref={ref}>{n.toLocaleString('en-IN')}{suffix}</span>;
}
export function StatCard({ icon: Icon, label, value, sub, live }) {
  return <div className="card p-5 hover-lift">
    <div className="flex items-center justify-between"><span className="w-10 h-10 rounded-xl grid place-items-center text-white" style={{background:'linear-gradient(135deg,#7c3aed,#db2777)'}}>{Icon && <Icon size={19}/>}</span>
    {live && <span className="live-dot" title="Live"/>}</div>
    <div className="font-display text-3xl font-extrabold mt-3"><CountUp value={value}/></div>
    <div className="text-sm font-semibold" style={{color:'var(--muted)'}}>{label}</div>
    {sub && <div className="text-xs mt-1" style={{color:'var(--muted)'}}>{sub}</div>}
  </div>;
}
export function EventCard({ ev, fav, onFav }) {
  const { t } = useApp();
  const poster = posterSrc(ev);
  const cap = Number(ev.capacity || 0), reg = Number(ev.registeredCount ?? ev.registrationsCount ?? 0);
  const left = cap ? Math.max(0, cap - reg) : null;
  return <article className="card overflow-hidden hover-lift flex flex-col">
    <div className="relative h-40" style={{background:'linear-gradient(135deg,#312e81,#7c3aed 55%,#db2777)'}}>
      {poster && <img src={poster} alt="" className="absolute inset-0 w-full h-full object-cover" onError={e=>{e.currentTarget.style.display='none'}}/>}
      <div className="absolute inset-0" style={{background:'linear-gradient(to top,rgba(5,8,20,.55),transparent 55%)'}}/>
      <span className="chip absolute top-3 left-3 !bg-white/90">{ev.category || 'Event'}</span>
      {String(ev.streamStatus||'').toLowerCase()==='live' && <span className="chip chip-red absolute top-3 right-14"><span className="live-dot"/> LIVE</span>}
      {onFav && <button aria-label="Favorite" onClick={(e)=>{e.preventDefault();onFav(ev);}} className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full grid place-items-center bg-white/90 shadow">
        <Heart size={17} className={fav ? 'fill-pink-600 text-pink-600' : 'text-slate-600'}/></button>}
      <div className="absolute bottom-3 left-3 text-white text-xs font-bold flex items-center gap-1"><CalendarDays size={14}/>{fmtDate(ev.date || ev.startTime)} {fmtTime(ev.startTime)}</div>
    </div>
    <div className="p-4 flex flex-col gap-2 flex-1">
      <Link to={`/app/events/${idOf(ev)}`} className="font-display font-bold text-lg leading-snug hover:text-violet-600">{ev.title || 'Untitled event'}</Link>
      <p className="text-sm line-clamp-2" style={{color:'var(--muted)'}}>{ev.description || ''}</p>
      <div className="text-xs flex flex-wrap gap-x-3 gap-y-1" style={{color:'var(--muted)'}}>
        <span className="inline-flex items-center gap-1"><MapPin size={13}/>{nameOf(ev.venue)}</span>
        <span className="inline-flex items-center gap-1"><Users size={13}/>{reg}{cap?`/${cap}`:''}</span>
        <span>{nameOf(ev.club || ev.department)}</span>
      </div>
      <div className="mt-auto pt-2 flex items-center justify-between">
        <span className="font-extrabold">{Number(ev.fee||0) ? money(ev.fee) : t('free')}</span>
        {left !== null && <span className={`chip ${left===0?'chip-red':left<=10?'chip-amber':'chip-green'}`}>{left===0?t('full'):`${left} ${t('seatsLeft')}`}</span>}
        <Link className="btn grad-btn !py-2" to={`/app/events/${idOf(ev)}`}>{t('registerNow')}</Link>
      </div>
    </div>
  </article>;
}
export function useFetch(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true, error: '' }));
    try { const data = await fn(); setState({ data, loading: false, error: '' }); }
    catch (e) { setState({ data: null, loading: false, error: e?.response?.data?.message || e.message || 'Failed to load' }); }
  }, deps); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (d) => setState(s => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}
export const inputCls = 'input';
