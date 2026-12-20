import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  initialTranscript, transcriptReducer, latestTranscript, readLatestForSend,
  localeFor, pickVoice, voicesForLang, waveformBars, formatDuration, voiceError,
} from '../src/voice.js';

test('interim updates live, final appends once (dedupe by index)', () => {
  let s = initialTranscript();
  s = transcriptReducer(s, { type: 'interim', text: 'hackathon ki' });
  assert.equal(latestTranscript(s), 'hackathon ki');
  s = transcriptReducer(s, { type: 'final', text: 'hackathon ki team kavali', index: '1:0' });
  assert.equal(s.finalText, 'hackathon ki team kavali');
  assert.equal(s.interimText, '');
  // duplicate final (recognition restart replay) must not double-append
  s = transcriptReducer(s, { type: 'final', text: 'hackathon ki team kavali', index: '1:0' });
  assert.equal(s.finalText, 'hackathon ki team kavali');
});

test('pause tolerance: interim clearing never loses final text', () => {
  let s = initialTranscript();
  s = transcriptReducer(s, { type: 'final', text: 'first part', index: '1:0' });
  s = transcriptReducer(s, { type: 'interim', text: '' }); // silence / pause
  s = transcriptReducer(s, { type: 'interim', text: 'second' });
  s = transcriptReducer(s, { type: 'final', text: 'second part', index: '2:0' });
  assert.equal(latestTranscript(s), 'first part second part');
});

test('send reads latest transcript from ref, not stale closure', () => {
  const ref = { current: initialTranscript() };
  const staleSnapshot = latestTranscript(ref.current); // captured early = ''
  ref.current = transcriptReducer(ref.current, { type: 'final', text: 'latest words', index: '1:0' });
  ref.current = transcriptReducer(ref.current, { type: 'interim', text: 'plus interim' });
  assert.equal(staleSnapshot, '');
  assert.equal(readLatestForSend(ref), 'latest words plus interim');
});

test('reset only on explicit cancel/new recording', () => {
  let s = transcriptReducer(initialTranscript(), { type: 'final', text: 'hello', index: '1:0' });
  s = transcriptReducer(s, { type: 'reset' });
  assert.equal(latestTranscript(s), '');
});

test('locale alignment EN/TE/HI/KN', () => {
  assert.equal(localeFor('en'), 'en-IN');
  assert.equal(localeFor('te'), 'te-IN');
  assert.equal(localeFor('hi'), 'hi-IN');
  assert.equal(localeFor('kn'), 'kn-IN');
  assert.equal(localeFor('xx'), 'en-IN');
});

test('voice picking prefers exact locale, then language, then preferred name', () => {
  const voices = [
    { name: 'US Voice', lang: 'en-US' }, { name: 'Telugu Voice', lang: 'te-IN' },
    { name: 'Hindi Voice', lang: 'hi-IN' }, { name: 'Generic TE', lang: 'te' },
  ];
  assert.equal(pickVoice(voices, 'te').name, 'Telugu Voice');
  assert.equal(pickVoice(voices, 'hi').name, 'Hindi Voice');
  assert.equal(pickVoice(voices, 'te', 'Generic TE').name, 'Generic TE');
  assert.equal(voicesForLang(voices, 'te').length, 2);
  assert.equal(voicesForLang(voices, 'kn').length, voices.length); // fallback: all
});

test('waveform + duration + localized errors', () => {
  const bars = waveformBars([0, 0.5, 1, 0.2], 4);
  assert.equal(bars.length, 4);
  assert.ok(bars.every(b => b >= 0.08 && b <= 1));
  assert.equal(formatDuration(75), '1:15');
  for (const lang of ['en', 'te', 'hi', 'kn']) {
    assert.ok(voiceError(lang, 'denied').length > 10);
    assert.ok(voiceError(lang, 'backend').length > 10);
  }
});
