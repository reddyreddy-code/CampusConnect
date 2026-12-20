import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, BarChart3, Building2, Crown, HeartHandshake, MapPin, Mic, Pause, Play, Plus, RotateCcw, Search, Send, Square, Trophy, Upload, Users, Volume2, X } from 'lucide-react';
import { api, asArray, errMsg, fmtDate, fmtDateTime, getList, idOf, nameOf, posterSrc, tryGetList, unwrap } from './api.js';
import { Empty, ErrorBox, EventCard, Field, Modal, PageHead, SkeletonGrid, StatCard, StatusChip, useApp, useFetch, roleOf } from './ui.jsx';
import { LANGS } from './i18n.js';
import { formatDuration, initialTranscript, latestTranscript, localeFor, pickVoice, readLatestForSend, transcriptReducer, voiceError, voicesForLang, waveformBars } from './voice.js';

/* ================= Assistant Chiku + robust voice ================= */
function loadVoiceSettings() {
  try { return { voiceName:'', rate:1, pitch:1, clarity:1, autoSpeak:true, ...JSON.parse(localStorage.getItem('cc_voice_settings')||'{}') }; }
  catch { return { voiceName:'', rate:1, pitch:1, clarity:1, autoSpeak:true }; }
}
function audioSrc(url) {
  if (!url) return '';
  if (/^https?:|^blob:|^data:/.test(url)) return url;
  return posterSrc({ posterUrl: url });
}
function VoiceBubble({ msg, onRetry }) {
  const audioRef = useRef(null); const [playing,setPlaying]=useState(false); const [prog,setProg]=useState(0); const [dur,setDur]=useState(msg.duration||0);
  const bars = msg.bars?.length ? msg.bars : waveformBars([], 24);
  const toggle = () => { const a=audioRef.current; if(!a) return; if(a.paused){a.play().catch(()=>{});}else a.pause(); };
  return <div>
    <div className="flex items-center gap-2 min-w-[220px]">
      <button className="w-10 h-10 rounded-full grid place-items-center bg-white/25 shrink-0" onClick={toggle} aria-label={playing?'Pause voice note':'Play voice note'}>
        {playing?<Pause size={17}/>:<Play size={17}/>}</button>
      <div className="flex items-end gap-[2px] h-9 flex-1" aria-hidden>
        {bars.map((b,i)=><span key={i} className="w-[3px] rounded-full" style={{height:`${Math.max(15,b*100)}%`,
          background: prog && i/bars.length<=prog ? '#fbbf24' : 'currentColor', opacity:.85}}/>)}
      </div>
      <span className="text-xs font-bold">{formatDuration(dur||msg.duration||0)}</span>
    </div>
    {msg.audioUrl && <audio ref={audioRef} src={audioSrc(msg.audioUrl)} preload="metadata"
      onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>{setPlaying(false);setProg(0);}}
      onLoadedMetadata={e=>setDur(e.currentTarget.duration||msg.duration||0)}
      onTimeUpdate={e=>setProg(e.currentTarget.duration?e.currentTarget.currentTime/e.currentTarget.duration:0)}/>}
    {msg.text && <p className="text-sm mt-2 whitespace-pre-wrap">{msg.text}</p>}
    {msg.error && <div className="mt-2 text-xs font-semibold bg-red-500/20 rounded-lg p-2">{msg.error}
      {onRetry && <button className="btn !py-1 !px-2 ml-2 !text-xs" onClick={()=>onRetry(msg)}><RotateCcw size={13}/> Retry send</button>}</div>}
  </div>;
}

