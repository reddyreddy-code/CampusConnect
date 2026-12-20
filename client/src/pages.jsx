import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { ArrowRight, Award, Bell, CalendarDays, Check, ChevronLeft, ChevronRight, Download, Heart, MapPin, Play, Printer, QrCode, Search, Share2, Sparkles, Star, Ticket, Trophy, Users, Video } from 'lucide-react';
import { api, asArray, CATEGORIES, downloadFile, errMsg, fmtDate, fmtDateTime, fmtTime, getList, idOf, money, nameOf, posterSrc, tryGetList, unwrap } from './api.js';
import { Empty, ErrorBox, EventCard, Field, Modal, PageHead, SkeletonGrid, StatCard, StatusChip, useApp, useFetch, roleOf } from './ui.jsx';

const DEMOS = [
  ['Admin','admin@campusconnect.edu','Admin@123'], ['Organizer','organizer@campusconnect.edu','Organizer@123'],
  ['Faculty','faculty@campusconnect.edu','Faculty@123'], ['Student','student@campusconnect.edu','Student@123'],
];

/* ---------------- Landing ---------------- */
export function Landing() {
  const { user, t } = useApp();
  const ev = useFetch(() => getList('/events').catch(() => []), []);
  const events = (ev.data || []).slice(0, 6);
  const cats = CATEGORIES.slice(0, 8);
  return <div>
    <section className="aurora relative">
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-16 grid lg:grid-cols-2 gap-10 items-center">
        <div className="fade-up">
          <span className="chip"><Sparkles size={13}/> Smart College Event Platform</span>
          <h1 className="font-display text-4xl sm:text-6xl font-extrabold leading-[1.05] mt-4">Every campus moment,<br/><span className="grad-text">one tap away.</span></h1>
          <p className="mt-4 text-lg max-w-xl" style={{color:'var(--muted)'}}>Discover fests, hackathons, workshops and club events. Register solo or as a team, get a QR ticket, find teammates, book venues — with Chiku, your multilingual AI assistant.</p>
          <div className="flex flex-wrap gap-3 mt-7">
            <Link className="btn grad-btn !px-6 !py-3" to={user ? '/app/discover' : '/register'}>Explore events <ArrowRight size={17}/></Link>
            <Link className="btn !px-6 !py-3" to={user ? '/app' : '/login'}>{user ? t('dashboard') : t('login')}</Link>
          </div>
          <div className="flex gap-6 mt-8 text-sm font-semibold" style={{color:'var(--muted)'}}>
            <span><b className="text-xl" style={{color:'var(--text)'}}>{(ev.data||[]).length || '—'}</b> live events</span>
            <span><b className="text-xl" style={{color:'var(--text)'}}>4</b> languages</span>
            <span><b className="text-xl" style={{color:'var(--text)'}}>QR</b> entry</span>
          </div>
        </div>
        <div className="relative hidden md:block">
          <div className="ticket p-7 floaty shadow-glow">
            <div className="flex justify-between items-start"><div><p className="text-xs tracking-widest opacity-80">CAMPUSCONNECT PASS</p>
            <h3 className="font-display text-2xl font-extrabold mt-1">Your next big stage moment</h3></div><QrCode size={54}/></div>
            <div className="border-t border-dashed border-white/50 mt-6 pt-4 grid grid-cols-3 gap-3 text-sm">
              <span>Discover</span><span>Register</span><span>Scan &amp; enter</span></div>
          </div>
          <div className="card p-4 mt-5 flex items-center gap-3 fade-up"><span className="live-dot"/><p className="text-sm font-semibold">Live registrations, presence &amp; notifications via Socket.IO</p></div>
        </div>
      </div>
      <div className="relative overflow-hidden py-3 border-y" style={{borderColor:'var(--border)'}}>
        <div className="marquee flex gap-8 whitespace-nowrap font-display font-bold" style={{color:'var(--muted)'}}>
          {[...cats, ...cats].map((c,i)=><span key={i}>✦ {c}</span>)}
        </div>
      </div>
    </section>

    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
      <div className="flex items-end justify-between mb-5"><h2 className="font-display text-2xl sm:text-3xl font-extrabold">{t('featured')}</h2>
      <Link className="btn" to={user ? '/app/discover' : '/login'}>{t('viewAll')}</Link></div>
      {ev.loading ? <SkeletonGrid/> : events.length
        ? <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 stagger">{events.map(e=><EventCard key={idOf(e)} ev={e}/>)}</div>
        : <Empty title="Events will appear here" sub="Start the backend (port 5000) and seed demo data to see featured events."/>}
    </section>

    <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12">
      <h2 className="font-display text-2xl font-extrabold mb-5">Categories</h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 stagger">
        {cats.map((c,i)=><Link key={c} to={user?`/app/discover?category=${encodeURIComponent(c)}`:'/login'} className="card p-5 hover-lift font-display font-bold">
          <span className="text-2xl">{['💻','🎭','🏆','🛠️','🎤','⚡','🎯','💼'][i]}</span><div className="mt-2">{c}</div></Link>)}
      </div>
    </section>

    <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-16 grid md:grid-cols-3 gap-4 stagger">
      {[['1 · Discover','Natural-language search: “free hackathon this weekend” — Chiku understands English, Telugu, Hindi & Kannada.'],
        ['2 · Register','Solo or team registration with instant QR ticket, demo UPI payment and receipt.'],
        ['3 · Attend & shine','Scan-in attendance, certificates, leaderboard badges and club community — all in one place.']]
        .map(([h,b])=><div key={h} className="card p-6 hover-lift"><h3 className="font-display font-bold text-lg grad-text">{h}</h3><p className="text-sm mt-2" style={{color:'var(--muted)'}}>{b}</p></div>)}
    </section>
    <footer className="border-t py-8 text-center text-sm" style={{borderColor:'var(--border)',color:'var(--muted)'}}>
      CampusConnect · React + Node + MongoDB · Demo payments &amp; external streams are clearly labeled.</footer>
  </div>;
}

