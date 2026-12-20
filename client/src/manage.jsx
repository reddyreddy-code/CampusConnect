import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Html5Qrcode } from 'html5-qrcode';
import { CalendarDays, Camera, Check, Download, IndianRupee, Pencil, Plus, QrCode, Search, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { api, asArray, CATEGORIES, downloadFile, errMsg, fmtDate, fmtDateTime, getList, idOf, money, nameOf, tryGet, tryGetList, unwrap } from './api.js';
import { Empty, ErrorBox, Field, Modal, PageHead, SkeletonGrid, StatCard, StatusChip, useApp, useFetch } from './ui.jsx';

const COLORS=['#7c3aed','#db2777','#06b6d4','#f97316','#10b981','#f59e0b','#6366f1','#ec4899'];
function ChartCard({title,children}){return <div className="card p-5"><h3 className="font-display font-bold mb-3">{title}</h3>
  <div className="h-64"><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div></div>;}
function groupCount(rows,fn){const m={};rows.forEach(r=>{const k=fn(r)||'Other';m[k]=(m[k]||0)+1;});
  return Object.entries(m).map(([name,value])=>({name,value}));}

/* ================= Organizer ================= */
const blankEvent={title:'',description:'',category:'Technical',venue:'',date:'',startTime:'',endTime:'',
  registrationStart:'',registrationEnd:'',fee:0,capacity:100,eligibility:'',participationType:'individual',
  rules:'',prizes:'',instructions:'',streamUrl:'',club:'',department:'',status:'published'};
export function Organizer() {
  const { t, toast, user } = useApp();
  const [tab,setTab]=useState('events'); const [selId,setSelId]=useState('');
  const events=useFetch(()=>getList('/events'),[]);
  const myEvents=(events.data||[]); // backend scopes/approves; organizer sees manageable list
  const sel=myEvents.find(e=>idOf(e)===selId)||myEvents[0];
  const regs=useFetch(async()=>sel?getList(`/events/${idOf(sel)}/registrations`):[],[sel?idOf(sel):'']);
  const attendance=useFetch(async()=>sel?tryGetList([`/events/${idOf(sel)}/attendance`,`/attendance?eventId=${idOf(sel)}`]).catch(()=>[]):[],[sel?idOf(sel):'']);
  const [formOpen,setFormOpen]=useState(false); const [editing,setEditing]=useState(null); const [f,setF]=useState(blankEvent);
  const [poster,setPoster]=useState(null); const [aiBusy,setAiBusy]=useState('');
  const [pSearch,setPSearch]=useState(''); const [pStatus,setPStatus]=useState('');
  const [scanCode,setScanCode]=useState(''); const [scanning,setScanning]=useState(false); const scannerRef=useRef(null);
  const [announce,setAnnounce]=useState(''); const [results,setResults]=useState('');
  const [budget,setBudget]=useState({totalBudget:'',expenses:'',sponsors:''});
  const [mediaUrl,setMediaUrl]=useState(''); const [stream,setStream]=useState({streamUrl:'',streamStatus:'upcoming'});
  const set=k=>e=>setF({...f,[k]:e.target.value});

  useEffect(()=>()=>{ scannerRef.current?.stop().catch(()=>{}); },[]);
  const startScanner=async()=>{
    setScanning(true);
    try{ const s=new Html5Qrcode('qr-reader'); scannerRef.current=s;
      await s.start({facingMode:'environment'},{fps:10,qrbox:240},
        async(decoded)=>{ await s.stop().catch(()=>{}); setScanning(false); setScanCode(decoded); markAttendance(decoded); },
        ()=>{});
    }catch(e){ setScanning(false); toast('Camera unavailable — use manual code entry. '+errMsg(e,''),'err'); }
  };
  const markAttendance=async(code)=>{
    if(!sel)return toast('Select an event first','err');
    try{ const {data}=await api.post('/attendance/scan',{eventId:idOf(sel),code:String(code||scanCode).trim()});
      toast(`Attendance marked ✓ ${nameOf(unwrap(data).user||unwrap(data))}`); setScanCode(''); attendance.reload(); regs.reload();
    }catch(e){toast(errMsg(e),'err');}
  };
  const saveEvent=async(e)=>{
    e.preventDefault();
    const payload={...f,fee:Number(f.fee)||0,capacity:Number(f.capacity)||0};
    try{
      let ev;
      if(editing){ ev=unwrap((await api.patch(`/events/${idOf(editing)}`,payload)).data); }
      else { ev=unwrap((await api.post('/events',payload)).data); }
      const evId=idOf(ev)||idOf(editing);
      if(poster&&evId){ const fd=new FormData(); fd.append('poster',poster);
        await api.post(`/events/${evId}/poster`,fd,{headers:{'Content-Type':'multipart/form-data'}}); }
      toast(editing?'Event updated':'Event created 🎉'); setFormOpen(false); setEditing(null); setPoster(null); events.reload();
    }catch(err){toast(errMsg(err),'err');}
  };
  const aiDescribe=async()=>{ setAiBusy('describe');
    try{ const {data}=await api.post('/ai/describe',{title:f.title,category:f.category,description:f.description});
      const d=unwrap(data); setF(x=>({...x,description:d.description||d.text||data.description||x.description})); toast('AI description added ✨');
    }catch(e){toast(errMsg(e),'err');} finally{setAiBusy('');} };
  const aiCategorize=async()=>{ setAiBusy('cat');
    try{ const {data}=await api.post('/ai/categorize',{title:f.title,description:f.description});
      const d=unwrap(data); const cat=d.category||data.category; if(cat)setF(x=>({...x,category:cat})); toast(`AI category: ${cat||'—'}`);
    }catch(e){toast(errMsg(e),'err');} finally{setAiBusy('');} };

  const participants=(regs.data||[]).filter(r=>{
    const s=pSearch.toLowerCase();
    return (!s||JSON.stringify(r).toLowerCase().includes(s))&&(!pStatus||String(r.status).toLowerCase()===pStatus);});
  const deptData=groupCount(regs.data||[],r=>nameOf(r.user?.department||r.department));
  const yearData=groupCount(regs.data||[],r=>r.user?.year?`Year ${r.user.year}`:'Unknown');
  const tabs=[['events','My Events'],['participants',t('participants')],['attendance',t('attendance')],['engage','Announce / Results'],['budget',t('budget')],['media','Stream & Gallery']];

  return <div className="page-enter">
    <PageHead title={t('manage')} sub="Create events, manage participants, scan QR attendance and publish updates."
      action={<button className="btn grad-btn" onClick={()=>{setEditing(null);setF(blankEvent);setFormOpen(true);}}><Plus size={16}/> {t('createEvent')}</button>}/>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5 stagger">
      <StatCard icon={CalendarDays} label="Events" value={myEvents.length}/>
      <StatCard icon={Users} label="Participants (selected)" value={(regs.data||[]).length} live/>
      <StatCard icon={QrCode} label="Checked in" value={(attendance.data||[]).length||(regs.data||[]).filter(r=>String(r.attendanceStatus).toLowerCase()==='present').length}/>
      <StatCard icon={IndianRupee} label="Selected event fee" value={Number(sel?.fee||0)}/>
    </div>
    <div className="flex gap-2 overflow-x-auto scrollbar-none mb-5 pb-1">
      {tabs.map(([k,l])=><button key={k} className={`btn whitespace-nowrap !py-2 ${tab===k?'grad-btn':''}`} onClick={()=>setTab(k)}>{l}</button>)}
    </div>
    {tab!=='events'&&<Field label="Select event"><select className="input mb-5" value={sel?idOf(sel):''} onChange={e=>setSelId(e.target.value)}>
      {myEvents.map(ev=><option key={idOf(ev)} value={idOf(ev)}>{ev.title} · {fmtDate(ev.date||ev.startTime)}</option>)}</select></Field>}

    {tab==='events'&&(events.loading?<SkeletonGrid/>:events.error?<ErrorBox msg={events.error} retry={events.reload}/>
      :myEvents.length?<div className="card overflow-x-auto"><table><thead><tr><th>Event</th><th>{t('date')}</th><th>{t('category')}</th><th>Registered</th><th>{t('status')}</th><th>Actions</th></tr></thead>
        <tbody>{myEvents.map(ev=><tr key={idOf(ev)}><td className="font-semibold">{ev.title}</td><td>{fmtDate(ev.date||ev.startTime)}</td>
          <td>{ev.category}</td><td>{ev.registeredCount??0}/{ev.capacity||'∞'}</td><td><StatusChip status={ev.status}/></td>
          <td className="whitespace-nowrap">
            <button className="btn !p-2" title="Edit" onClick={()=>{setEditing(ev);setF({...blankEvent,...ev,
              date:String(ev.date||'').slice(0,10),registrationStart:String(ev.registrationStart||'').slice(0,10),
              registrationEnd:String(ev.registrationEnd||'').slice(0,10),venue:nameOf(ev.venue)==='—'?'':nameOf(ev.venue),
              club:nameOf(ev.club)==='—'?'':nameOf(ev.club),department:nameOf(ev.department)==='—'?'':nameOf(ev.department),
              rules:Array.isArray(ev.rules)?ev.rules.join('\n'):ev.rules||'',prizes:Array.isArray(ev.prizes)?ev.prizes.join(', '):ev.prizes||''});
              setFormOpen(true);}}><Pencil size={15}/></button>
            <button className="btn !p-2 ml-1" title="Participants" onClick={()=>{setSelId(idOf(ev));setTab('participants');}}><Users size={15}/></button>
            <button className="btn !p-2 ml-1 !text-amber-600" title="Cancel event" onClick={async()=>{
              if(!confirm(`Cancel “${ev.title}”?`))return;
              try{await api.patch(`/events/${idOf(ev)}`,{status:'cancelled'});toast('Event cancelled');events.reload();}catch(e){toast(errMsg(e),'err');}}}><X size={15}/></button>
            <button className="btn !p-2 ml-1 !text-red-600" title="Delete" onClick={async()=>{
              if(!confirm(`Delete “${ev.title}” permanently?`))return;
              try{await api.delete(`/events/${idOf(ev)}`);toast('Event deleted');events.reload();}catch(e){toast(errMsg(e),'err');}}}><Trash2 size={15}/></button>
          </td></tr>)}</tbody></table></div>
      :<Empty title="No events yet" action={<button className="btn grad-btn" onClick={()=>setFormOpen(true)}>{t('createEvent')}</button>}/>)}

    {tab==='participants'&&<div>
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative flex-1 min-w-[200px]"><Search className="absolute left-3 top-3" size={17} style={{color:'var(--muted)'}}/>
          <input className="input !pl-10" value={pSearch} onChange={e=>setPSearch(e.target.value)} placeholder="Search name, email, team, code…"/></div>
        <select className="input !w-auto" value={pStatus} onChange={e=>setPStatus(e.target.value)}>
          <option value="">All statuses</option><option value="confirmed">Confirmed</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>
        <button className="btn" disabled={!sel} onClick={()=>downloadFile(`/events/${idOf(sel)}/participants.csv`,'participants.csv').catch(e=>toast(errMsg(e),'err'))}><Download size={15}/> CSV</button>
        <button className="btn" disabled={!sel} onClick={()=>downloadFile(`/events/${idOf(sel)}/participants.xlsx`,'participants.xlsx').catch(e=>toast(errMsg(e),'err'))}><Download size={15}/> XLSX</button>
      </div>
      <div className="grid lg:grid-cols-2 gap-4 mb-5">
        <ChartCard title="Participants by department"><BarChart data={deptData}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="name"/><YAxis allowDecimals={false}/><Tooltip/>
          <Bar dataKey="value" radius={[8,8,0,0]}>{deptData.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}</Bar></BarChart></ChartCard>
        <ChartCard title="Participants by year"><PieChart><Pie data={yearData} dataKey="value" nameKey="name" outerRadius={90} label>
          {yearData.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}</Pie><Tooltip/></PieChart></ChartCard>
      </div>
      {regs.loading?<SkeletonGrid n={3}/>:regs.error?<ErrorBox msg={regs.error} retry={regs.reload}/>
      :participants.length?<div className="card overflow-x-auto"><table><thead><tr><th>Participant</th><th>Team</th><th>Code</th><th>Payment</th><th>{t('status')}</th><th>Action</th></tr></thead>
        <tbody>{participants.map(r=><tr key={idOf(r)}><td><b>{nameOf(r.user)}</b><div className="text-xs" style={{color:'var(--muted)'}}>{r.user?.email||''} {r.user?.department?`· ${nameOf(r.user.department)}`:''}</div></td>
          <td>{r.teamName||'—'}{(r.members||[]).length>0&&<div className="text-xs" style={{color:'var(--muted)'}}>{r.members.map(m=>nameOf(m)).join(', ')}</div>}</td>
          <td className="font-mono">{r.code||idOf(r)}</td><td><StatusChip status={r.paymentStatus||'free'}/></td><td><StatusChip status={r.status}/></td>
          <td className="whitespace-nowrap">{['approved','confirmed'].map(s=>
            <button key={s} className="btn !py-1 !px-2 mr-1" onClick={async()=>{try{await api.patch(`/registrations/${idOf(r)}/status`,{status:s});toast(`Registration ${s}`);regs.reload();}catch(e){toast(errMsg(e),'err');}}}>{s==='approved'?'Approve':'Confirm'}</button>)}
            <button className="btn !py-1 !px-2 !text-red-600" onClick={async()=>{try{await api.patch(`/registrations/${idOf(r)}/status`,{status:'rejected'});toast('Registration rejected');regs.reload();}catch(e){toast(errMsg(e),'err');}}}>Reject</button></td></tr>)}</tbody></table></div>
      :<Empty title="No participants match"/>}
    </div>}

    {tab==='attendance'&&<div className="grid lg:grid-cols-2 gap-5 items-start">
      <div className="card p-5"><h3 className="font-display font-bold mb-3 flex items-center gap-2"><Camera size={18}/> {t('scanQr')}</h3>
        <div id="qr-reader" className="rounded-2xl overflow-hidden min-h-[120px] grid place-items-center" style={{background:'rgba(124,58,237,.06)'}}>
          {!scanning&&<p className="text-sm p-6 text-center" style={{color:'var(--muted)'}}>Camera scanner uses html5-qrcode. Allow camera permission, or enter the ticket code manually below.</p>}</div>
        <div className="flex gap-2 mt-4">
          {!scanning?<button className="btn grad-btn flex-1 justify-center" onClick={startScanner}><Camera size={16}/> Start camera</button>
          :<button className="btn flex-1 justify-center" onClick={async()=>{await scannerRef.current?.stop().catch(()=>{});setScanning(false);}}>Stop camera</button>}
        </div>
        <div className="flex gap-2 mt-3"><input className="input" value={scanCode} onChange={e=>setScanCode(e.target.value)}
          onKeyDown={e=>e.key==='Enter'&&markAttendance()} placeholder={`${t('manualCode')} (e.g. CC-XXXX)`}/>
          <button className="btn grad-btn" onClick={()=>markAttendance()}>Mark present</button></div>
      </div>
      <div className="card p-5"><div className="flex justify-between items-center mb-3"><h3 className="font-display font-bold">{t('attendance')} list</h3>
        <button className="btn !py-1.5" disabled={!sel} onClick={()=>downloadFile(`/events/${idOf(sel)}/attendance.csv`,'attendance.csv').catch(e=>toast(errMsg(e),'err'))}><Download size={14}/> CSV</button></div>
        {(attendance.data||[]).length?<div className="divide-y max-h-96 overflow-y-auto">{(attendance.data||[]).map(a=>
          <div key={idOf(a)} className="py-2.5 flex justify-between gap-2 text-sm"><span><b>{nameOf(a.user||a.registration?.user||a)}</b>
            <span style={{color:'var(--muted)'}}> · {fmtDateTime(a.checkedInAt||a.createdAt)}</span></span><StatusChip status={a.status||a.attendanceStatus||'present'}/></div>)}</div>
        :<Empty title="No check-ins yet"/>}
      </div></div>}

    {tab==='engage'&&<div className="grid lg:grid-cols-2 gap-5 items-start">
      <div className="card p-5"><h3 className="font-display font-bold mb-3">📣 {t('announcements')}</h3>
        <textarea className="input" rows={4} value={announce} onChange={e=>setAnnounce(e.target.value)} placeholder="Venue changed to Main Auditorium…"/>
        <button className="btn grad-btn mt-3" disabled={!sel||!announce.trim()} onClick={async()=>{
          try{await api.post(`/events/${idOf(sel)}/announcements`,{content:announce,message:announce});setAnnounce('');toast('Announcement published');}
          catch(e){ try{await api.post(`/events/${idOf(sel)}/posts`,{content:announce,type:'announcement'});setAnnounce('');toast('Announcement published');}
            catch(e2){toast(errMsg(e2),'err');} }}}>Publish announcement</button></div>
      <div className="card p-5"><h3 className="font-display font-bold mb-3">🏅 {t('results')}</h3>
        <textarea className="input" rows={4} value={results} onChange={e=>setResults(e.target.value)} placeholder={'1st: Team Code Storm\n2nd: …'}/>
        <button className="btn grad-btn mt-3" disabled={!sel||!results.trim()} onClick={async()=>{
          try{await api.patch(`/events/${idOf(sel)}`,{results});setResults('');toast('Results published');events.reload();}
          catch(e){toast(errMsg(e),'err');}}}>Publish results</button></div>
    </div>}

    {tab==='budget'&&<BudgetPanel sel={sel} budget={budget} setBudget={setBudget}/>}
    {tab==='media'&&<div className="grid lg:grid-cols-2 gap-5 items-start">
      <div className="card p-5"><h3 className="font-display font-bold mb-3">📺 Live stream (external link)</h3>
        <Field label="Stream URL (YouTube etc.)"><input className="input" value={stream.streamUrl} onChange={e=>setStream({...stream,streamUrl:e.target.value})} placeholder="https://youtube.com/live/…"/></Field>
        <Field label="Stream status"><select className="input mt-3" value={stream.streamStatus} onChange={e=>setStream({...stream,streamStatus:e.target.value})}>
          <option value="upcoming">Upcoming</option><option value="live">Live</option><option value="ended">Ended</option></select></Field>
        <button className="btn grad-btn mt-4" disabled={!sel} onClick={async()=>{
          try{await api.patch(`/events/${idOf(sel)}`,stream);toast('Stream updated');events.reload();}catch(e){toast(errMsg(e),'err');}}}>Save stream</button></div>
      <div className="card p-5"><h3 className="font-display font-bold mb-3">🖼️ {t('gallery')}</h3>
        <Field label="Add media by URL"><input className="input" value={mediaUrl} onChange={e=>setMediaUrl(e.target.value)} placeholder="https://…/photo.jpg"/></Field>
        <button className="btn grad-btn mt-3" disabled={!sel||!mediaUrl} onClick={async()=>{
          try{await api.post(`/events/${idOf(sel)}/media`,{url:mediaUrl,mediaUrl});setMediaUrl('');toast('Media added');}catch(e){toast(errMsg(e),'err');}}}>Add to gallery</button>
        <label className="btn mt-3 ml-2 cursor-pointer">Upload photo<input type="file" accept="image/*,video/*" className="hidden" onChange={async e=>{
          const file=e.target.files[0]; if(!file||!sel)return; const fd=new FormData(); fd.append('media',file); fd.append('file',file);
          try{await api.post(`/events/${idOf(sel)}/media`,fd,{headers:{'Content-Type':'multipart/form-data'}});toast('Media uploaded');}
          catch(err){toast(errMsg(err),'err');}}}/></label>
      </div></div>}

    <Modal open={formOpen} onClose={()=>setFormOpen(false)} title={editing?'Edit event':t('createEvent')} wide>
      <form className="grid sm:grid-cols-2 gap-4" onSubmit={saveEvent}>
        <div className="sm:col-span-2"><Field label={`${t('title')} *`}><input className="input" required value={f.title} onChange={set('title')}/></Field></div>
        <div className="sm:col-span-2"><Field label={t('description')}><textarea className="input" rows={3} value={f.description} onChange={set('description')}/></Field>
          <div className="flex gap-2 mt-2"><button type="button" className="btn !py-1.5" disabled={!!aiBusy} onClick={aiDescribe}>✨ AI describe{aiBusy==='describe'?'…':''}</button>
          <button type="button" className="btn !py-1.5" disabled={!!aiBusy} onClick={aiCategorize}>✨ AI categorize{aiBusy==='cat'?'…':''}</button></div></div>
        <Field label={t('category')}><select className="input" value={f.category} onChange={set('category')}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></Field>
        <Field label={t('venue')}><input className="input" value={f.venue} onChange={set('venue')}/></Field>
        <Field label={t('date')}><input className="input" type="date" required value={f.date} onChange={set('date')}/></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Start"><input className="input" type="time" value={String(f.startTime||'').slice(0,5)} onChange={set('startTime')}/></Field>
          <Field label="End"><input className="input" type="time" value={String(f.endTime||'').slice(0,5)} onChange={set('endTime')}/></Field></div>
        <Field label="Registration opens"><input className="input" type="date" value={f.registrationStart} onChange={set('registrationStart')}/></Field>
        <Field label="Registration closes"><input className="input" type="date" value={f.registrationEnd} onChange={set('registrationEnd')}/></Field>
        <Field label={`${t('fee')} (₹, 0 = free)`}><input className="input" type="number" min="0" value={f.fee} onChange={set('fee')}/></Field>
        <Field label={t('capacity')}><input className="input" type="number" min="1" value={f.capacity} onChange={set('capacity')}/></Field>
        <Field label="Participation"><select className="input" value={f.participationType} onChange={set('participationType')}>
          <option value="individual">Individual</option><option value="team">Team</option><option value="both">Both</option></select></Field>
        <Field label="Eligibility"><input className="input" value={f.eligibility} onChange={set('eligibility')} placeholder="All departments, Year 2+"/></Field>
        <Field label="Club"><input className="input" value={f.club} onChange={set('club')}/></Field>
        <Field label={t('departments')}><input className="input" value={f.department} onChange={set('department')}/></Field>
        <Field label="Poster image"><input className="input" type="file" accept="image/*" onChange={e=>setPoster(e.target.files[0])}/></Field>
        <Field label="Stream URL (external)"><input className="input" value={f.streamUrl} onChange={set('streamUrl')}/></Field>
        <Field label="Rules"><textarea className="input" rows={2} value={f.rules} onChange={set('rules')}/></Field>
        <Field label="Prizes"><textarea className="input" rows={2} value={f.prizes} onChange={set('prizes')}/></Field>
        <div className="sm:col-span-2"><Field label="Instructions"><textarea className="input" rows={2} value={f.instructions} onChange={set('instructions')}/></Field></div>
        <button className="btn grad-btn sm:col-span-2 justify-center !py-3">{editing?t('save'):t('createEvent')}</button>
      </form>
    </Modal>
  </div>;
}
function BudgetPanel({sel,budget,setBudget}){
  const { toast, t } = useApp();
  const q=useFetch(async()=>sel?tryGet([`/events/${idOf(sel)}/budget`]).catch(()=>null):null,[sel?idOf(sel):'']);
  const data=q.data||{};
  const items=asArray(data,['expenses','items','budgetItems']);
  const sponsors=items.filter(x=>x.type==='sponsor'); const expenseItems=items.filter(x=>x.type==='expense');
  return <div className="grid lg:grid-cols-2 gap-5 items-start">
    <div className="card p-5"><h3 className="font-display font-bold mb-3">{t('budget')}</h3>
      {q.loading?<div className="skeleton h-32"/>:<>
        <div className="grid grid-cols-3 gap-3 mb-4">
          <StatCard label="Total budget" value={Number(data.totals?.income||data.totalBudget||data.total||0)}/>
          <StatCard label="Spent" value={Number(data.totals?.expense||data.spent||expenseItems.reduce((s,x)=>s+Number(x.amount||0),0))}/>
          <StatCard label="Sponsors" value={sponsors.length}/>
        </div>
        {items.length>0&&<table><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody>
          {items.map((x,i)=><tr key={idOf(x)||i}><td>{x.title||x.name||x.category}</td><td>{money(x.amount)}</td></tr>)}</tbody></table>}
        {sponsors.length>0&&<p className="text-sm mt-3">Sponsors: {sponsors.map(s=>`${nameOf(s)}${s.amount?` (${money(s.amount)})`:''}`).join(' · ')}</p>}
        {!items.length&&<p className="text-sm" style={{color:'var(--muted)'}}>No budget recorded yet — add one →</p>}
      </>}
    </div>
    <form className="card p-5 space-y-4" onSubmit={async e=>{e.preventDefault(); if(!sel)return;
      const parseLines=(txt,type)=>txt.split('\n').filter(Boolean).map(line=>{const [title,amount]=line.split(':');return{type,title:title?.trim(),sponsorName:type==='sponsor'?title?.trim():undefined,amount:Number(amount)||0};}).filter(x=>x.title);
      const entries=[...(Number(budget.totalBudget)>0?[{type:'income',title:'Total budget',amount:Number(budget.totalBudget)}]:[]),
        ...parseLines(budget.expenses,'expense'),...parseLines(budget.sponsors,'sponsor')];
      try{for(const entry of entries) await api.post(`/events/${idOf(sel)}/budget`,entry);
        toast('Budget saved');q.reload();}catch(err){toast(errMsg(err),'err');}}}>
      <Field label="Total budget (₹)"><input className="input" type="number" value={budget.totalBudget} onChange={e=>setBudget({...budget,totalBudget:e.target.value})}/></Field>
      <Field label="Expenses — one per line “Item: amount”"><textarea className="input" rows={3} value={budget.expenses} onChange={e=>setBudget({...budget,expenses:e.target.value})} placeholder={'Sound system: 5000\nPrizes: 10000'}/></Field>
      <Field label="Sponsors — one per line “Name: amount”"><textarea className="input" rows={2} value={budget.sponsors} onChange={e=>setBudget({...budget,sponsors:e.target.value})} placeholder="TechCorp: 20000"/></Field>
      <button className="btn grad-btn w-full justify-center !py-3">{t('save')} budget</button>
    </form>
  </div>;
}

/* ================= Faculty ================= */
export function Faculty() {
  const { t, toast } = useApp();
  const events=useFetch(()=>getList('/events'),[]);
  const bookings=useFetch(()=>tryGetList(['/venue-bookings','/faculty/venue-bookings']).catch(()=>[]),[]);
  const analytics=useFetch(()=>tryGet(['/analytics/overview','/faculty/analytics']).catch(()=>null),[]);
  const pending=(events.data||[]).filter(e=>['pending','draft'].includes(String(e.status).toLowerCase()));
  const catData=groupCount(events.data||[],e=>e.category);
  const approveEvent=async(ev,status)=>{ try{
      await api.patch(`/events/${idOf(ev)}/approve`,{status}).catch(()=>api.patch(`/events/${idOf(ev)}`,{status}));
      toast(`Event ${status}`);events.reload();}catch(e){toast(errMsg(e),'err');} };
  return <div className="page-enter"><PageHead title={`${t('faculty')} ${t('approvals')}`} sub="Approve events and venue bookings; oversee campus activity."/>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6 stagger">
      <StatCard icon={CalendarDays} label="Total events" value={(events.data||[]).length}/>
      <StatCard icon={Check} label="Pending events" value={pending.length}/>
      <StatCard icon={Users} label="Venue bookings" value={(bookings.data||[]).length}/>
      <StatCard icon={ShieldCheck} label="Registrations" value={Number(analytics.data?.totalRegistrations||analytics.data?.registrations||0)}/>
    </div>
    <div className="grid lg:grid-cols-2 gap-5 items-start">
      <div className="card p-5"><h3 className="font-display font-bold mb-3">Event approvals</h3>
        {events.loading?<div className="skeleton h-40"/>:pending.length?pending.map(ev=>
          <div key={idOf(ev)} className="py-3 border-b last:border-0" style={{borderColor:'var(--border)'}}>
            <b>{ev.title}</b><p className="text-sm" style={{color:'var(--muted)'}}>{fmtDate(ev.date||ev.startTime)} · {nameOf(ev.venue)} · by {nameOf(ev.organizer)}</p>
            <div className="flex gap-2 mt-2"><button className="btn !py-1.5 grad-btn" onClick={()=>approveEvent(ev,'approved')}>{t('approve')}</button>
            <button className="btn !py-1.5 !text-red-600" onClick={()=>approveEvent(ev,'rejected')}>{t('reject')}</button></div></div>)
          :<Empty title="No pending events 🎉"/>}
        <h3 className="font-display font-bold mt-6 mb-2">All events</h3>
        <div className="max-h-64 overflow-y-auto">{(events.data||[]).map(ev=>
          <div key={idOf(ev)} className="py-2 flex justify-between gap-2 text-sm border-b last:border-0" style={{borderColor:'var(--border)'}}>
            <span className="font-semibold truncate">{ev.title}</span><StatusChip status={ev.status}/></div>)}</div>
      </div>
      <div className="space-y-5">
        <ChartCard title="Events by category"><BarChart data={catData}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="name"/><YAxis allowDecimals={false}/><Tooltip/>
          <Bar dataKey="value" radius={[8,8,0,0]}>{catData.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}</Bar></BarChart></ChartCard>
        <div className="card p-5"><h3 className="font-display font-bold mb-3">Venue booking approvals</h3>
          {(bookings.data||[]).length?(bookings.data||[]).map(b=>
            <div key={idOf(b)} className="py-3 border-b last:border-0" style={{borderColor:'var(--border)'}}>
              <b>{nameOf(b.venue)}</b> <StatusChip status={b.status}/>
              <p className="text-sm" style={{color:'var(--muted)'}}>{fmtDate(b.date||b.startTime)} · {b.purpose||''} · by {nameOf(b.user||b.bookedBy)}</p>
              {String(b.status).toLowerCase()==='pending'&&<div className="flex gap-2 mt-2">
                {['approved','rejected'].map(s=><button key={s} className={`btn !py-1.5 ${s==='approved'?'grad-btn':'!text-red-600'}`}
                  onClick={async()=>{try{await api.patch(`/venue-bookings/${idOf(b)}/status`,{status:s});toast(`Booking ${s}`);bookings.reload();}catch(e){toast(errMsg(e),'err');}}}>{s}</button>)}
              </div>}</div>)
            :<Empty title="No venue bookings"/>}
        </div>
      </div>
    </div></div>;
}

/* ================= Admin ================= */
export function Admin() {
  const { t, toast, liveCount } = useApp();
  const [tab,setTab]=useState('overview');
  const overview=useFetch(()=>tryGet(['/admin/overview','/analytics/overview']).catch(()=>({})),[]);
  const users=useFetch(()=>tab==='users'||tab==='overview'?getList('/admin/users').catch(()=>[]):Promise.resolve([]),[tab]);
  const live=useFetch(()=>getList('/admin/live-users').catch(()=>[]),[tab]);
  const history=useFetch(()=>tab==='history'?getList('/admin/login-history').catch(()=>[]):Promise.resolve([]),[tab]);
  const events=useFetch(()=>getList('/events').catch(()=>[]),[]);
  const payments=useFetch(()=>tab==='payments'?tryGetList(['/admin/payments','/payments']).catch(()=>[]):Promise.resolve([]),[tab]);
  const [eventId,setEventId]=useState(''); const [pSearch,setPSearch]=useState('');
  const selEvent=(events.data||[]).find(e=>idOf(e)===eventId)||(events.data||[])[0];
  const participants=useFetch(async()=>tab==='participants'&&selEvent
    ? getList(`/admin/events/${idOf(selEvent)}/participants`).catch(()=>getList(`/events/${idOf(selEvent)}/registrations`))
    : [],[tab,selEvent?idOf(selEvent):'']);
  const o=overview.data||{};
  const stat=(...keys)=>{for(const k of keys)if(o[k]!=null)return Number(o[k])||0;return 0;};
  const catData=groupCount(events.data||[],e=>e.category);
  const trend=asArray(o,['trend','registrationsTrend','daily','chart']).map(x=>({name:x.date||x.name||x.day,value:x.count??x.value??x.registrations??0}));
  const tabs=[['overview',t('overview')],['live',t('liveUsers')],['history',t('loginHistory')],['participants',t('participants')],
    ['users',t('users')],['approvals',t('approvals')],['master','Dept / Clubs / Categories'],['payments',t('payments')],['reports',t('reports')]];
  const filteredP=(participants.data||[]).filter(r=>!pSearch||JSON.stringify(r).toLowerCase().includes(pSearch.toLowerCase()));

  return <div className="page-enter">
    <PageHead title={`🛡️ ${t('admin')} Control Centre`} sub="Live presence, users, approvals, master data, payments and reports."
      action={<span className="chip chip-green !py-2 !px-3"><span className="live-dot"/> {(live.data||[]).length||liveCount||0} online</span>}/>
    <div className="flex gap-2 overflow-x-auto scrollbar-none mb-5 pb-1">
      {tabs.map(([k,l])=><button key={k} className={`btn whitespace-nowrap !py-2 ${tab===k?'grad-btn':''}`} onClick={()=>setTab(k)}>{l}</button>)}
    </div>

    {tab==='overview'&&<div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5 stagger">
        <StatCard icon={Users} label="Total users" value={stat('totalUsers','users','userCount')||(users.data||[]).length}/>
        <StatCard icon={CalendarDays} label="Total events" value={stat('totalEvents','events','eventCount')||(events.data||[]).length}/>
        <StatCard icon={Check} label="Registrations" value={stat('totalRegistrations','registrations','registrationCount')}/>
        <StatCard icon={IndianRupee} label="Demo revenue (₹)" value={stat('totalRevenue','revenue','paymentsTotal')}/>
      </div>
      <div className="grid lg:grid-cols-2 gap-5">
        <ChartCard title="Events by category"><BarChart data={catData}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="name"/><YAxis allowDecimals={false}/><Tooltip/>
          <Bar dataKey="value" radius={[8,8,0,0]}>{catData.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}</Bar></BarChart></ChartCard>
        <ChartCard title="Registration trend"><LineChart data={trend.length?trend:catData}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="name"/><YAxis allowDecimals={false}/><Tooltip/>
          <Line type="monotone" dataKey="value" stroke="#db2777" strokeWidth={3} dot={{r:4}}/></LineChart></ChartCard>
      </div></div>}

    {tab==='live'&&<div className="card p-5"><h3 className="font-display font-bold mb-3 flex items-center gap-2"><span className="live-dot"/> {t('liveUsers')}</h3>
      {live.loading?<div className="skeleton h-32"/>:(live.data||[]).length?
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 stagger">{(live.data||[]).map(u=>
        <div key={idOf(u)||u.email} className="p-4 rounded-2xl flex items-center gap-3" style={{background:'rgba(16,185,129,.08)'}}>
          <span className="w-11 h-11 rounded-full grid place-items-center text-white font-bold" style={{background:'linear-gradient(135deg,#10b981,#06b6d4)'}}>{nameOf(u)[0]}</span>
          <div className="min-w-0"><b className="truncate block">{nameOf(u)}</b>
          <p className="text-xs truncate" style={{color:'var(--muted)'}}>{u.email||''} · {u.role||''}</p>
          <p className="text-xs" style={{color:'var(--muted)'}}>Since {fmtDateTime(u.loginAt||u.lastSeen||u.since)}</p></div>
          <span className="live-dot ml-auto"/></div>)}</div>
      :<Empty title="Nobody else is online right now" sub="Live presence updates via heartbeat + Socket.IO."/>}</div>}

    {tab==='history'&&<div className="card overflow-x-auto">
      {history.loading?<div className="skeleton h-40 m-4"/>:(history.data||[]).length?
      <table><thead><tr><th>User</th><th>Login</th><th>Logout / last seen</th><th>IP / device</th><th>{t('status')}</th></tr></thead>
        <tbody>{(history.data||[]).map(h=><tr key={idOf(h)}><td><b>{nameOf(h.user||h)}</b><div className="text-xs" style={{color:'var(--muted)'}}>{h.user?.email||h.email||''}</div></td>
          <td>{fmtDateTime(h.loginAt||h.createdAt)}</td><td>{fmtDateTime(h.logoutAt||h.lastSeen)}</td>
          <td className="text-xs">{h.ip||''} {h.device||h.userAgent||''}</td><td><StatusChip status={h.status||(h.logoutAt?'logged out':'active')}/></td></tr>)}</tbody></table>
      :<Empty title="No login history yet"/>}</div>}

    {tab==='participants'&&<div>
      <div className="flex flex-wrap gap-2 mb-4">
        <select className="input !w-auto flex-1 min-w-[220px]" value={selEvent?idOf(selEvent):''} onChange={e=>setEventId(e.target.value)}>
          {(events.data||[]).map(ev=><option key={idOf(ev)} value={idOf(ev)}>{ev.title}</option>)}</select>
        <input className="input !w-auto flex-1 min-w-[180px]" value={pSearch} onChange={e=>setPSearch(e.target.value)} placeholder="Search participants…"/>
        <button className="btn" disabled={!selEvent} onClick={()=>downloadFile(`/events/${idOf(selEvent)}/participants.csv`,'participants.csv').catch(e=>toast(errMsg(e),'err'))}><Download size={15}/> CSV</button>
        <button className="btn" disabled={!selEvent} onClick={()=>downloadFile(`/events/${idOf(selEvent)}/participants.xlsx`,'participants.xlsx').catch(e=>toast(errMsg(e),'err'))}><Download size={15}/> XLSX</button>
      </div>
      {participants.loading?<SkeletonGrid n={3}/>:filteredP.length?
      <div className="card overflow-x-auto"><table><thead><tr><th>Participant</th><th>Team</th><th>Code</th><th>Attendance</th><th>Payment</th><th>{t('status')}</th></tr></thead>
        <tbody>{filteredP.map(r=><tr key={idOf(r)}><td><b>{nameOf(r.user||r)}</b><div className="text-xs" style={{color:'var(--muted)'}}>{r.user?.email||r.email||''}</div></td>
          <td>{r.teamName||'—'}</td><td className="font-mono">{r.code||''}</td>
          <td><StatusChip status={r.attendanceStatus||'pending'}/></td><td><StatusChip status={r.paymentStatus||'free'}/></td>
          <td><StatusChip status={r.status}/></td></tr>)}</tbody></table></div>
      :<Empty title="No participants for this event"/>}
    </div>}

    {tab==='users'&&<UsersTable q={users}/>}
    {tab==='approvals'&&<div className="card p-5"><h3 className="font-display font-bold mb-3">Event approvals</h3>
      {(events.data||[]).filter(e=>['pending','draft'].includes(String(e.status).toLowerCase())).length?
      (events.data||[]).filter(e=>['pending','draft'].includes(String(e.status).toLowerCase())).map(ev=>
        <div key={idOf(ev)} className="py-3 border-b last:border-0 flex flex-wrap justify-between gap-2" style={{borderColor:'var(--border)'}}>
          <span><b>{ev.title}</b><span className="text-sm" style={{color:'var(--muted)'}}> · {fmtDate(ev.date||ev.startTime)} · by {nameOf(ev.organizer)}</span></span>
          <span className="flex gap-2">{['approved','rejected'].map(s=>
            <button key={s} className={`btn !py-1.5 ${s==='approved'?'grad-btn':'!text-red-600'}`} onClick={async()=>{
              try{await api.patch(`/events/${idOf(ev)}/approve`,{status:s});toast(`Event ${s}`);events.reload();}catch(e){toast(errMsg(e),'err');}}}>{s}</button>)}</span>
        </div>):<Empty title="No pending events 🎉"/>}
      <h3 className="font-display font-bold mt-6 mb-2">All events</h3>
      <div className="max-h-72 overflow-y-auto">{(events.data||[]).map(ev=>
        <div key={idOf(ev)} className="py-2 flex justify-between gap-2 text-sm border-b last:border-0" style={{borderColor:'var(--border)'}}>
          <span className="font-semibold truncate">{ev.title}</span><span className="flex gap-2 items-center"><StatusChip status={ev.status}/>
          <button className="btn !p-1.5 !text-red-600" title="Delete event" onClick={async()=>{if(!confirm('Delete this event?'))return;
            try{await api.delete(`/events/${idOf(ev)}`);toast('Deleted');events.reload();}catch(e){toast(errMsg(e),'err');}}}><Trash2 size={14}/></button></span>
        </div>)}</div></div>}

    {tab==='master'&&<div className="grid lg:grid-cols-3 gap-5 items-start">
      <MasterCrud title={t('departments')} base="/admin/departments"/>
      <MasterCrud title={t('clubs')} base="/admin/clubs"/>
      <MasterCrud title={t('categories')} base="/admin/categories"/>
    </div>}

    {tab==='payments'&&<div className="card overflow-x-auto">
      {payments.loading?<div className="skeleton h-40 m-4"/>:(payments.data||[]).length?
      <table><thead><tr><th>User</th><th>Event</th><th>Amount</th><th>Method</th><th>{t('status')}</th><th>{t('date')}</th><th></th></tr></thead>
        <tbody>{(payments.data||[]).map(p=><tr key={idOf(p)}><td>{nameOf(p.user)}</td><td>{nameOf(p.event)}</td><td>{money(p.amount)}</td>
          <td>{p.method||'UPI (demo)'}</td><td><StatusChip status={p.status}/></td><td>{fmtDateTime(p.createdAt)}</td>
          <td><button className="btn !py-1" onClick={()=>downloadFile(`/payments/${idOf(p)}/receipt.pdf`,'receipt.pdf').catch(e=>toast(errMsg(e),'err'))}>Receipt</button></td></tr>)}</tbody></table>
      :<Empty title="No demo payments yet"/>}</div>}

    {tab==='reports'&&<div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 stagger">
      {[['users','Users report'],['events','Events report'],['registrations','Registrations report'],
        ['payments','Payments report'],['attendance','Attendance report'],['clubs','Clubs report']].map(([type,label])=>
        <div key={type} className="card p-6 hover-lift"><Download className="text-violet-600" size={28}/>
          <h3 className="font-display font-bold mt-2">{label}</h3>
          <p className="text-sm" style={{color:'var(--muted)'}}>Download as CSV for Excel / Sheets.</p>
          <button className="btn grad-btn mt-4" onClick={()=>downloadFile(`/admin/reports/${type}.csv`,`${type}.csv`).catch(e=>toast(errMsg(e),'err'))}>
            <Download size={15}/> {t('exportCsv')}</button></div>)}
    </div>}
  </div>;
}
function UsersTable({q}){
  const { toast, t } = useApp(); const [search,setSearch]=useState('');
  const rows=(q.data||[]).filter(u=>!search||JSON.stringify(u).toLowerCase().includes(search.toLowerCase()));
  const patch=async(u,payload,msg)=>{try{await api.patch(`/admin/users/${idOf(u)}`,payload);toast(msg);q.reload();}catch(e){toast(errMsg(e),'err');}};
  return <div><input className="input mb-4" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search users…"/>
    {q.loading?<SkeletonGrid n={3}/>:q.error?<ErrorBox msg={q.error} retry={q.reload}/>
    :rows.length?<div className="card overflow-x-auto"><table><thead><tr><th>User</th><th>Role</th><th>Department</th><th>{t('status')}</th><th>Actions</th></tr></thead>
      <tbody>{rows.map(u=><tr key={idOf(u)}><td><b>{u.name}</b><div className="text-xs" style={{color:'var(--muted)'}}>{u.email}</div></td>
        <td><select className="input !w-auto !py-1" value={String(u.role||'student').toLowerCase()} onChange={e=>patch(u,{role:e.target.value},'Role updated')}>
          {['student','organizer','faculty','admin'].map(r=><option key={r} value={r}>{r}</option>)}</select></td>
        <td>{nameOf(u.department)}</td><td><StatusChip status={u.status||(u.isActive===false?'blocked':'active')}/></td>
        <td className="whitespace-nowrap">
          <button className="btn !py-1" onClick={()=>patch(u,{status:String(u.status).toLowerCase()==='blocked'?'active':'blocked'},'User status updated')}>
            {String(u.status).toLowerCase()==='blocked'?'Unblock':'Block'}</button>
          <button className="btn !py-1 ml-1 !text-red-600" onClick={async()=>{if(!confirm(`Delete ${u.name}?`))return;
            try{await api.delete(`/admin/users/${idOf(u)}`);toast('User deleted');q.reload();}catch(e){toast(errMsg(e),'err');}}}><Trash2 size={14}/></button>
        </td></tr>)}</tbody></table></div>:<Empty title="No users found"/>}
  </div>;
}
function MasterCrud({title,base}){
  const { toast } = useApp();
  const q=useFetch(()=>getList(base).catch(()=>getList(base.replace('/admin',''))),[base]);
  const [name,setName]=useState(''); const [editing,setEditing]=useState(null);
  const save=async()=>{ if(!name.trim())return;
    try{ if(editing)await api.patch(`${base}/${idOf(editing)}`,{name}); else await api.post(base,{name});
      setName('');setEditing(null);toast('Saved');q.reload();}catch(e){toast(errMsg(e),'err');} };
  return <div className="card p-5"><h3 className="font-display font-bold mb-3">{title}</h3>
    <div className="flex gap-2 mb-3"><input className="input" value={name} onChange={e=>setName(e.target.value)}
      onKeyDown={e=>e.key==='Enter'&&save()} placeholder={`New ${title.slice(0,-1).toLowerCase()} name`}/>
      <button className="btn grad-btn shrink-0" onClick={save}>{editing?'Save':<Plus size={16}/>}</button></div>
    {q.loading?<div className="skeleton h-24"/>:(q.data||[]).length?
    <div className="divide-y max-h-80 overflow-y-auto">{(q.data||[]).map(x=>
      <div key={idOf(x)} className="py-2.5 flex items-center justify-between gap-2 text-sm">
        <span className="font-semibold truncate">{x.name||x.title}</span>
        <span className="flex gap-1 shrink-0">
          <button className="btn !p-1.5" onClick={()=>{setEditing(x);setName(x.name||x.title||'');}}><Pencil size={13}/></button>
          <button className="btn !p-1.5 !text-red-600" onClick={async()=>{if(!confirm('Delete?'))return;
            try{await api.delete(`${base}/${idOf(x)}`);toast('Deleted');q.reload();}catch(e){toast(errMsg(e),'err');}}}><Trash2 size={13}/></button>
        </span></div>)}</div>:<p className="text-sm" style={{color:'var(--muted)'}}>None yet.</p>}
  </div>;
}