export function Assistant() {
  const { t, lang, setLang, toast } = useApp();
  const [messages,setMessages]=useState([{id:'hello',role:'assistant',text:t('assistantHello')}]);
  const [input,setInput]=useState(''); const [busy,setBusy]=useState(false);
  const [settings,setSettings]=useState(loadVoiceSettings);
  const [voices,setVoices]=useState([]);
  const [speakingId,setSpeakingId]=useState(null);
  const [recording,setRecording]=useState(false); const [paused,setPaused]=useState(false);
  const [duration,setDuration]=useState(0); const [liveBars,setLiveBars]=useState(waveformBars([],28));
  const [pending,setPending]=useState(null); // {blob,url,duration,bars}
  const [voiceErr,setVoiceErr]=useState('');
  const [transcript,dispatch]=useReducer(transcriptReducer, undefined, initialTranscript);
  const transcriptRef=useRef(transcript); transcriptRef.current=transcript;
  const recordingRef=useRef(false); const stoppingRef=useRef(false); const discardRef=useRef(false);
  const recorderRef=useRef(null); const streamRef=useRef(null); const chunksRef=useRef([]);
  const recognitionRef=useRef(null); const recogOffsetRef=useRef(0); const recogSessionRef=useRef(0);
  const samplesRef=useRef([]); const timerRef=useRef(null); const startAtRef=useRef(0); const pausedAccRef=useRef(0); const pauseAtRef=useRef(0);
  const analyserRef=useRef(null); const audioCtxRef=useRef(null); const rafRef=useRef(null);
  const bottomRef=useRef(null); const fileRef=useRef(null);
  const langRef=useRef(lang); langRef.current=lang;
  const settingsRef=useRef(settings); settingsRef.current=settings;

  useEffect(()=>{ localStorage.setItem('cc_voice_settings',JSON.stringify(settings)); },[settings]);
  useEffect(()=>{ bottomRef.current?.scrollIntoView({behavior:'smooth'}); },[messages,pending,transcript]);
  // Load voice history (backend) — tolerant if endpoint absent
  useEffect(()=>{ let alive=true;
    api.get('/voice/messages').then(({data})=>{ if(!alive)return; const list=asArray(data,['messages']);
      if(list.length) setMessages(list.flatMap(m=>{
        const out=[];
        if(m.audioUrl||m.transcript) out.push({id:idOf(m)+'u',role:'user',text:m.transcript||'',audioUrl:m.audioUrl,duration:m.duration});
        const reply=m.replyText||m.reply; if(reply) out.push({id:idOf(m)+'a',role:'assistant',text:typeof reply==='string'?reply:reply.text||'',audioUrl:m.replyAudioUrl||m.reply?.audioUrl});
        return out.length?out:[{id:idOf(m),role:m.role||'assistant',text:m.text||m.message||''}];
      }));
    }).catch(()=>{});
    return ()=>{alive=false;};
  },[]);
  // Voices
  useEffect(()=>{ if(!('speechSynthesis' in window))return;
    const load=()=>setVoices(window.speechSynthesis.getVoices());
    load(); window.speechSynthesis.addEventListener?.('voiceschanged',load);
    return ()=>window.speechSynthesis.removeEventListener?.('voiceschanged',load);
  },[]);
  const langVoices=useMemo(()=>voicesForLang(voices,lang),[voices,lang]);

  const speak=useCallback((text,id)=>{
    if(!text)return;
    if(!('speechSynthesis' in window)){ toast(t('ttsUnsupported'),'err'); return; }
    window.speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(text);
    u.lang=localeFor(langRef.current);
    const v=pickVoice(window.speechSynthesis.getVoices(),langRef.current,settingsRef.current.voiceName);
    if(v)u.voice=v;
    u.rate=Number(settingsRef.current.rate)||1; u.pitch=Number(settingsRef.current.pitch)||1;
    u.volume=Math.min(1,Number(settingsRef.current.clarity)||1);
    u.onend=()=>setSpeakingId(null); u.onerror=()=>setSpeakingId(null);
    setSpeakingId(id||'tts'); window.speechSynthesis.speak(u);
  },[t,toast]);
  const stopSpeak=()=>{ window.speechSynthesis?.cancel(); setSpeakingId(null); };

  /* ---- recognition (transcript only; audio is MediaRecorder) ---- */
  const startRecognition=useCallback(()=>{
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR) return false; // recording still works; transcript can be typed
    try{
      const rec=new SR();
      rec.lang=localeFor(langRef.current); rec.continuous=true; rec.interimResults=true; rec.maxAlternatives=1;
      const session=++recogSessionRef.current;
      rec.onresult=(e)=>{
        for(let i=e.resultIndex;i<e.results.length;i++){
          const res=e.results[i]; const text=res[0]?.transcript||'';
          if(res.isFinal) dispatch({type:'final',text,index:`${session}:${i}`});
          else dispatch({type:'interim',text});
        }
      };
      rec.onerror=(e)=>{
        if(e.error==='not-allowed'||e.error==='service-not-allowed') setVoiceErr(voiceError(langRef.current,'denied'));
        // 'no-speech' / 'aborted' / network: keep recording; onend restarts recognition
      };
      rec.onend=()=>{
        // Pause tolerance: browser may end recognition on silence — restart while still recording.
        if(recordingRef.current && !stoppingRef.current){
          recogOffsetRef.current+=1000;
          setTimeout(()=>{ if(recordingRef.current&&!stoppingRef.current) startRecognition(); },300);
        }
      };
      recognitionRef.current=rec; rec.start(); return true;
    }catch{ return false; }
  },[]);

  const cleanupStream=()=>{
    streamRef.current?.getTracks().forEach(tr=>tr.stop()); streamRef.current=null;
    if(rafRef.current)cancelAnimationFrame(rafRef.current);
    audioCtxRef.current?.close().catch(()=>{}); audioCtxRef.current=null;
    clearInterval(timerRef.current);
  };
  useEffect(()=>()=>{ stoppingRef.current=true; recordingRef.current=false;
    try{recognitionRef.current?.stop();}catch{} try{recorderRef.current?.state!=='inactive'&&recorderRef.current?.stop();}catch{}
    cleanupStream(); window.speechSynthesis?.cancel(); },[]);

  const startRecording=async()=>{
    setVoiceErr(''); setPending(null); dispatch({type:'reset'}); transcriptRef.current=initialTranscript();
    if(!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==='undefined'){
      setVoiceErr(voiceError(lang,'unsupported')); return;
    }
    let stream;
    try{ stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}}); }
    catch(e){
      setVoiceErr(voiceError(lang, e?.name==='NotFoundError'||e?.name==='OverconstrainedError'?'noMic':'denied'));
      return;
    }
    streamRef.current=stream; chunksRef.current=[]; samplesRef.current=[];
    const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(m=>{try{return MediaRecorder.isTypeSupported(m);}catch{return false;}});
    const rec=new MediaRecorder(stream, mime?{mimeType:mime}:undefined);
    recorderRef.current=rec; stoppingRef.current=false; discardRef.current=false;
    rec.ondataavailable=(e)=>{ if(e.data?.size)chunksRef.current.push(e.data); };
    rec.onstop=()=>{
      cleanupStream(); setRecording(false); setPaused(false); recordingRef.current=false;
      try{recognitionRef.current?.stop();}catch{}
      if(discardRef.current){ dispatch({type:'reset'}); setDuration(0); return; }
      const blob=new Blob(chunksRef.current,{type:rec.mimeType||mime||'audio/webm'});
      if(!blob.size){ setVoiceErr(voiceError(langRef.current,'empty')); return; }
      const url=URL.createObjectURL(blob);
      setPending({blob,url,duration:Math.max(1,Math.round((Date.now()-startAtRef.current-pausedAccRef.current)/1000)),
        bars:waveformBars(samplesRef.current,28), mime:blob.type});
    };
    // waveform analyser
    try{ const ctx=new (window.AudioContext||window.webkitAudioContext)(); audioCtxRef.current=ctx;
      const src=ctx.createMediaStreamSource(stream); const an=ctx.createAnalyser(); an.fftSize=512; src.connect(an); analyserRef.current=an;
      const buf=new Uint8Array(an.fftSize); let last=0;
      const loop=(ts)=>{ if(!recordingRef.current)return;
        an.getByteTimeDomainData(buf);
        let peak=0; for(const v of buf)peak=Math.max(peak,Math.abs(v-128)/128);
        samplesRef.current.push(peak);
        if(ts-last>120){last=ts;setLiveBars(waveformBars(samplesRef.current.slice(-140),28));}
        rafRef.current=requestAnimationFrame(loop); };
      rafRef.current=requestAnimationFrame(loop);
    }catch{}
    recordingRef.current=true; setRecording(true); setPaused(false);
    startAtRef.current=Date.now(); pausedAccRef.current=0; setDuration(0);
    timerRef.current=setInterval(()=>{ if(!pauseAtRef.current)
      setDuration(Math.floor((Date.now()-startAtRef.current-pausedAccRef.current)/1000)); },250);
    rec.start(250); // timeslice so chunks survive long recordings / pauses
    startRecognition();
  };
  const stopRecording=()=>{ stoppingRef.current=true; try{recognitionRef.current?.stop();}catch{}
    if(recorderRef.current&&recorderRef.current.state!=='inactive')recorderRef.current.stop(); };
  const cancelRecording=()=>{ discardRef.current=true; stopRecording(); setPending(null); dispatch({type:'reset'}); setDuration(0); };
  const togglePause=()=>{
    const rec=recorderRef.current; if(!rec)return;
    if(rec.state==='recording'){ rec.pause(); pauseAtRef.current=Date.now(); setPaused(true); try{recognitionRef.current?.stop();}catch{} }
    else if(rec.state==='paused'){ rec.resume(); pausedAccRef.current+=Date.now()-pauseAtRef.current; pauseAtRef.current=0; setPaused(false); startRecognition(); }
  };
  const onUploadAudio=async(file)=>{
    if(!file)return; setVoiceErr('');
    const url=URL.createObjectURL(file);
    let dur=0,bars=waveformBars([],28);
    try{ const buf=await file.arrayBuffer();
      const ctx=new (window.AudioContext||window.webkitAudioContext)();
      const decoded=await ctx.decodeAudioData(buf.slice(0)); dur=decoded.duration;
      const ch=decoded.getChannelData(0); const step=Math.max(1,Math.floor(ch.length/600)); const samples=[];
      for(let i=0;i<ch.length;i+=step)samples.push(Math.abs(ch[i]));
      bars=waveformBars(samples,28); ctx.close();
    }catch{ /* duration filled by <audio> metadata in bubble */ }
    setPending({blob:file,url,duration:Math.round(dur),bars,mime:file.type||'audio/*',uploaded:true});
  };

  const addAssistantReply=(data,fallbackText)=>{
    const d=unwrap(data);
    const reply=d.replyText||(typeof d.reply==='string'?d.reply:d.reply?.text)||d.message||d.answer||d.text||fallbackText||'';
    const events=asArray(d,['events','recommendations','recommendedEvents']);
    const msg={id:'a'+Date.now(),role:'assistant',text:reply,audioUrl:d.replyAudioUrl||d.audioUrl||d.reply?.audioUrl,events};
    setMessages(m=>[...m,msg]);
    if(settingsRef.current.autoSpeak && reply && !msg.audioUrl) speak(reply,msg.id);
    return msg;
  };
  const sendVoice=async(existing)=>{
    // Read LATEST transcript from ref at send time — never a stale closure value.
    const text=readLatestForSend(transcriptRef) || existing?.text || '';
    const rec=existing?{blob:existing.blob,url:existing.audioUrl,duration:existing.duration,bars:existing.bars,mime:existing.blob?.type}:pending;
    if(!rec?.blob){ setVoiceErr(voiceError(lang,'empty')); return; }
    const userMsgId=existing?.id||'u'+Date.now();
    const userMsg={id:userMsgId,role:'user',text,audioUrl:rec.url,duration:rec.duration,bars:rec.bars,blob:rec.blob,pending:true};
    setMessages(m=>existing?m.map(x=>x.id===userMsgId?userMsg:x):[...m,userMsg]);
    setPending(null); dispatch({type:'reset'}); transcriptRef.current=initialTranscript();
    setBusy(true);
    try{
      const fd=new FormData();
      const ext=(rec.mime||'').includes('mp4')?'m4a':(rec.mime||'').includes('ogg')?'ogg':'webm';
      fd.append('audio',rec.blob,`voice-note.${ext}`);
      fd.append('transcript',text); fd.append('language',langRef.current);
      const {data}=await api.post('/voice/messages',fd,{headers:{'Content-Type':'multipart/form-data'}});
      const d=unwrap(data);
      setMessages(m=>m.map(x=>x.id===userMsgId?{...x,pending:false,error:'',audioUrl:d.message?.audioUrl||d.audioUrl||x.audioUrl}:x));
      addAssistantReply(data);
    }catch(e){
      // Backend unavailable: keep playable local bubble + transcript, clear error, allow retry.
      // If we have a transcript, still try text chat so the user gets an answer.
      let answered=false;
      if(text){ try{ const {data}=await api.post('/ai/chat',{message:text,language:langRef.current});
        addAssistantReply(data); answered=true; }catch{} }
      setMessages(m=>m.map(x=>x.id===userMsgId?{...x,pending:false,
        error:answered?voiceError(langRef.current,'backend'):voiceError(langRef.current,'backend')}:x));
      if(!answered) toast(voiceError(langRef.current,'backend'),'err');
    }finally{setBusy(false);}
  };
  const sendText=async()=>{
    const text=input.trim(); if(!text||busy)return;
    setInput(''); setMessages(m=>[...m,{id:'u'+Date.now(),role:'user',text}]); setBusy(true);
    try{ const {data}=await api.post('/ai/chat',{message:text,language:lang}); addAssistantReply(data); }
    catch(e){ setMessages(m=>[...m,{id:'a'+Date.now(),role:'assistant',text:`${errMsg(e)} ${t('backendHint')}`} ]); }
    finally{setBusy(false);}
  };
  const liveText=latestTranscript(transcript);

  return <div className="page-enter max-w-3xl mx-auto">
    <PageHead title={`✨ ${t('assistant')}`} sub="Chat or send a voice note in English, Telugu, Hindi or Kannada."/>
    <div className="card p-4 mb-4">
      <div className="flex flex-wrap gap-2 items-center">
        <span className="label !mb-0">Language / భాష / भाषा / ಭಾಷೆ</span>
        {LANGS.map(l=><button key={l.code} className={`btn !py-1.5 ${lang===l.code?'grad-btn':''}`} onClick={()=>setLang(l.code)}>{l.label}</button>)}
        <label className="text-sm font-semibold ml-auto flex items-center gap-2">
          <input type="checkbox" checked={settings.autoSpeak} onChange={e=>setSettings({...settings,autoSpeak:e.target.checked})}/> Voice replies</label>
      </div>
      <div className="grid sm:grid-cols-2 gap-3 mt-4">
        <Field label={`Voice (${localeFor(lang)})`}>
          <div className="flex gap-2"><select className="input" value={settings.voiceName} onChange={e=>setSettings({...settings,voiceName:e.target.value})}>
            <option value="">Auto (best {localeFor(lang)} voice)</option>
            {langVoices.map(v=><option key={v.name+v.lang} value={v.name}>{v.name} · {v.lang}</option>)}
          </select>
          <button className="btn shrink-0" onClick={()=>speak(t('assistantHello'),'preview')}><Volume2 size={16}/> Preview</button></div>
          {!langVoices.length&&<p className="text-xs mt-1" style={{color:'var(--muted)'}}>No {localeFor(lang)} voice installed on this device — browser default will be used.</p>}
        </Field>
        <div className="grid grid-cols-3 gap-3">
          {[['rate','Speed',0.7,1.3],['pitch','Pitch',0.8,1.2],['clarity','Clarity',0.5,1]].map(([k,label,min,max])=>
            <Field key={k} label={`${label} ${Number(settings[k]).toFixed(2)}`}>
              <input type="range" className="w-full" min={min} max={max} step="0.05" value={settings[k]}
                onChange={e=>setSettings({...settings,[k]:Number(e.target.value)})}/></Field>)}
        </div>
      </div>
    </div>

    <div className="card p-4 sm:p-5">
      <div className="space-y-4 max-h-[52vh] overflow-y-auto pr-1">
        {messages.map(m=><div key={m.id} className={`flex ${m.role==='user'?'justify-end':'justify-start'} fade-up`}>
          <div className={`max-w-[88%] sm:max-w-[78%] rounded-3xl px-4 py-3 ${m.role==='user'?'text-white rounded-br-md':'rounded-bl-md'}`}
            style={m.role==='user'?{background:'linear-gradient(135deg,#7c3aed,#db2777)'}:{background:'rgba(124,58,237,.09)'}}>
            {m.audioUrl||m.blob ? <VoiceBubble msg={m} onRetry={m.error?sendVoice:null}/>
              : <p className="whitespace-pre-wrap text-[15px]">{m.text}</p>}
            {m.pending&&<p className="text-xs mt-1 opacity-80">Sending…</p>}
            {m.events?.length>0&&<div className="grid gap-3 mt-3">{m.events.slice(0,3).map(ev=><EventCard key={idOf(ev)} ev={ev}/>)}</div>}
            {m.role==='assistant'&&m.text&&<div className="flex gap-2 mt-2">
              {speakingId===m.id
                ?<button className="btn !py-1 !px-2 !text-xs" onClick={stopSpeak}><Square size={13}/> Stop</button>
                :<button className="btn !py-1 !px-2 !text-xs" onClick={()=>speak(m.text,m.id)}><Play size={13}/> Play voice</button>}
              <button className="btn !py-1 !px-2 !text-xs" onClick={()=>speak(m.text,m.id)}><RotateCcw size={13}/> Replay</button>
            </div>}
          </div></div>)}
        {busy&&<p className="text-sm font-semibold" style={{color:'var(--muted)'}}>Chiku is thinking…</p>}
        <div ref={bottomRef}/>
      </div>

      {voiceErr&&<div className="mt-4 p-3 rounded-2xl bg-red-500/10 text-red-600 text-sm font-semibold flex flex-wrap gap-2 items-center">
        <span className="flex-1">{voiceErr}</span>
        <button className="btn !py-1.5" onClick={()=>fileRef.current?.click()}><Upload size={15}/> Upload audio</button>
      </div>}

      {recording&&<div className="mt-4 p-4 rounded-2xl border-2 border-pink-500/50 fade-up" aria-live="polite">
        <div className="flex items-center gap-3"><span className="live-dot"/>
          <b>{paused?'Paused':t('listening')} · {formatDuration(duration)}</b>
          <div className="flex items-end gap-[2px] h-8 flex-1">{liveBars.map((b,i)=>
            <span key={i} className="w-[3px] rounded-full bg-pink-500" style={{height:`${Math.max(12,b*100)}%`}}/>)}</div></div>
        <p className="text-sm mt-2" style={{color:'var(--muted)'}}>{t('listeningHint')} Pauses are fine — recording continues until you tap Stop.</p>
        <div className="mt-2 p-3 rounded-xl min-h-[52px]" style={{background:'rgba(124,58,237,.07)'}}>
          <span className="font-semibold">{transcript.finalText}</span>
          {transcript.interimText&&<span style={{color:'var(--muted)'}}> {transcript.interimText}</span>}
          {!liveText&&<span style={{color:'var(--muted)'}}>Transcript will appear here… (audio is recorded even if transcript is unavailable)</span>}
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <button className="btn grad-btn" onClick={stopRecording}><Square size={16}/> Stop</button>
          <button className="btn" onClick={togglePause}>{paused?<><Play size={16}/> Resume</>:<><Pause size={16}/> Pause</>}</button>
          <button className="btn !text-red-600" onClick={cancelRecording}><X size={16}/> Cancel</button>
        </div>
      </div>}

      {pending&&!recording&&<div className="mt-4 p-4 rounded-2xl fade-up" style={{background:'rgba(16,185,129,.1)'}}>
        <p className="font-bold text-sm mb-2">🎙️ Voice note ready — listen, check transcript, then send</p>
        <VoiceBubble msg={{audioUrl:pending.url,duration:pending.duration,bars:pending.bars,text:''}}/>
        <textarea className="input mt-3" rows={2} value={liveText} placeholder="Transcript (editable — type here if speech recognition missed it)"
          onChange={e=>dispatch({type:'setFinal',text:e.target.value})}/>
        <div className="flex flex-wrap gap-2 mt-3">
          <button className="btn grad-btn" disabled={busy} onClick={()=>sendVoice()}><Send size={16}/> Send voice note</button>
          <button className="btn" onClick={()=>{setPending(null);dispatch({type:'reset'});startRecording();}}><RotateCcw size={16}/> Re-record</button>
          <button className="btn !text-red-600" onClick={()=>{setPending(null);dispatch({type:'reset'});}}><X size={16}/> Discard</button>
        </div>
      </div>}

      <div className="flex gap-2 mt-4">
        <button className={`btn !px-3 ${recording?'!bg-red-600 !text-white':''}`} disabled={recording}
          onClick={startRecording} aria-label="Record voice note" title="Record voice note"><Mic size={19}/></button>
        <button className="btn !px-3" onClick={()=>fileRef.current?.click()} aria-label="Upload audio file" title="Upload audio file"><Upload size={18}/></button>
        <input ref={fileRef} type="file" accept="audio/*" className="hidden" onChange={e=>{onUploadAudio(e.target.files[0]);e.target.value='';}}/>
        <input className="input flex-1" value={input} onChange={e=>setInput(e.target.value)}
          onKeyDown={e=>e.key==='Enter'&&sendText()} placeholder={t('askChiku')}/>
        <button className="btn grad-btn !px-4" onClick={sendText} disabled={busy} aria-label={t('send')}><Send size={18}/></button>
      </div>
      <div className="flex gap-2 mt-3 flex-wrap">
        {['Show free events this week','Hackathon ki team kavali','मुझे cultural events दिखाओ','ನಾಳೆ ಯಾವ ಕಾರ್ಯಕ್ರಮಗಳಿವೆ?'].map(s=>
          <button key={s} className="chip !py-1.5 !px-3" onClick={()=>setInput(s)}>{s}</button>)}
      </div>
    </div>
  </div>;
}