/* ---------------- Auth ---------------- */
function AuthShell({ title, sub, children }) {
  return <div className="aurora min-h-screen grid place-items-center px-4 py-10">
    <div className="relative card w-full max-w-md p-6 sm:p-8 fade-up">
      <Link to="/" className="font-display font-extrabold text-xl">Campus<span className="grad-text">Connect</span></Link>
      <h1 className="font-display text-2xl font-extrabold mt-5">{title}</h1>
      <p className="text-sm mt-1 mb-6" style={{color:'var(--muted)'}}>{sub}</p>{children}
    </div></div>;
}
export function Login() {
  const { saveAuth, toast, t } = useApp(); const nav = useNavigate();
  const [form, setForm] = useState({ email:'', password:'' }); const [busy, setBusy] = useState('');
  const doLogin = async (email, password, label) => {
    setBusy(label || 'login');
    try { const { data } = await api.post('/auth/login', { email, password });
      saveAuth(data.token || data.data?.token, data.user || data.data?.user || data.data);
      toast(`${t('welcome')}!`); nav('/app');
    } catch (e) { toast(errMsg(e, 'Login failed. Is the backend running?'), 'err'); } finally { setBusy(''); }
  };
  return <AuthShell title={t('welcome') + ' back'} sub="Login to discover and register for campus events.">
    <form className="space-y-4" onSubmit={e=>{e.preventDefault();doLogin(form.email, form.password);}}>
      <Field label={t('email')}><input className="input" type="email" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="you@college.edu"/></Field>
      <Field label={t('password')}><input className="input" type="password" required value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder="••••••••"/></Field>
      <button className="btn grad-btn w-full justify-center !py-3" disabled={!!busy}>{busy==='login' ? t('loading') : t('login')}</button>
    </form>
    <div className="flex justify-between text-sm mt-4"><Link className="font-semibold text-violet-600" to="/forgot">Forgot password?</Link>
    <Link className="font-semibold text-violet-600" to="/register">Create account</Link></div>
    <div className="mt-7"><p className="label">{t('demoLogin')} (seeded demo accounts)</p>
      <div className="grid grid-cols-2 gap-2">{DEMOS.map(([label,email,pw])=>
        <button key={email} className="btn justify-center" disabled={!!busy} onClick={()=>doLogin(email,pw,label)}>
          {busy===label ? '…' : label}</button>)}</div>
      <p className="text-xs mt-2" style={{color:'var(--muted)'}}>Demo credentials are for local seeded data only.</p></div>
  </AuthShell>;
}
export function Register() {
  const { saveAuth, toast, t } = useApp(); const nav = useNavigate();
  const [f, setF] = useState({ name:'', email:'', password:'', role:'student', department:'', year:'', phone:'' }); const [busy,setBusy]=useState(false);
  const set = k => e => setF({...f,[k]:e.target.value});
  return <AuthShell title="Create your account" sub="Join CampusConnect in under a minute.">
    <form className="space-y-4" onSubmit={async e=>{e.preventDefault();setBusy(true);
      try{ const {data}=await api.post('/auth/register',f);
        if (data.token) { saveAuth(data.token, data.user||data.data); nav('/app'); }
        else { toast('Account created. Please login.'); nav('/login'); }
      }catch(err){toast(errMsg(err),'err');}finally{setBusy(false);}}}>
      <Field label={t('name')}><input className="input" required value={f.name} onChange={set('name')}/></Field>
      <Field label={t('email')}><input className="input" type="email" required value={f.email} onChange={set('email')}/></Field>
      <Field label={t('password')}><input className="input" type="password" required minLength={6} value={f.password} onChange={set('password')}/></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Role"><select className="input" value={f.role} onChange={set('role')}>
          <option value="student">Student</option><option value="organizer">Organizer</option><option value="faculty">Faculty</option></select></Field>
        <Field label="Year"><input className="input" value={f.year} onChange={set('year')} placeholder="2"/></Field>
        <Field label={t('departments')}><input className="input" value={f.department} onChange={set('department')} placeholder="CSE / AIML"/></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')}/></Field>
      </div>
      <button className="btn grad-btn w-full justify-center !py-3" disabled={busy}>{busy?t('loading'):t('register')}</button>
    </form>
    <p className="text-sm mt-4">Already have an account? <Link className="font-semibold text-violet-600" to="/login">{t('login')}</Link></p>
  </AuthShell>;
}
export function Forgot() {
  const { toast } = useApp(); const [email,setEmail]=useState(''); const [sent,setSent]=useState(null);
  return <AuthShell title="Forgot password" sub="We will send a reset link / token to your email.">
    <form className="space-y-4" onSubmit={async e=>{e.preventDefault();
      try{ const {data}=await api.post('/auth/forgot-password',{email}).catch(()=>api.post('/auth/forgot',{email}));
        setSent(data); toast('If that email exists, reset instructions were sent.');
      }catch(err){toast(errMsg(err),'err');}}}>
      <Field label="Email"><input className="input" type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></Field>
      <button className="btn grad-btn w-full justify-center !py-3">Send reset link</button>
    </form>
    {sent?.resetToken && <p className="text-xs mt-3 break-all">Dev reset token: <b>{sent.resetToken}</b> — <Link className="text-violet-600 font-bold" to={`/reset?token=${sent.resetToken}`}>reset now</Link></p>}
    <p className="text-sm mt-4"><Link className="font-semibold text-violet-600" to="/login">Back to login</Link></p>
  </AuthShell>;
}
export function Reset() {
  const { toast } = useApp(); const nav=useNavigate(); const [sp]=useSearchParams();
  const [token,setToken]=useState(sp.get('token')||''); const [password,setPassword]=useState('');
  return <AuthShell title="Reset password" sub="Enter your reset token and a new password.">
    <form className="space-y-4" onSubmit={async e=>{e.preventDefault();
      try{ await api.post('/auth/reset-password',{token,password}).catch(()=>api.post('/auth/reset',{token,password}));
        toast('Password reset. Please login.'); nav('/login');
      }catch(err){toast(errMsg(err),'err');}}}>
      <Field label="Reset token"><input className="input" required value={token} onChange={e=>setToken(e.target.value)}/></Field>
      <Field label="New password"><input className="input" type="password" required minLength={6} value={password} onChange={e=>setPassword(e.target.value)}/></Field>
      <button className="btn grad-btn w-full justify-center !py-3">Reset password</button>
    </form></AuthShell>;
}

