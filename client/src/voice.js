// Pure voice helpers — unit-tested in tests/voice.test.mjs
export const LOCALES = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN', kn: 'kn-IN' };
export const localeFor = (lang) => LOCALES[lang] || 'en-IN';

export const initialTranscript = () => ({ finalText: '', interimText: '', segments: [] });

/**
 * Transcript reducer. Final segments are appended once (by result index when given),
 * interim text is replaced live. Short pauses never clear anything — only
 * explicit 'reset' (Cancel / new recording) clears.
 */
export function transcriptReducer(state, action) {
  switch (action.type) {
    case 'interim':
      return { ...state, interimText: String(action.text || '') };
    case 'final': {
      const text = String(action.text || '').trim();
      if (!text) return { ...state, interimText: '' };
      const key = action.index != null ? `idx:${action.index}:${text}` : null;
      if (key && state.segments.includes(key)) return { ...state, interimText: '' };
      return {
        finalText: [state.finalText.trim(), text].filter(Boolean).join(' '),
        interimText: '',
        segments: key ? [...state.segments, key] : state.segments,
      };
    }
    case 'setFinal':
      return { ...state, finalText: String(action.text || ''), interimText: '' };
    case 'reset':
      return initialTranscript();
    default:
      return state;
  }
}
/** Latest text to send: final + any not-yet-final interim, read from a ref at send time. */
export function latestTranscript(state) {
  if (!state) return '';
  return [String(state.finalText || '').trim(), String(state.interimText || '').trim()].filter(Boolean).join(' ').trim();
}
/** Simulates the send path: always reads the ref's current value, never a stale closure. */
export function readLatestForSend(ref) {
  return latestTranscript(ref?.current);
}
export function pickVoice(voices, lang, preferredName) {
  const list = Array.isArray(voices) ? voices : [];
  if (preferredName) { const p = list.find(v => v.name === preferredName); if (p) return p; }
  const locale = localeFor(lang).toLowerCase();
  const prefix = locale.split('-')[0];
  return list.find(v => String(v.lang || '').toLowerCase() === locale)
      || list.find(v => String(v.lang || '').toLowerCase().startsWith(prefix + '-'))
      || list.find(v => String(v.lang || '').toLowerCase().startsWith(prefix))
      || list.find(v => v.default) || list[0] || null;
}
export function voicesForLang(voices, lang) {
  const prefix = localeFor(lang).split('-')[0];
  const filtered = (voices || []).filter(v => String(v.lang || '').toLowerCase().startsWith(prefix));
  return filtered.length ? filtered : (voices || []);
}
export function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** Downsample amplitude samples (0..1) into N waveform bars (0..1). */
export function waveformBars(samples, bars = 28) {
  const arr = Array.from(samples || []);
  if (!arr.length) return Array.from({ length: bars }, () => 0.15);
  const out = [];
  const per = arr.length / bars;
  for (let i = 0; i < bars; i++) {
    const slice = arr.slice(Math.floor(i * per), Math.max(Math.floor((i + 1) * per), Math.floor(i * per) + 1));
    out.push(Math.min(1, Math.max(0.08, Math.max(...slice.map(x => Math.abs(Number(x) || 0))))));
  }
  return out;
}
export const VOICE_ERRORS = {
  en: { denied:'Microphone permission denied. Allow mic access in browser settings, or upload an audio file instead.',
        unsupported:'Voice recording is not supported in this browser. Upload an audio file or type your message.',
        noMic:'No microphone found on this device. Upload an audio file or type instead.',
        backend:'Voice saved on this device, but the server could not process it yet. Your recording is not lost — try Send again.',
        empty:'Nothing recorded yet. Tap the mic, speak, then tap Stop.' },
  te: { denied:'మైక్ అనుమతి నిరాకరించబడింది. బ్రౌజర్ సెట్టింగ్స్‌లో మైక్ అనుమతించండి, లేదా ఆడియో ఫైల్ అప్‌లోడ్ చేయండి.',
        unsupported:'ఈ బ్రౌజర్‌లో వాయిస్ రికార్డింగ్ మద్దతు లేదు. ఆడియో ఫైల్ అప్‌లోడ్ చేయండి లేదా టైప్ చేయండి.',
        noMic:'ఈ పరికరంలో మైక్ కనబడలేదు. ఆడియో ఫైల్ అప్‌లోడ్ చేయండి లేదా టైప్ చేయండి.',
        backend:'వాయిస్ ఈ పరికరంలో సేవ్ అయింది, కానీ సర్వర్ ఇంకా ప్రాసెస్ చేయలేకపోయింది. మీ రికార్డింగ్ పోలేదు — మళ్లీ పంపండి.',
        empty:'ఇంకా ఏమీ రికార్డ్ కాలేదు. మైక్ నొక్కి, మాట్లాడి, Stop నొక్కండి.' },
  hi: { denied:'माइक अनुमति अस्वीकार हुई। ब्राउज़र सेटिंग्स में माइक अनुमति दें, या ऑडियो फ़ाइल अपलोड करें।',
        unsupported:'इस ब्राउज़र में वॉयस रिकॉर्डिंग समर्थित नहीं है। ऑडियो फ़ाइल अपलोड करें या टाइप करें।',
        noMic:'इस डिवाइस पर माइक नहीं मिला। ऑडियो फ़ाइल अपलोड करें या टाइप करें।',
        backend:'वॉयस इस डिवाइस पर सहेजी गई, लेकिन सर्वर अभी प्रोसेस नहीं कर सका। आपकी रिकॉर्डिंग सुरक्षित है — फिर भेजें।',
        empty:'अभी कुछ रिकॉर्ड नहीं हुआ। माइक दबाएँ, बोलें, फिर Stop दबाएँ।' },
  kn: { denied:'ಮೈಕ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಮೈಕ್ ಅನುಮತಿಸಿ, ಅಥವಾ ಆಡಿಯೋ ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
        unsupported:'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ರೆಕಾರ್ಡಿಂಗ್ ಬೆಂಬಲಿತವಲ್ಲ. ಆಡಿಯೋ ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.',
        noMic:'ಈ ಸಾಧನದಲ್ಲಿ ಮೈಕ್ ಸಿಗಲಿಲ್ಲ. ಆಡಿಯೋ ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.',
        backend:'ಧ್ವನಿ ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ, ಆದರೆ ಸರ್ವರ್ ಇನ್ನೂ ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲಾಗಲಿಲ್ಲ. ನಿಮ್ಮ ರೆಕಾರ್ಡಿಂಗ್ ಕಳೆದುಹೋಗಿಲ್ಲ — ಮತ್ತೆ ಕಳುಹಿಸಿ.',
        empty:'ಇನ್ನೂ ಏನೂ ರೆಕಾರ್ಡ್ ಆಗಿಲ್ಲ. ಮೈಕ್ ಒತ್ತಿ, ಮಾತನಾಡಿ, Stop ಒತ್ತಿ.' },
};
export const voiceError = (lang, key) => (VOICE_ERRORS[lang] || VOICE_ERRORS.en)[key] || VOICE_ERRORS.en[key];