/* ================= Leaderboard ================= */
export function Leaderboard() {
  const { t } = useApp();
  const q=useFetch(()=>tryGetList(['/leaderboard','/leaderboard/me']),[]);
  const rows=(q.data||[]).map((r,i)=>({...r,_rank:r.rank||i+1,_pts:r.points??r.score??r.xp??0,_name:nameOf(r.user||r)}))
    .sort((a,b)=>b._pts-a._pts);
  const podium=[rows[1],rows[0],rows[2]].filter(Boolean);
  return <div className="page-enter"><PageHead title={`🏆 ${t('leaderboard')}`} sub="Points for registering, attending, winning and helping the community."/>
    {q.loading?<SkeletonGrid n={3}/>:q.error?<ErrorBox msg={q.error} retry={q.reload}/>
    :rows.length?<>
      <div className="grid grid-cols-3 gap-3 items-end max-w-2xl mx-auto mb-8 stagger">
        {podium.map((r,i)=>{const first=r._rank===1;return <div key={idOf(r)||r._name} className={`card p-5 text-center hover-lift ${first?'!py-8':''}`}
          style={first?{background:'linear-gradient(160deg,rgba(245,158,11,.25),var(--card))'}:{}}>
          {first?<Crown className="mx-auto text-amber-500" size={34}/>:<Award className="mx-auto text-violet-500" size={28}/>}
          <div className="font-display font-extrabold mt-2 truncate">{r._name}</div>
          <div className="font-display text-2xl font-extrabold grad-text"><CountUpSafe value={r._pts}/></div>
          <span className="chip">#{r._rank}</span>
          {(r.badges||[]).length>0&&<div className="mt-2 flex flex-wrap gap-1 justify-center">{r.badges.slice(0,3).map(b=><span key={nameOf(b)} className="chip chip-amber">{nameOf(b)}</span>)}</div>}
        </div>;})}
      </div>
      <div className="card overflow-x-auto"><table><thead><tr><th>Rank</th><th>Student</th><th>Department</th><th>Badges</th><th>Points</th></tr></thead>
        <tbody>{rows.map(r=><tr key={idOf(r)||r._rank}><td><b>#{r._rank}</b></td><td className="font-semibold">{r._name}</td>
          <td>{nameOf(r.department||r.user?.department)}</td>
          <td>{(r.badges||[]).map(b=><span key={nameOf(b)} className="chip chip-amber mr-1">{nameOf(b)}</span>)}</td>
          <td className="font-extrabold">{Number(r._pts).toLocaleString('en-IN')}</td></tr>)}</tbody></table></div>
    </>:<Empty title="No leaderboard yet" sub="Attend events to earn your first points."/>}
  </div>;
}
function CountUpSafe({value}){ const [n,setN]=useState(0);
  useEffect(()=>{let raf;const s=performance.now();const tick=now=>{const p=Math.min(1,(now-s)/900);
    setN(Math.round((Number(value)||0)*(1-Math.pow(1-p,3))));if(p<1)raf=requestAnimationFrame(tick);};
    raf=requestAnimationFrame(tick);return()=>cancelAnimationFrame(raf);},[value]);
  return <>{n.toLocaleString('en-IN')}</>; }