/* ---------------- Dashboard / Discover ---------------- */
function Section({ title, to, children }) {
  const { t } = useApp();
  return <section className="mb-8"><div className="flex items-center justify-between mb-3">
    <h2 className="font-display text-xl font-extrabold">{title}</h2>{to && <Link className="text-sm font-bold text-violet-600" to={to}>{t('viewAll')}</Link>}</div>{children}</section>;
}
const Grid = ({ items, favIds, onFav }) => items?.length
  ? <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 stagger">{items.map(e=><EventCard key={idOf(e)} ev={e} fav={favIds?.has(idOf(e))} onFav={onFav}/>)}</div>
  : null;

export function useFavorites() {
  const { toast } = useApp(); const [favIds,setFavIds]=useState(new Set());
  useEffect(()=>{ getList('/me/favorites').then(l=>setFavIds(new Set(l.map(x=>idOf(x.event||x))))).catch(()=>{}); },[]);
  const toggle = async (ev) => {
    const id=idOf(ev); const has=favIds.has(id);
    setFavIds(s=>{const n=new Set(s); has?n.delete(id):n.add(id); return n;});
    try{ await api.post(`/events/${id}/favorite`); }catch(e){ toast(errMsg(e),'err');
      setFavIds(s=>{const n=new Set(s); has?n.add(id):n.delete(id); return n;}); }
  };
  return { favIds, toggle };
}

export function Dashboard() {
  const { user, t, liveCount } = useApp(); const { favIds, toggle } = useFavorites();
  const all = useFetch(()=>getList('/events'),[]);
  const rec = useFetch(()=>getList('/events/recommendations/me').catch(()=>tryGetList(['/ai/recommendations','/events/recommendations'])).catch(()=>[]),[]);
  const regs = useFetch(()=>getList('/me/registrations').catch(()=>[]),[]);
  const notifs = useFetch(()=>getList('/notifications').catch(()=>[]),[]);
  const events = all.data||[]; const todayStr = new Date().toDateString();
  const today = events.filter(e=>new Date(e.date||e.startTime).toDateString()===todayStr);
  const trending = [...events].sort((a,b)=>(b.registeredCount||0)-(a.registeredCount||0)).slice(0,3);
  const recent = [...events].sort((a,b)=>new Date(b.createdAt||b.date)-new Date(a.createdAt||a.date)).slice(0,3);
  const favEvents = events.filter(e=>favIds.has(idOf(e)));
  if (all.loading) return <><PageHead title={t('dashboard')}/><SkeletonGrid/></>;
  if (all.error) return <><PageHead title={t('dashboard')}/><ErrorBox msg={all.error} retry={all.reload}/></>;
  return <div className="page-enter">
    <PageHead title={`${t('welcome')}, ${user?.name?.split(' ')[0]||'there'} 👋`} sub="Your campus, live — events, tickets and updates in one place."
      action={<Link className="btn grad-btn" to="/app/assistant"><Sparkles size={16}/> {t('assistant')}</Link>}/>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8 stagger">
      <StatCard icon={CalendarDays} label="Events available" value={events.length}/>
      <StatCard icon={Ticket} label={t('myEvents')} value={(regs.data||[]).length}/>
      <StatCard icon={Heart} label={t('favorites')} value={favIds.size}/>
      <StatCard icon={Bell} label={t('notifications')} value={(notifs.data||[]).filter(n=>!n.read&&!n.isRead).length} live={liveCount!=null} sub={liveCount!=null?`${liveCount} online now`:''}/>
    </div>
    {today.length>0 && <Section title={`🔴 ${t('today')}`}><Grid items={today.slice(0,3)} favIds={favIds} onFav={toggle}/></Section>}
    <Section title={`🔥 ${t('trending')}`} to="/app/discover"><Grid items={trending} favIds={favIds} onFav={toggle}/>{!trending.length&&<Empty sub={t('noEvents')}/>}</Section>
    {(rec.data||[]).length>0 && <Section title={`✨ ${t('recommended')}`}><Grid items={(rec.data||[]).slice(0,3)} favIds={favIds} onFav={toggle}/></Section>}
    {favEvents.length>0 && <Section title={`❤️ ${t('favorites')}`}><Grid items={favEvents.slice(0,3)} favIds={favIds} onFav={toggle}/></Section>}
    <Section title={t('recent')} to="/app/discover"><Grid items={recent} favIds={favIds} onFav={toggle}/></Section>
    {(notifs.data||[]).length>0 && <Section title={t('notifications')} to="/app/notifications">
      <div className="card divide-y" style={{borderColor:'var(--border)'}}>{(notifs.data||[]).slice(0,4).map(n=>
        <div key={idOf(n)} className="p-4 flex gap-3"><Bell className="text-violet-600 shrink-0" size={18}/>
        <div><p className="font-semibold text-sm">{n.title||n.message||'Update'}</p><p className="text-xs" style={{color:'var(--muted)'}}>{n.body||n.description||''} · {fmtDateTime(n.createdAt)}</p></div></div>)}</div></Section>}
  </div>;
}

