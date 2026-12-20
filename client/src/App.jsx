import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Award, BarChart3, Bell, CalendarDays, Compass, GraduationCap, HeartHandshake, Home, LayoutGrid, LogOut, Menu, Moon, ShieldCheck, Sparkles, Sun, Ticket, Trophy, Users, Building2, Vote, X } from 'lucide-react';
import { api, connectSocket, getList } from './api.js';
import { AppProvider, roleOf, useApp } from './ui.jsx';
import { LANGS } from './i18n.js';
import { CalendarPage, Certificates, Dashboard, Discover, EventDetail, Forgot, Landing, Login, MyEvents, Notifications, Profile, Register, Reset } from './pages.jsx';
const Assistant = lazy(() => import('./features.jsx').then(m => ({ default: m.Assistant })));
const Clubs = lazy(() => import('./features.jsx').then(m => ({ default: m.Clubs })));
const Leaderboard = lazy(() => import('./features.jsx').then(m => ({ default: m.Leaderboard })));
const LostFound = lazy(() => import('./features.jsx').then(m => ({ default: m.LostFound })));
const Polls = lazy(() => import('./features.jsx').then(m => ({ default: m.Polls })));
const Teams = lazy(() => import('./features.jsx').then(m => ({ default: m.Teams })));
const Venues = lazy(() => import('./features.jsx').then(m => ({ default: m.Venues })));
const Admin = lazy(() => import('./manage.jsx').then(m => ({ default: m.Admin })));
const Faculty = lazy(() => import('./manage.jsx').then(m => ({ default: m.Faculty })));
const Organizer = lazy(() => import('./manage.jsx').then(m => ({ default: m.Organizer })));