/* ================= Team Finder ================= */
export function Teams() {
  const { t, toast, user } = useApp();
  const q=useFetch(()=>tryGetList(['/team-posts','/teams','/team-finder']),[]);
  const myReq=useFetch(()=>tryGetList(['/team-requests/me','/me/team-requests']).catch(()=>[]),[]);
  const [open,setOpen]=useState(false); const [f,setF]=useState({title:'',eventId:'',skills:'',description:'',membersNeeded:2});
  const events=useFetch(()=>getList('/events').catch(()=>[]),[]);
  const set=k=>e=>setF({...f,[k]:e.target.value});
  return <div className="page-enter"><PageHead title={t('teamFinder')} sub="Find teammates for hackathons, fests and competitions."
    action={<button className="btn grad-btn" onClick={()=>setOpen(true)}><Plus size={16}/> Post requirement</button>}/>
    {q.loading?<SkeletonGrid/>:q.error?<ErrorBox msg={q.error} retry={q.reload}/>
    :(q.data||[]).length?<div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 stagger">{(q.data||[]).map(p=>
      <div key={idOf(p)} className="card p-5 hover-lift">
        <h3 className="font-display font-bold">{p.title||nameOf(p.event)||'Team needed'}</h3>
        <p className="text-sm mt-1" style={{color:'var(--muted)'}}>{p.description||''}</p>
        <div className="flex flex-wrap gap-1 mt-3">{(Array.isArray(p.skills)?p.skills:String(p.skills||'').split(',')).filter(Boolean).map(s=><span key={s} className="chip">{String(s).trim()}</span>)}</div>
        <p className="text-xs mt-3" style={{color:'var(--muted)'}}>By {nameOf(p.user||p.author)} · Needs {p.membersNeeded||p.needed||'?'} · {fmtDate(p.createdAt)}</p>
        <button className="btn grad-btn w-full justify-center mt-4" onClick={async()=>{
          const msg=prompt('Message to the team leader:','Hi! I would love to join your team.'); if(msg===null)return;
          try{await api.post(`/team-posts/${idOf(p)}/request`,{message:msg});toast('Request sent!');}
          catch(e){toast(errMsg(e),'err');}}}><Users size={16}/> Request to join</button>
      </div>)}</div>:<Empty title="No team posts yet" action={<button className="btn grad-btn" onClick={()=>setOpen(true)}>Create the first post</button>}/>}
    {(myReq.data||[]).length>0&&<><h2 className="font-display text-xl font-extrabold mt-8 mb-3">My requests</h2>
      <div className="card divide-y">{(myReq.data||[]).map(r=><div key={idOf(r)} className="p-4 flex justify-between gap-3">
        <span className="text-sm"><b>{nameOf(r.post||r.teamPost)||'Team'}</b> — {r.message||''}</span><StatusChip status={r.status}/></div>)}</div></>}
    <Modal open={open} onClose={()=>setOpen(false)} title="Post a team requirement">
      <form className="space-y-4" onSubmit={async e=>{e.preventDefault();
        try{await api.post('/team-posts',{...f,skills:f.skills.split(',').map(s=>s.trim()).filter(Boolean),membersNeeded:Number(f.membersNeeded)});
          setOpen(false);toast('Team post published');q.reload();}catch(err){toast(errMsg(err),'err');}}}>
        <Field label="Title"><input className="input" required value={f.title} onChange={set('title')} placeholder="Need a UI designer for hackathon"/></Field>
        <Field label="Event (optional)"><select className="input" value={f.eventId} onChange={set('eventId')}><option value="">—</option>
          {(events.data||[]).map(ev=><option key={idOf(ev)} value={idOf(ev)}>{ev.title}</option>)}</select></Field>
        <Field label="Skills needed (comma separated)"><input className="input" value={f.skills} onChange={set('skills')} placeholder="React, Figma, Python"/></Field>
        <Field label="Members needed"><input className="input" type="number" min="1" value={f.membersNeeded} onChange={set('membersNeeded')}/></Field>
        <Field label="Description"><textarea className="input" rows={3} value={f.description} onChange={set('description')}/></Field>
        <button className="btn grad-btn w-full justify-center !py-3">Publish post</button>
      </form></Modal>
  </div>;
}