export function Discover() {
  const { t, toast, lang } = useApp(); const [sp]=useSearchParams(); const { favIds, toggle } = useFavorites();
  const [q,setQ]=useState(''); const [cat,setCat]=useState(sp.get('category')||''); const [when,setWhen]=useState('');
  const [aiBusy,setAiBusy]=useState(false); const [aiNote,setAiNote]=useState('');
  const list = useFetch(()=>getList('/events',{search:q||undefined,category:cat||undefined}),[cat]);
  let items=list.data||[];
  if (q && !list.loading) { const s=q.toLowerCase(); const local=items.filter(e=>JSON.stringify(e).toLowerCase().includes(s)); if(local.length) items=local; }
  if (when) { const now=new Date(); items=items.filter(e=>{const d=new Date(e.date||e.startTime);
    if(when==='today')return d.toDateString()===now.toDateString();
    if(when==='week')return d>=now&&d<=new Date(now.getTime()+7*864e5);
    if(when==='month')return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear();
    if(when==='free')return !Number(e.fee||0); return true;}); }
  const aiSearch = async () => {
    if(!q.trim())return; setAiBusy(true); setAiNote('');
    try{ const {data}=await api.post('/ai/search',{query:q,language:lang});
      const found=asArray(data); const msg=data.message||data.summary||data.explanation||'';
      if(found.length){ list.setData(found); setAiNote(msg||`Chiku found ${found.length} matching event(s).`); }
      else { setAiNote(msg||'Chiku could not match that — showing keyword results.'); list.reload(); }
    }catch(e){ toast(errMsg(e,'AI search unavailable — using keyword search.'),'err'); list.reload(); }
    finally{setAiBusy(false);}
  };
  return <div className="page-enter">
    <PageHead title={t('discover')} sub="Search naturally — try “free hackathon this weekend” or ask in Telugu / Hindi / Kannada."/>
    <div className="card p-4 mb-5 fade-up">
      <div className="flex gap-2"><div className="relative flex-1"><Search className="absolute left-3 top-3" size={18} style={{color:'var(--muted)'}}/>
        <input className="input !pl-10" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e=>e.key==='Enter'&&aiSearch()} placeholder="Search events, clubs, venues…"/></div>
        <button className="btn grad-btn" onClick={aiSearch} disabled={aiBusy}><Sparkles size={16}/>{aiBusy?'…':'AI Search'}</button></div>
      {aiNote && <p className="text-sm mt-3 font-semibold text-violet-600">✨ {aiNote}</p>}
      <div className="flex gap-2 mt-4 overflow-x-auto scrollbar-none pb-1">
        {['',...CATEGORIES].map(c=><button key={c||'all'} onClick={()=>setCat(c)} className={`btn !py-1.5 whitespace-nowrap ${cat===c?'grad-btn':''}`}>{c||'All'}</button>)}
      </div>
      <div className="flex gap-2 mt-2 flex-wrap">
        {[['','Any time'],['today','Today'],['week','This week'],['month','This month'],['free','Free']].map(([v,l])=>
          <button key={v} onClick={()=>setWhen(v)} className={`chip !py-1.5 !px-3 ${when===v?'!bg-violet-600 !text-white':''}`}>{l}</button>)}
      </div>
    </div>
    {list.loading?<SkeletonGrid/>:list.error?<ErrorBox msg={list.error} retry={list.reload}/>
      :items.length?<Grid items={items} favIds={favIds} onFav={toggle}/>
      :<Empty title={t('noEvents')} action={<button className="btn" onClick={()=>{setQ('');setCat('');setWhen('');}}>Clear filters</button>}/>}
  </div>;
}

