// Chinese speech from the browser's own voices (no audio files).

import { prefs } from './store.js';

export const ttsSupported = 'speechSynthesis' in window;
let voice = null;
let voicesChecked = false;
const listeners = new Set();

function pickVoice() {
  if (!ttsSupported) return;
  const vs = speechSynthesis.getVoices();
  if (!vs.length) return;
  voicesChecked = true;
  voice =
    vs.find((v) => /^zh[-_]CN$/i.test(v.lang)) ||
    vs.find((v) => /^(zh|cmn)/i.test(v.lang) && !/HK|TW|yue/i.test(v.lang)) ||
    vs.find((v) => /^zh/i.test(v.lang)) ||
    null;
  listeners.forEach((fn) => fn());
}
if (ttsSupported) {
  pickVoice();
  speechSynthesis.addEventListener('voiceschanged', pickVoice);
}

/** True when we know there is no Chinese voice on this device. */
export const noVoice = () => !ttsSupported || (voicesChecked && !voice);
/** Call fn when the voices change; returns a function that stops it. */
export const onVoices = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

let lastBtn = null;

export function speak(text, btn, done) {
  if (!ttsSupported) return;
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  if (voice) u.voice = voice;
  u.rate = prefs.slow ? 0.6 : 0.9;
  lastBtn?.classList.remove('on');
  if (btn) { btn.classList.add('on'); lastBtn = btn; }
  const cancelled = (e) => /interrupt|cancel/.test(e?.error || '');
  u.onend = () => { btn?.classList.remove('on'); done?.(); };
  u.onerror = (e) => { btn?.classList.remove('on'); if (!cancelled(e)) done?.(); };
  speechSynthesis.speak(u);
}

export function stopSpeech() {
  if (ttsSupported) speechSynthesis.cancel();
  lastBtn?.classList.remove('on');
}