/* ================= Venues ================= */
export function Venues() {
  const { t, toast, user } = useApp();
  const q=useFetch(()=>getList('/venues'),[]);
  const bookings=useFetch(()=>tryGetList(['/venue-bookings','/venue-bookings/me','/me/venue-bookings']).catch(()=>[]),[]);
  const [sel,setSel]=useState(null); const [f,setF]=useState({date:'',startTime:'',endTime:'',purpose:''});
  const set=k=>e=>setF({...f,[k]:e.target.value});
  return <div className="page-enter"><PageHead title={t('venues')} sub="Check availability and book halls, labs and grounds. Conflicts are flagged instantly."/>
    {q.loading?<SkeletonGrid/>:q.error?<ErrorBox msg={q.error} retry={q.reload}/>
    :(q.data||[]).length?<div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 stagger">{(q.data||[]).map(v=>
      <div key={idOf(v)} className="card p-5 hover-lift">
        <Building2 className="text-violet-600" size={28}/>
        <h3 className="font-display font-bold text-lg mt-2">{v.name}</h3>
        <p className="text-sm" style={{color:'var(--muted)'}}>{v.description||v.location||''}</p>
        <div className="flex gap-2 mt-3 flex-wrap"><span className="chip"><Users size={12}/> {v.capacity||'—'}</span>
          {v.location&&<span className="chip chip-cyan"><MapPin size={12}/> {v.location}</span>}
          <StatusChip status={v.status||'available'}/></div>
        {(v.facilities||[]).length>0&&<p className="text-xs mt-2" style={{color:'var(--muted)'}}>{(Array.isArray(v.facilities)?v.facilities:[v.facilities]).join(' · ')}</p>}
        <button className="btn grad-btn w-full justify-center mt-4" onClick={()=>setSel(v)}>{t('bookVenue')}</button>
      </div>)}</div>:<Empty title="No venues listed yet"/>}
    {(bookings.data||[]).length>0&&<><h2 className="font-display text-xl font-extrabold mt-8 mb-3">Bookings</h2>
      <div className="card overflow-x-auto"><table><thead><tr><th>Venue</th><th>Date</th><th>Time</th><th>Purpose</th><th>{t('status')}</th></tr></thead>
      <tbody>{(bookings.data||[]).map(b=><tr key={idOf(b)}><td className="font-semibold">{nameOf(b.venue)}</td><td>{fmtDate(b.date||b.startTime)}</td>
        <td>{b.startTime&&String(b.startTime).length<=5?b.startTime:fmtDateTime(b.startTime)} – {b.endTime&&String(b.endTime).length<=5?b.endTime:''}</td>
        <td>{b.purpose||''}</td><td><StatusChip status={b.status}/></td></tr>)}</tbody></table></div></>}
    <Modal open={!!sel} onClose={()=>setSel(null)} title={`Book — ${sel?.name||''}`}>
      <form className="space-y-4" onSubmit={async e=>{e.preventDefault();
        try{await api.post('/venue-bookings',{venueId:idOf(sel),venue:idOf(sel),...f});
          toast('Booking requested! Faculty approval may be required.');setSel(null);bookings.reload();}
        catch(err){toast(errMsg(err,'Booking conflict — that slot is already taken.'),'err');}}}>
        <Field label={t('date')}><input className="input" type="date" required value={f.date} onChange={set('date')}/></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start"><input className="input" type="time" required value={f.startTime} onChange={set('startTime')}/></Field>
          <Field label="End"><input className="input" type="time" required value={f.endTime} onChange={set('endTime')}/></Field></div>
        <Field label="Purpose"><input className="input" required value={f.purpose} onChange={set('purpose')} placeholder="Club workshop"/></Field>
        <button className="btn grad-btn w-full justify-center !py-3">{t('bookVenue')}</button>
      </form></Modal>
  </div>;
}