function navItems(t, user) {
  const role = roleOf(user);
  const items = [
    ['/app', t('home'), Home], ['/app/discover', t('discover'), Compass],
    ['/app/calendar', t('calendar'), CalendarDays], ['/app/my-events', t('myEvents'), Ticket],
    ['/app/assistant', t('assistant'), Sparkles], ['/app/leaderboard', t('leaderboard'), Trophy],
    ['/app/teams', t('teamFinder'), Users], ['/app/venues', t('venues'), Building2],
    ['/app/clubs', t('clubs'), LayoutGrid], ['/app/polls', t('polls'), Vote],
    ['/app/lost-found', t('lostFound'), HeartHandshake], ['/app/notifications', t('notifications'), Bell],
    ['/app/certificates', t('certificates'), Award],
  ];
  if (['organizer','admin'].includes(role)) items.push(['/app/manage', t('organizer'), BarChart3]);
  if (['faculty','admin'].includes(role)) items.push(['/app/faculty', t('faculty'), GraduationCap]);
  if (role === 'admin') items.push(['/app/admin', t('admin'), ShieldCheck]);
  items.push(['/app/profile', t('profile'), Users]);
  return items;
}
function HeaderControls() {
  const { lang, setLang, theme, setTheme, liveCount } = useApp();
  return <div className="flex items-center gap-2">
    {liveCount != null && <span className="chip chip-green hidden sm:inline-flex"><span className="live-dot"/> {liveCount} online</span>}
    <select className="input !w-auto !py-1.5 !text-sm font-semibold" value={lang} onChange={e=>setLang(e.target.value)} aria-label="Language">
      {LANGS.map(l=><option key={l.code} value={l.code}>{l.label}</option>)}
    </select>
    <button className="btn !p-2" onClick={()=>setTheme(theme==='dark'?'light':'dark')} aria-label="Toggle dark mode">
      {theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>
  </div>;
}
function PublicHeader() {
  const { user, t } = useApp();
  return <header className="sticky top-0 z-50 backdrop-blur-xl border-b" style={{borderColor:'var(--border)',background:'color-mix(in srgb, var(--bg) 82%, transparent)'}}>
    <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
      <Link to="/" className="font-display font-extrabold text-xl">🎓 Campus<span className="grad-text">Connect</span></Link>
      <div className="flex items-center gap-2"><HeaderControls/>
        {user ? <Link className="btn grad-btn" to="/app">{t('dashboard')}</Link>
        : <><Link className="btn" to="/login">{t('login')}</Link><Link className="btn grad-btn" to="/register">{t('register')}</Link></>}
      </div>
    </div></header>;
}
function Shell() {
  const { user, t, toast, clearAuth, setLiveCount } = useApp();
  const [moreOpen, setMoreOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const loc = useLocation(); const nav = useNavigate();
  const items = navItems(t, user);
  const bottom = items.slice(0, 4);

  useEffect(() => { setMoreOpen(false); window.scrollTo({top:0}); }, [loc.pathname]);
  useEffect(() => {
    getList('/notifications').then(l=>setUnread(l.filter(n=>!n.read&&!n.isRead).length)).catch(()=>{});
    const socket = connectSocket();
    if (!socket) return;
    const onPresence = (d) => setLiveCount(d?.count ?? d?.online ?? (Array.isArray(d)?d.length:null));
    const onNotif = (n) => { setUnread(u=>u+1); toast(n?.title || n?.message || 'New notification 🔔'); };
    socket.on('presence', onPresence); socket.on('live-users', onPresence); socket.on('online-count', onPresence);
    socket.on('notification', onNotif); socket.on('new-notification', onNotif);
    socket.on('event-updated', () => toast('An event was updated'));
    return () => socket.disconnect();
  }, []); // eslint-disable-line

  const logout = async () => { try { await api.post('/auth/logout'); } catch {} clearAuth(); nav('/login'); };
  const linkCls = ({isActive}) => `nav-link ${isActive?'active':''}`;

  return <div className="min-h-screen lg:grid lg:grid-cols-[264px_1fr]">
    {/* Desktop sidebar */}
    <aside className="hidden lg:flex flex-col sticky top-0 h-screen border-r p-4 overflow-y-auto" style={{borderColor:'var(--border)',background:'var(--card)'}}>
      <Link to="/app" className="font-display font-extrabold text-xl px-2 py-2">🎓 Campus<span className="grad-text">Connect</span></Link>
      <div className="card !rounded-2xl p-3 my-3 flex items-center gap-3">
        <span className="w-10 h-10 rounded-full grid place-items-center text-white font-bold shrink-0" style={{background:'linear-gradient(135deg,#7c3aed,#db2777)'}}>{(user?.name||'U')[0]}</span>
        <div className="min-w-0"><b className="block truncate text-sm">{user?.name}</b>
        <span className="chip">{roleOf(user)}</span></div>
      </div>
      <nav className="space-y-1 flex-1">
        {items.map(([to,label,Icon])=><NavLink key={to} to={to} end={to==='/app'} className={linkCls}>
          <Icon size={18}/>{label}
          {to==='/app/notifications'&&unread>0&&<span className="ml-auto chip chip-red">{unread}</span>}
        </NavLink>)}
      </nav>
      <button className="nav-link w-full !text-red-600" onClick={logout}><LogOut size={18}/>{t('logout')}</button>
    </aside>

    <div className="min-w-0">
      <header className="sticky top-0 z-40 backdrop-blur-xl border-b" style={{borderColor:'var(--border)',background:'color-mix(in srgb, var(--bg) 85%, transparent)'}}>
        <div className="h-16 px-4 sm:px-6 flex items-center justify-between gap-3 max-w-[1400px] mx-auto">
          <Link to="/app" className="font-display font-extrabold text-lg lg:hidden">🎓 Campus<span className="grad-text">Connect</span></Link>
          <span className="hidden lg:block text-sm font-semibold" style={{color:'var(--muted)'}}>{t('welcome')}, {user?.name}</span>
          <div className="flex items-center gap-2">
            <Link to="/app/notifications" className="btn !p-2 relative" aria-label={t('notifications')}><Bell size={18}/>
              {unread>0&&<span className="absolute -top-1 -right-1 chip chip-red !px-1.5">{unread}</span>}</Link>
            <HeaderControls/>
          </div>
        </div>
      </header>
      <main className="px-4 sm:px-6 py-6 pb-28 lg:pb-10 max-w-[1400px] mx-auto w-full">
        <Suspense fallback={<div className="skeleton h-64"/>}>
        <Routes>
          <Route index element={<Dashboard/>}/>
          <Route path="discover" element={<Discover/>}/>
          <Route path="events/:id" element={<EventDetail/>}/>
          <Route path="calendar" element={<CalendarPage/>}/>
          <Route path="my-events" element={<MyEvents/>}/>
          <Route path="assistant" element={<Assistant/>}/>
          <Route path="leaderboard" element={<Leaderboard/>}/>
          <Route path="teams" element={<Teams/>}/>
          <Route path="venues" element={<Venues/>}/>
          <Route path="clubs" element={<Clubs/>}/>
          <Route path="polls" element={<Polls/>}/>
          <Route path="lost-found" element={<LostFound/>}/>
          <Route path="notifications" element={<Notifications/>}/>
          <Route path="certificates" element={<Certificates/>}/>
          <Route path="manage" element={<Organizer/>}/>
          <Route path="faculty" element={<Faculty/>}/>
          <Route path="admin" element={<Admin/>}/>
          <Route path="profile" element={<Profile/>}/>
          <Route path="*" element={<Navigate to="/app" replace/>}/>
        </Routes>
        </Suspense>
      </main>
    </div>

    {/* Mobile bottom nav: Home / Discover / Calendar / My Events / More */}
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-50 border-t backdrop-blur-xl" style={{borderColor:'var(--border)',background:'color-mix(in srgb, var(--card) 92%, transparent)'}}>
      <div className="grid grid-cols-5">
        {bottom.map(([to,label,Icon])=><NavLink key={to} to={to} end={to==='/app'}
          className={({isActive})=>`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold ${isActive?'text-violet-600':''}`}
          style={({isActive})=>({color:isActive?'#7c3aed':'var(--muted)'})}>
          <Icon size={21}/>{label}</NavLink>)}
        <button className="flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold" style={{color:'var(--muted)'}}
          onClick={()=>setMoreOpen(true)} aria-label={t('more')}><Menu size={21}/>{t('more')}</button>
      </div>
    </nav>

    {/* More sheet — includes Assistant…Admin (role-gated), reachable on mobile */}
    {moreOpen&&<div className="modal-back !items-end !p-0 lg:hidden" onClick={()=>setMoreOpen(false)}>
      <div className="card w-full !rounded-b-none !rounded-t-3xl p-5 max-h-[86vh] overflow-y-auto fade-up" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-extrabold text-lg">{t('more')}</h3>
          <button className="btn !p-2" onClick={()=>setMoreOpen(false)} aria-label={t('close')}><X size={18}/></button>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {items.slice(4).map(([to,label,Icon])=><NavLink key={to} to={to}
            className="card !rounded-2xl p-4 flex flex-col items-center gap-2 text-center text-xs font-bold hover-lift">
            <span className="w-11 h-11 rounded-2xl grid place-items-center text-white" style={{background:'linear-gradient(135deg,#7c3aed,#db2777)'}}><Icon size={20}/></span>
            {label}{to==='/app/notifications'&&unread>0&&<span className="chip chip-red">{unread}</span>}
          </NavLink>)}
        </div>
        <button className="btn w-full justify-center mt-5 !text-red-600" onClick={logout}><LogOut size={17}/>{t('logout')}</button>
      </div></div>}
  </div>;
}
function Protected() {
  const { user } = useApp();
  if (!user && !localStorage.getItem('cc_token')) return <Navigate to="/login" replace/>;
  return <Shell/>;
}
export default function App() {
  return <AppProvider>
    <Routes>
      <Route path="/" element={<><PublicHeader/><Landing/></>}/>
      <Route path="/login" element={<Login/>}/>
      <Route path="/register" element={<Register/>}/>
      <Route path="/forgot" element={<Forgot/>}/>
      <Route path="/reset" element={<Reset/>}/>
      <Route path="/app/*" element={<Protected/>}/>
      <Route path="*" element={<Navigate to="/" replace/>}/>
    </Routes>
  </AppProvider>;
}