/* ---------------- Event detail ---------------- */
export function EventDetail() {
  const { id } = useParams(); const { t, toast, user } = useApp(); const { favIds, toggle } = useFavorites();
  const evQ = useFetch(async()=>unwrap((await api.get(`/events/${id}`)).data),[id]);
  const posts = useFetch(()=>tryGetList([`/events/${id}/posts`,`/events/${id}/community`]).catch(()=>[]),[id]);
  const media = useFetch(()=>getList(`/events/${id}/media`).catch(()=>[]),[id]);
  const [regOpen,setRegOpen]=useState(false); const [ticket,setTicket]=useState(null);
  const [teamName,setTeamName]=useState(''); const [members,setMembers]=useState(['']);
  const [busy,setBusy]=useState(false); const [comment,setComment]=useState(''); const [rating,setRating]=useState(5);
  const [upi,setUpi]=useState(''); const [payment,setPayment]=useState(null);
  const ev=evQ.data||{};
  if (evQ.loading) return <SkeletonGrid n={3}/>;
  if (evQ.error) return <ErrorBox msg={evQ.error} retry={evQ.reload}/>;
  const isTeam = String(ev.participationType||'').toLowerCase().includes('team');
  const register = async () => {
    setBusy(true);
    try{ const payload={}; if(isTeam||teamName){payload.teamName=teamName; payload.members=members.filter(m=>m.trim()).map(name=>({name}));}
      const {data}=await api.post(`/events/${id}/register`,payload);
      const reg=unwrap(data); setTicket(reg); setRegOpen(false);
      confetti({particleCount:160,spread:80,origin:{y:.7}});
      toast('Registered! Your QR ticket is ready 🎉');
    }catch(e){toast(errMsg(e),'err');}finally{setBusy(false);}
  };
  const payDemo = async () => {
    setBusy(true);
    try{ const {data}=await api.post(`/registrations/${idOf(ticket)}/payments/demo`,{method:'upi',upiId:upi||'demo@upi'});
      setPayment(data.payment||unwrap(data)); toast('Demo payment successful (no real money moved).');
    }catch(e){ toast(errMsg(e),'err'); }finally{setBusy(false);}
  };
  const info=[['Date',fmtDate(ev.date||ev.startTime)],['Time',`${fmtTime(ev.startTime)}${ev.endTime?' – '+fmtTime(ev.endTime):''}`],
    ['Venue',nameOf(ev.venue)],['Organizer',nameOf(ev.organizer)],['Faculty',nameOf(ev.faculty)],
    ['Club / Dept',nameOf(ev.club||ev.department)],['Fee',Number(ev.fee||0)?money(ev.fee):t('free')],
    ['Capacity',`${ev.registeredCount??0} / ${ev.capacity||'∞'}`],['Eligibility',ev.eligibility||'All students'],
    ['Participation',ev.participationType||'Individual'],
    ['Registration',`${fmtDate(ev.registrationStart)} → ${fmtDate(ev.registrationEnd)}`],['Status',ev.status||'published']];
  return <div className="page-enter">
    <div className="relative rounded-3xl overflow-hidden mb-6 min-h-[240px]" style={{background:'linear-gradient(135deg,#312e81,#7c3aed 55%,#db2777)'}}>
      {posterSrc(ev)&&<img src={posterSrc(ev)} alt="" className="absolute inset-0 w-full h-full object-cover" onError={e=>e.currentTarget.remove()}/>}
      <div className="absolute inset-0" style={{background:'linear-gradient(to top,rgba(5,8,20,.78),transparent 60%)'}}/>
      <div className="relative p-6 sm:p-8 pt-28 text-white">
        <div className="flex gap-2 flex-wrap"><span className="chip !bg-white/90">{ev.category||'Event'}</span><StatusChip status={ev.status}/>
        {String(ev.streamStatus||'').toLowerCase()==='live'&&<span className="chip chip-red"><span className="live-dot"/> LIVE</span>}</div>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold mt-3">{ev.title}</h1>
        <p className="opacity-90 mt-1 flex items-center gap-2 text-sm"><CalendarDays size={15}/>{fmtDate(ev.date||ev.startTime)} · <MapPin size={15}/>{nameOf(ev.venue)}</p>
      </div>
    </div>
    <div className="grid lg:grid-cols-3 gap-5 items-start">
      <div className="lg:col-span-2 space-y-5">
        <div className="card p-6"><h2 className="font-display font-bold text-lg mb-2">About</h2>
          <p className="whitespace-pre-wrap" style={{color:'var(--muted)'}}>{ev.description||'—'}</p>
          {ev.rules&&<><h3 className="font-bold mt-5 mb-1">Rules</h3><p className="whitespace-pre-wrap text-sm" style={{color:'var(--muted)'}}>{Array.isArray(ev.rules)?ev.rules.join('\n'):ev.rules}</p></>}
          {ev.prizes&&<><h3 className="font-bold mt-5 mb-1">🏆 Prizes</h3><p className="whitespace-pre-wrap text-sm" style={{color:'var(--muted)'}}>{Array.isArray(ev.prizes)?ev.prizes.join(', '):ev.prizes}</p></>}
          {ev.instructions&&<><h3 className="font-bold mt-5 mb-1">Instructions</h3><p className="whitespace-pre-wrap text-sm" style={{color:'var(--muted)'}}>{ev.instructions}</p></>}
          {ev.results&&<><h3 className="font-bold mt-5 mb-1">🏅 Results</h3><p className="whitespace-pre-wrap text-sm">{typeof ev.results==='string'?ev.results:JSON.stringify(ev.results,null,2)}</p></>}
        </div>

        {(ev.streamUrl|| (media.data||[]).length>0) && <div className="card p-6">
          <h2 className="font-display font-bold text-lg mb-3">{t('stream')} &amp; {t('gallery')}</h2>
          {ev.streamUrl&&<a className="btn grad-btn mb-4" href={ev.streamUrl} target="_blank" rel="noreferrer"><Video size={16}/> Watch stream (external link)</a>}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{(media.data||[]).map(m=>{const src=posterSrc(m)||m.url||m.mediaUrl;return src?
            <a key={idOf(m)} href={src} target="_blank" rel="noreferrer" className="rounded-xl overflow-hidden hover-lift">
              {String(m.type||'').includes('video')?<div className="h-28 grid place-items-center bg-slate-900 text-white"><Play/></div>
              :<img src={src} alt={m.caption||''} className="h-28 w-full object-cover"/>}</a>:null;})}</div>
        </div>}

        <div className="card p-6"><h2 className="font-display font-bold text-lg mb-3">Community Q&amp;A</h2>
          <div className="space-y-3 mb-4">{(posts.data||[]).length?(posts.data||[]).map(p=>
            <div key={idOf(p)} className="p-3 rounded-xl" style={{background:'rgba(124,58,237,.06)'}}>
              <p className="text-sm font-bold">{nameOf(p.user||p.author)} <span className="font-normal" style={{color:'var(--muted)'}}>· {fmtDateTime(p.createdAt)}</span>
              {p.type==='announcement'&&<span className="chip chip-amber ml-2">Announcement</span>}</p>
              <p className="text-sm mt-1">{p.content||p.text||p.message}</p></div>)
            :<p className="text-sm" style={{color:'var(--muted)'}}>No posts yet — ask the first question!</p>}</div>
          <div className="flex gap-2"><input className="input" value={comment} onChange={e=>setComment(e.target.value)} placeholder="Ask a question or share feedback…"/>
            <button className="btn grad-btn" onClick={async()=>{if(!comment.trim())return;
              try{await api.post(`/events/${id}/posts`,{content:comment});setComment('');posts.reload();toast(t('success'));}
              catch(e){toast(errMsg(e),'err');}}}>Post</button></div>
          <div className="flex items-center gap-2 mt-5"><span className="text-sm font-bold">{t('feedback')}:</span>
            {[1,2,3,4,5].map(n=><button key={n} onClick={()=>setRating(n)} aria-label={`${n} stars`}><Star size={22} className={n<=rating?'fill-amber-400 text-amber-400':'text-slate-300'}/></button>)}
            <button className="btn !py-1.5" onClick={async()=>{try{await api.post(`/events/${id}/posts`,{type:'feedback',rating,content:comment||`Rated ${rating}/5`});toast('Thanks for your feedback!');}catch(e){toast(errMsg(e),'err');}}}>Submit rating</button></div>
        </div>
      </div>

      <aside className="card p-6 lg:sticky lg:top-24">
        <div className="space-y-2.5">{info.map(([k,v])=><div key={k} className="flex justify-between gap-3 text-sm">
          <span style={{color:'var(--muted)'}}>{k}</span><b className="text-right">{String(v??'—')}</b></div>)}</div>
        <button className="btn grad-btn w-full justify-center !py-3 mt-5" onClick={()=>setRegOpen(true)}><Ticket size={17}/> {t('registerNow')}</button>
        <div className="grid grid-cols-2 gap-2 mt-2">
          <button className="btn justify-center" onClick={()=>toggle(ev)}><Heart size={16} className={favIds.has(id)?'fill-pink-600 text-pink-600':''}/> {t('favorites')}</button>
          <button className="btn justify-center" onClick={()=>{navigator.clipboard?.writeText(location.href);toast('Link copied!');}}><Share2 size={16}/> Share</button>
        </div>
        {Number(ev.fee||0)>0&&<div className="mt-5 p-4 rounded-2xl" style={{background:'rgba(245,158,11,.1)'}}>
          <p className="font-bold text-sm">Demo UPI payment · {money(ev.fee)}</p>
          <p className="text-xs" style={{color:'var(--muted)'}}>Demo only — no real money is charged.</p>
          <input className="input mt-2" value={upi} onChange={e=>setUpi(e.target.value)} placeholder="yourname@upi (demo)"/>
          <button className="btn w-full justify-center mt-2" disabled={busy} onClick={payDemo}>{t('payDemo')}</button>
          {payment&&<div className="mt-2 text-sm"><StatusChip status={payment.status||'paid'}/>
            <button className="btn !py-1 ml-2" onClick={()=>downloadFile(`/payments/${idOf(payment)}/receipt.pdf`,'receipt.pdf').catch(e=>toast(errMsg(e),'err'))}><Download size={14}/> {t('receipt')}</button></div>}
        </div>}
      </aside>
    </div>

    <Modal open={regOpen} onClose={()=>setRegOpen(false)} title={`Register — ${ev.title||''}`}>
      {isTeam||true ? <div className="space-y-3">
        <Field label="Team name (for team events)"><input className="input" value={teamName} onChange={e=>setTeamName(e.target.value)} placeholder="e.g. Code Storm"/></Field>
        <p className="label">Team members</p>
        {members.map((m,i)=><div key={i} className="flex gap-2"><input className="input" value={m} placeholder={`Member ${i+1} name`}
          onChange={e=>setMembers(members.map((x,j)=>j===i?e.target.value:x))}/>
          <button className="btn" onClick={()=>setMembers(members.filter((_,j)=>j!==i))}>✕</button></div>)}
        <button className="btn" onClick={()=>setMembers([...members,''])}>+ Add member</button>
      </div>:null}
      <button className="btn grad-btn w-full justify-center !py-3 mt-5" disabled={busy} onClick={register}>{busy?t('loading'):'Confirm registration'}</button>
    </Modal>

    <Modal open={!!ticket} onClose={()=>setTicket(null)} title="🎟️ Your QR Ticket">
      {ticket&&<div id="print-area"><div className="ticket p-6 text-center">
        <p className="text-xs tracking-widest opacity-80">CAMPUSCONNECT ENTRY PASS</p>
        <h3 className="font-display text-xl font-extrabold mt-1">{ev.title}</h3>
        <p className="text-sm opacity-90">{fmtDate(ev.date||ev.startTime)} · {nameOf(ev.venue)}</p>
        {ticket.qrCode||ticket.qr?<img src={ticket.qrCode||ticket.qr} alt="QR ticket" className="mx-auto my-4 w-44 h-44 bg-white p-2 rounded-2xl"/>
          :<div className="mx-auto my-4 w-44 h-44 bg-white rounded-2xl grid place-items-center text-slate-800"><QrCode size={90}/></div>}
        <p className="font-mono font-bold tracking-widest">{ticket.code||idOf(ticket)}</p>
        <p className="text-sm opacity-90">{user?.name}{ticket.teamName?` · Team ${ticket.teamName}`:''} · {ticket.status||'confirmed'}</p>
      </div></div>}
      <div className="grid grid-cols-2 gap-2 mt-4">
        <button className="btn justify-center" onClick={()=>window.print()}><Printer size={16}/> {t('print')}</button>
        <Link className="btn grad-btn justify-center" to="/app/my-events">{t('myEvents')}</Link>
      </div>
    </Modal>
  </div>;
}