/* ================= Clubs ================= */
export function Clubs() {
  const { t, toast } = useApp();
  const q=useFetch(()=>getList('/clubs'),[]);
  const [sel,setSel]=useState(null);
  const detail=useFetch(async()=>{ if(!sel)return null;
    const [posts,members]=await Promise.all([
      getList(`/clubs/${idOf(sel)}/posts`).catch(()=>[]),
      getList(`/clubs/${idOf(sel)}/members`).catch(()=>[])]);
    return {posts,members}; },[sel? idOf(sel):'']);
  const [post,setPost]=useState('');
  const act=async(club,action)=>{ try{await api.post(`/clubs/${idOf(club)}/${action}`);toast(action==='join'?'Joined club 🎉':'Left club');q.reload();}
    catch(e){toast(errMsg(e),'err');} };
  return <div className="page-enter"><PageHead title={t('clubs')} sub="Join clubs, follow posts and meet members."/>
    {q.loading?<SkeletonGrid/>:q.error?<ErrorBox msg={q.error} retry={q.reload}/>
    :(q.data||[]).length?<div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 stagger">{(q.data||[]).map(c=>
      <div key={idOf(c)} className="card p-5 hover-lift">
        <div className="w-12 h-12 rounded-2xl grid place-items-center text-white font-display font-extrabold text-xl" style={{background:'linear-gradient(135deg,#06b6d4,#7c3aed)'}}>{(c.name||'C')[0]}</div>
        <h3 className="font-display font-bold text-lg mt-3">{c.name}</h3>
        <p className="text-sm line-clamp-2" style={{color:'var(--muted)'}}>{c.description||''}</p>
        <div className="flex gap-2 mt-3"><span className="chip"><Users size={12}/> {c.membersCount??c.memberCount??(c.members?.length||0)} members</span>
          {c.department&&<span className="chip chip-cyan">{nameOf(c.department)}</span>}</div>
        <div className="flex gap-2 mt-4">
          <button className="btn grad-btn flex-1 justify-center" onClick={()=>act(c,c.isMember?'leave':'join')}>{c.isMember?t('leave'):t('join')}</button>
          <button className="btn flex-1 justify-center" onClick={()=>setSel(c)}>Open hub</button></div>
      </div>)}</div>:<Empty title="No clubs yet"/>}
    <Modal open={!!sel} onClose={()=>setSel(null)} title={sel?.name||'Club'} wide>
      {detail.loading?<div className="skeleton h-40"/>:<div className="grid md:grid-cols-2 gap-5">
        <div><h4 className="font-bold mb-2">Posts</h4>
          <div className="space-y-2 mb-3 max-h-64 overflow-y-auto">{(detail.data?.posts||[]).length?(detail.data.posts).map(p=>
            <div key={idOf(p)} className="p-3 rounded-xl" style={{background:'rgba(124,58,237,.06)'}}>
              <b className="text-sm">{nameOf(p.user||p.author)}</b><p className="text-sm">{p.content||p.text}</p>
              <p className="text-xs" style={{color:'var(--muted)'}}>{fmtDateTime(p.createdAt)}</p></div>)
            :<p className="text-sm" style={{color:'var(--muted)'}}>No posts yet.</p>}</div>
          <div className="flex gap-2"><input className="input" value={post} onChange={e=>setPost(e.target.value)} placeholder="Share with the club…"/>
            <button className="btn grad-btn" onClick={async()=>{if(!post.trim())return;
              try{await api.post(`/clubs/${idOf(sel)}/posts`,{content:post});setPost('');detail.reload();}catch(e){toast(errMsg(e),'err');}}}>Post</button></div>
        </div>
        <div><h4 className="font-bold mb-2">Members ({(detail.data?.members||[]).length})</h4>
          <div className="space-y-2 max-h-80 overflow-y-auto">{(detail.data?.members||[]).map(m=>
            <div key={idOf(m)} className="flex items-center gap-3"><span className="w-9 h-9 rounded-full grid place-items-center text-white font-bold" style={{background:'linear-gradient(135deg,#7c3aed,#db2777)'}}>{nameOf(m.user||m)[0]}</span>
            <span className="text-sm font-semibold">{nameOf(m.user||m)}</span>{m.role&&<span className="chip">{m.role}</span>}</div>)}</div>
        </div></div>}
    </Modal>
  </div>;
}

/* ================= Polls ================= */
export function Polls() {
  const { t, toast } = useApp();
  const q=useFetch(()=>getList('/polls'),[]);
  const [open,setOpen]=useState(false); const [question,setQuestion]=useState(''); const [options,setOptions]=useState(['','']);
  return <div className="page-enter"><PageHead title={t('polls')} sub="Have your say in campus decisions."
    action={<button className="btn grad-btn" onClick={()=>setOpen(true)}><Plus size={16}/> Create poll</button>}/>
    {q.loading?<SkeletonGrid/>:q.error?<ErrorBox msg={q.error} retry={q.reload}/>
    :(q.data||[]).length?<div className="grid sm:grid-cols-2 gap-4 stagger">{(q.data||[]).map(p=>{
      const opts=(p.options||[]).map(o=>typeof o==='string'?{text:o,votes:0}:o);
      const total=opts.reduce((s,o)=>s+(o.votes||o.count||0),0)||p.totalVotes||0;
      return <div key={idOf(p)} className="card p-5 hover-lift">
        <h3 className="font-display font-bold">{p.question||p.title}</h3>
        <p className="text-xs mt-1" style={{color:'var(--muted)'}}>{total} votes · {fmtDate(p.createdAt)}{p.endsAt?` · ends ${fmtDate(p.endsAt)}`:''}</p>
        <div className="space-y-2 mt-4">{opts.map((o,i)=>{const votes=o.votes||o.count||0;const pct=total?Math.round(votes/total*100):0;
          return <button key={idOf(o)||i} className="w-full text-left relative rounded-xl border overflow-hidden p-3 font-semibold text-sm hover:border-violet-500 transition"
            style={{borderColor:'var(--border)'}} onClick={async()=>{
              try{await api.post(`/polls/${idOf(p)}/vote`,{optionIndex:i,optionId:idOf(o)||undefined,option:o.text});toast('Vote recorded 🗳️');q.reload();}
              catch(e){toast(errMsg(e),'err');}}}>
            <span className="absolute inset-y-0 left-0" style={{width:`${pct}%`,background:'rgba(124,58,237,.16)',transition:'width .6s'}}/>
            <span className="relative flex justify-between"><span>{o.text||o.label}</span><span>{pct}% ({votes})</span></span>
          </button>;})}</div>
      </div>;})}</div>:<Empty title="No polls yet" action={<button className="btn grad-btn" onClick={()=>setOpen(true)}>Create a poll</button>}/>}
    <Modal open={open} onClose={()=>setOpen(false)} title="Create poll">
      <form className="space-y-3" onSubmit={async e=>{e.preventDefault();
        try{await api.post('/polls',{question,options:options.filter(o=>o.trim())});setOpen(false);toast('Poll created');q.reload();}
        catch(err){toast(errMsg(err),'err');}}}>
        <Field label="Question"><input className="input" required value={question} onChange={e=>setQuestion(e.target.value)}/></Field>
        {options.map((o,i)=><input key={i} className="input" value={o} placeholder={`Option ${i+1}`}
          onChange={e=>setOptions(options.map((x,j)=>j===i?e.target.value:x))}/>)}
        <button type="button" className="btn" onClick={()=>setOptions([...options,''])}>+ Option</button>
        <button className="btn grad-btn w-full justify-center !py-3">Publish poll</button>
      </form></Modal>
  </div>;
}