/* ---------------- My Events / Calendar / More / misc ---------------- */
export function MyEvents() {
  const { t, toast } = useApp();
  const regs=useFetch(()=>getList('/me/registrations'),[]);
  const certs=useFetch(()=>tryGetList(['/me/certificates','/certificates/me','/certificates']).catch(()=>[]),[]);
  const pays=useFetch(()=>tryGetList(['/me/payments','/payments/me']).catch(()=>[]),[]);
  const [ticket,setTicket]=useState(null);
  if(regs.loading)return <><PageHead title={t('myEvents')}/><SkeletonGrid/></>;
  if(regs.error)return <><PageHead title={t('myEvents')}/><ErrorBox msg={regs.error} retry={regs.reload}/></>;
  return <div className="page-enter"><PageHead title={t('myEvents')} sub="Registrations, QR tickets, payments and certificates."/>
    {(regs.data||[]).length?<div className="grid sm:grid-cols-2 gap-4 stagger">{(regs.data||[]).map(r=>{const ev=r.event||r;return (
      <div key={idOf(r)} className="card p-5 hover-lift">
        <div className="flex justify-between gap-2"><Link className="font-display font-bold text-lg hover:text-violet-600" to={`/app/events/${idOf(ev)}`}>{ev.title||'Event'}</Link><StatusChip status={r.status}/></div>
        <p className="text-sm mt-1" style={{color:'var(--muted)'}}>{fmtDate(ev.date||ev.startTime)} · {nameOf(ev.venue)}{r.teamName?` · Team ${r.teamName}`:''}</p>
        <div className="flex gap-2 mt-2 flex-wrap"><span className="chip">Code: {r.code||idOf(r)}</span>
          {r.attendanceStatus&&<StatusChip status={r.attendanceStatus}/>}{r.paymentStatus&&<StatusChip status={r.paymentStatus}/>}</div>
        <div className="flex gap-2 mt-4 flex-wrap">
          <button className="btn !py-2" onClick={()=>setTicket(r)}><QrCode size={15}/> QR Ticket</button>
          <button className="btn !py-2 !text-red-600" onClick={async()=>{if(!confirm('Cancel this registration?'))return;
            try{await api.delete(`/registrations/${idOf(r)}`);toast('Registration cancelled');regs.reload();}catch(e){toast(errMsg(e),'err');}}}>Cancel</button>
        </div></div>);})}</div>
    :<Empty title="No registrations yet" sub="Discover an event and grab your first QR ticket." action={<Link className="btn grad-btn" to="/app/discover">{t('discover')}</Link>}/>}

    {(pays.data||[]).length>0&&<><h2 className="font-display text-xl font-extrabold mt-8 mb-3">{t('payments')} (demo)</h2>
      <div className="card overflow-x-auto"><table><thead><tr><th>Event</th><th>Amount</th><th>{t('status')}</th><th></th></tr></thead>
      <tbody>{(pays.data||[]).map(p=><tr key={idOf(p)}><td>{nameOf(p.event)}</td><td>{money(p.amount)}</td><td><StatusChip status={p.status}/></td>
        <td className="whitespace-nowrap"><button className="btn !py-1" onClick={()=>downloadFile(`/payments/${idOf(p)}/receipt.pdf`,'receipt.pdf').catch(e=>toast(errMsg(e),'err'))}>{t('receipt')}</button>
        <button className="btn !py-1 ml-1" onClick={async()=>{try{await api.post(`/payments/${idOf(p)}/refund`);toast('Refund requested (demo)');pays.reload();}catch(e){toast(errMsg(e),'err');}}}>{t('refund')}</button></td></tr>)}</tbody></table></div></>}

    {(certs.data||[]).length>0&&<><h2 className="font-display text-xl font-extrabold mt-8 mb-3">{t('certificates')}</h2>
      <div className="grid sm:grid-cols-2 gap-4">{(certs.data||[]).map(c=><div key={idOf(c)} className="card p-5 flex items-center gap-4">
        <Award className="text-amber-500" size={34}/><div className="flex-1"><b>{nameOf(c.event)||c.title||'Certificate'}</b>
        <p className="text-xs" style={{color:'var(--muted)'}}>{fmtDate(c.issuedAt||c.createdAt)} · {c.certificateId||c.code||''}</p></div>
        <button className="btn" onClick={()=>downloadFile(`/certificates/${idOf(c)}/pdf`,'certificate.pdf').catch(e=>toast(errMsg(e),'err'))}><Download size={15}/> PDF</button></div>)}</div></>}

    <Modal open={!!ticket} onClose={()=>setTicket(null)} title="🎟️ QR Ticket">
      {ticket&&<div id="print-area"><div className="ticket p-6 text-center">
        <h3 className="font-display text-xl font-extrabold">{nameOf(ticket.event)}</h3>
        {ticket.qrCode?<img src={ticket.qrCode} alt="QR" className="mx-auto my-4 w-44 h-44 bg-white p-2 rounded-2xl"/>
        :<div className="mx-auto my-4 w-44 h-44 bg-white rounded-2xl grid place-items-center text-slate-800"><QrCode size={90}/></div>}
        <p className="font-mono font-bold tracking-widest">{ticket.code||idOf(ticket)}</p></div></div>}
      <button className="btn w-full justify-center mt-4" onClick={()=>window.print()}><Printer size={16}/> {t('print')}</button>
    </Modal>
  </div>;
}