/* ================= Lost & Found ================= */
export function LostFound() {
  const { t, toast } = useApp();
  const q=useFetch(()=>tryGetList(['/lost-found','/lostfound']),[]);
  const [open,setOpen]=useState(false); const [filter,setFilter]=useState('');
  const [f,setF]=useState({title:'',description:'',location:'',type:'lost',contact:''});
  const set=k=>e=>setF({...f,[k]:e.target.value});
  let items=q.data||[]; if(filter)items=items.filter(x=>String(x.type||x.status||'').toLowerCase().includes(filter));
  return <div className="page-enter"><PageHead title={t('lostFound')} sub="Lost something? Found something? Help it get home."
    action={<button className="btn grad-btn" onClick={()=>setOpen(true)}><Plus size={16}/> Report item</button>}/>
    <div className="flex gap-2 mb-5">{[['','All'],['lost','Lost'],['found','Found'],['resolved','Resolved']].map(([v,l])=>
      <button key={v} className={`btn !py-1.5 ${filter===v?'grad-btn':''}`} onClick={()=>setFilter(v)}>{l}</button>)}</div>
    {q.loading?<SkeletonGrid/>:q.error?<ErrorBox msg={q.error} retry={q.reload}/>
    :items.length?<div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 stagger">{items.map(x=>
      <div key={idOf(x)} className="card p-5 hover-lift">
        <div className="flex justify-between gap-2"><h3 className="font-display font-bold">{x.title||x.itemName||'Item'}</h3>
          <StatusChip status={x.status||x.type}/></div>
        <p className="text-sm mt-1" style={{color:'var(--muted)'}}>{x.description||''}</p>
        <p className="text-xs mt-3 flex items-center gap-1" style={{color:'var(--muted)'}}><MapPin size={13}/>{x.location||'—'} · {fmtDate(x.createdAt)} · by {nameOf(x.user||x.reportedBy)}</p>
        <div className="flex gap-2 mt-4">
          <button className="btn flex-1 justify-center" onClick={async()=>{
            try{await api.patch(`/lost-found/${idOf(x)}`,{status:'claimed'});toast('Claim sent to the reporter');q.reload();}
            catch(e){toast(errMsg(e),'err');}}}><HeartHandshake size={15}/> {t('claim')}</button>
          <button className="btn flex-1 justify-center" onClick={async()=>{
            try{await api.patch(`/lost-found/${idOf(x)}`,{status:'resolved'});toast('Marked resolved 🎉');q.reload();}
            catch(e){toast(errMsg(e),'err');}}}>{t('resolve')}</button>
        </div></div>)}</div>:<Empty title="Nothing reported here"/>}
    <Modal open={open} onClose={()=>setOpen(false)} title="Report lost / found item">
      <form className="space-y-4" onSubmit={async e=>{e.preventDefault();
        const fd=new FormData(); Object.entries(f).forEach(([k,v])=>fd.append(k,v));
        const file=e.target.photo?.files?.[0]; if(file)fd.append('photo',file);
        try{await api.post('/lost-found',fd,{headers:{'Content-Type':'multipart/form-data'}});
          setOpen(false);toast('Item reported');q.reload();}catch(err){toast(errMsg(err),'err');}}}>
        <Field label="Type"><select className="input" value={f.type} onChange={set('type')}><option value="lost">Lost</option><option value="found">Found</option></select></Field>
        <Field label="Item title"><input className="input" required value={f.title} onChange={set('title')} placeholder="Blue water bottle"/></Field>
        <Field label="Description"><textarea className="input" rows={2} value={f.description} onChange={set('description')}/></Field>
        <Field label="Location"><input className="input" value={f.location} onChange={set('location')} placeholder="Near library"/></Field>
        <Field label="Contact"><input className="input" value={f.contact} onChange={set('contact')}/></Field>
        <Field label="Photo (optional)"><input className="input" type="file" name="photo" accept="image/*"/></Field>
        <button className="btn grad-btn w-full justify-center !py-3">Submit report</button>
      </form></Modal>
  </div>;
}
export { BarChart3, Search, Trophy };