export function CalendarPage() {
  const { t } = useApp(); const [mode,setMode]=useState('month'); const [cursor,setCursor]=useState(new Date());
  const data=useFetch(async()=>{
    const cal=await tryGetList(['/calendar','/me/calendar']).catch(()=>null);
    if(cal&&cal.length)return cal.map(x=>x.event?{...x.event,...x}:x);
    const [evs,regs]=await Promise.all([getList('/events').catch(()=>[]),getList('/me/registrations').catch(()=>[])]);
    const regIds=new Set(regs.map(r=>idOf(r.event||r)));
    return evs.map(e=>({...e,_registered:regIds.has(idOf(e))}));
  },[]);
  const items=(data.data||[]).map(e=>({...e,_d:new Date(e.date||e.startTime)})).filter(e=>!isNaN(e._d));
  const byDay={}; items.forEach(e=>{const k=e._d.toDateString();(byDay[k]=byDay[k]||[]).push(e);});
  const conflictDays=new Set(Object.entries(byDay).filter(([,v])=>v.filter(x=>x._registered).length>1).map(([k])=>k));
  const move=(n)=>{const d=new Date(cursor); if(mode==='month')d.setMonth(d.getMonth()+n); else if(mode==='week')d.setDate(d.getDate()+7*n); else d.setDate(d.getDate()+n); setCursor(d);};
  let cells=[];
  if(mode==='month'){const first=new Date(cursor.getFullYear(),cursor.getMonth(),1);const start=new Date(first);start.setDate(1-first.getDay());
    cells=Array.from({length:42},(_,i)=>new Date(start.getTime()+i*864e5));}
  else if(mode==='week'){const start=new Date(cursor);start.setDate(cursor.getDate()-cursor.getDay());
    cells=Array.from({length:7},(_,i)=>new Date(start.getTime()+i*864e5));}
  else cells=[cursor];
  const title=mode==='day'?fmtDate(cursor):cursor.toLocaleDateString('en-IN',{month:'long',year:'numeric'});
  return <div className="page-enter"><PageHead title={t('calendar')} sub="Registered events that overlap are flagged as conflicts."
    action={<div className="flex gap-2">{['month','week','day'].map(m=><button key={m} className={`btn !py-2 ${mode===m?'grad-btn':''}`} onClick={()=>setMode(m)}>{t(m)}</button>)}</div>}/>
    <div className="card p-4">
      <div className="flex items-center justify-between mb-4">
        <button className="btn !p-2" onClick={()=>move(-1)}><ChevronLeft/></button>
        <h2 className="font-display font-extrabold text-lg">{title}</h2>
        <div className="flex gap-2"><button className="btn !py-2" onClick={()=>setCursor(new Date())}>{t('todayBtn')}</button>
        <button className="btn !p-2" onClick={()=>move(1)}><ChevronRight/></button></div></div>
      {data.loading?<div className="skeleton h-80"/>:data.error?<ErrorBox msg={data.error} retry={data.reload}/>:
      <div className={`grid ${mode==='day'?'grid-cols-1':'grid-cols-7'} gap-1.5`}>
        {mode!=='day'&&['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><div key={d} className="text-center text-xs font-bold py-1" style={{color:'var(--muted)'}}>{d}</div>)}
        {cells.map((d,i)=>{const k=d.toDateString();const dayItems=byDay[k]||[];const dim=mode==='month'&&d.getMonth()!==cursor.getMonth();
          return <div key={i} className={`rounded-xl border p-1.5 ${mode==='day'?'min-h-[220px]':'min-h-[86px]'} ${k===new Date().toDateString()?'!border-violet-500':''}`}
            style={{borderColor:'var(--border)',opacity:dim?.45:1}}>
            <div className="flex justify-between items-center"><b className="text-xs">{d.getDate()}</b>
            {conflictDays.has(k)&&<span className="chip chip-red !text-[10px]">⚠ {t('conflicts')}</span>}</div>
            {dayItems.slice(0,mode==='day'?20:3).map(e=><Link key={idOf(e)} to={`/app/events/${idOf(e)}`}
              className="block text-[11px] font-semibold rounded-lg px-1.5 py-1 mt-1 truncate text-white"
              style={{background:e._registered?'linear-gradient(90deg,#db2777,#f97316)':'linear-gradient(90deg,#7c3aed,#06b6d4)'}}>
              {fmtTime(e.startTime)} {e.title}</Link>)}
            {dayItems.length>3&&mode!=='day'&&<span className="text-[11px] font-bold" style={{color:'var(--muted)'}}>+{dayItems.length-3} more</span>}
          </div>;})}
      </div>}
    </div></div>;
}

export function Notifications() {
  const { t, toast } = useApp();
  const q=useFetch(()=>getList('/notifications'),[]);
  const mark=async(n)=>{try{await api.patch(`/notifications/${idOf(n)}/read`);q.reload();}catch(e){toast(errMsg(e),'err');}};
  return <div className="page-enter"><PageHead title={t('notifications')}
    action={<button className="btn" onClick={async()=>{try{await api.patch('/notifications/read-all');q.reload();toast(t('success'));}catch(e){toast(errMsg(e),'err');}}}><Check size={16}/> {t('markRead')}</button>}/>
    {q.loading?<SkeletonGrid n={3}/>:q.error?<ErrorBox msg={q.error} retry={q.reload}/>
    :(q.data||[]).length?<div className="card divide-y stagger">{(q.data||[]).map(n=>
      <div key={idOf(n)} className="p-4 flex gap-3 items-start" style={{opacity:(n.read||n.isRead)?.65:1}}>
        <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0" style={{background:'rgba(124,58,237,.12)'}}><Bell className="text-violet-600" size={18}/></span>
        <div className="flex-1"><p className="font-bold text-sm">{n.title||'Update'}</p>
        <p className="text-sm" style={{color:'var(--muted)'}}>{n.message||n.body||n.description||''}</p>
        <p className="text-xs mt-1" style={{color:'var(--muted)'}}>{fmtDateTime(n.createdAt)}</p></div>
        {!(n.read||n.isRead)&&<button className="btn !py-1.5" onClick={()=>mark(n)}>Read</button>}
      </div>)}</div>:<Empty title="All caught up 🎉" sub="New event updates will appear here."/>}
  </div>;
}

export function Certificates() {
  const { t, toast } = useApp();
  const q=useFetch(()=>tryGetList(['/me/certificates','/certificates/me','/certificates']),[]);
  return <div className="page-enter"><PageHead title={t('certificates')} sub="Download PDF certificates for events you attended."/>
    {q.loading?<SkeletonGrid n={3}/>:q.error?<ErrorBox msg={q.error} retry={q.reload}/>
    :(q.data||[]).length?<div className="grid sm:grid-cols-2 gap-4 stagger">{(q.data||[]).map(c=>
      <div key={idOf(c)} className="card p-6 hover-lift text-center">
        <Award className="mx-auto text-amber-500" size={44}/>
        <h3 className="font-display font-bold mt-2">{nameOf(c.event)||c.title||'Certificate of Participation'}</h3>
        <p className="text-sm" style={{color:'var(--muted)'}}>{fmtDate(c.issuedAt||c.createdAt)}{c.certificateId||c.code?` · ${c.certificateId||c.code}`:''}</p>
        <button className="btn grad-btn mt-4" onClick={()=>downloadFile(`/certificates/${idOf(c)}/pdf`,'certificate.pdf').catch(e=>toast(errMsg(e),'err'))}><Download size={16}/> Download PDF</button>
      </div>)}</div>:<Empty title="No certificates yet" sub="Attend an event and your certificate will appear here."/>}
  </div>;
}

export function Profile() {
  const { user, saveAuth, toast, t, clearAuth } = useApp(); const nav=useNavigate();
  const [f,setF]=useState({name:user?.name||'',phone:user?.phone||'',department:nameOf(user?.department)==='—'?'':nameOf(user?.department),year:user?.year||'',bio:user?.bio||'',skills:(user?.skills||[]).join(', ')});
  const set=k=>e=>setF({...f,[k]:e.target.value});
  return <div className="page-enter max-w-2xl"><PageHead title={t('profile')}/>
    <div className="card p-6">
      <div className="flex items-center gap-4 mb-6">
        {user?.profilePhoto||user?.avatar?<img src={posterSrc({posterUrl:user.profilePhoto||user.avatar})} alt="" className="w-20 h-20 rounded-3xl object-cover"/>
        :<div className="w-20 h-20 rounded-3xl grid place-items-center text-white font-display text-3xl font-extrabold" style={{background:'linear-gradient(135deg,#7c3aed,#db2777)'}}>{(user?.name||'U')[0]}</div>}
        <div><h2 className="font-display font-extrabold text-xl">{user?.name}</h2>
        <p className="text-sm" style={{color:'var(--muted)'}}>{user?.email} · <span className="chip">{roleOf(user)}</span></p>
        <label className="btn !py-1.5 mt-2 cursor-pointer">Upload photo<input type="file" accept="image/*" className="hidden" onChange={async e=>{
          const file=e.target.files[0]; if(!file)return; const fd=new FormData(); fd.append('photo',file); fd.append('profilePhoto',file);
          try{const {data}=await api.post('/auth/profile-photo',fd,{headers:{'Content-Type':'multipart/form-data'}});
            saveAuth(null,data.user||data.data||{...user,...unwrap(data)}); toast('Photo updated');}catch(err){toast(errMsg(err),'err');}}}/></label></div>
      </div>
      <form className="grid sm:grid-cols-2 gap-4" onSubmit={async e=>{e.preventDefault();
        try{const {data}=await api.patch('/auth/profile',{...f,skills:f.skills.split(',').map(s=>s.trim()).filter(Boolean)});
          saveAuth(null,data.user||data.data||{...user,...f}); toast('Profile saved');}catch(err){toast(errMsg(err),'err');}}}>
        <Field label={t('name')}><input className="input" value={f.name} onChange={set('name')}/></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')}/></Field>
        <Field label={t('departments')}><input className="input" value={f.department} onChange={set('department')}/></Field>
        <Field label="Year"><input className="input" value={f.year} onChange={set('year')}/></Field>
        <div className="sm:col-span-2"><Field label="Skills (comma separated)"><input className="input" value={f.skills} onChange={set('skills')} placeholder="React, Dance, Public speaking"/></Field></div>
        <div className="sm:col-span-2"><Field label="Bio"><textarea className="input" rows={3} value={f.bio} onChange={set('bio')}/></Field></div>
        <button className="btn grad-btn justify-center !py-3">{t('save')}</button>
        <button type="button" className="btn justify-center !text-red-600" onClick={async()=>{try{await api.post('/auth/logout');}catch{} clearAuth(); nav('/login');}}>{t('logout')}</button>
      </form>
    </div></div>;
}
export { Trophy, Users };
