// Record yourself saying a word, and play it back next to the voice.
// Recordings stay in this browser (IndexedDB); they are never uploaded.

export const recSupported = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.indexedDB);

const STORE = 'recordings';
let dbp;
const db = () => (dbp ??= new Promise((resolve, reject) => {
  const r = indexedDB.open('wengu', 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
}));

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Keys of every saved recording, so the page knows which words have one. */
export const saved = new Set();
export async function loadSaved() {
  if (!recSupported) return;
  try { (await tx('readonly', (s) => s.getAllKeys())).forEach((k) => saved.add(k)); } catch { /* no storage */ }
}

let active = null;
export const recordingKey = () => active?.key ?? null;

export async function startRecording(key, onChange) {
  if (active) stopRecording();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream);
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    clearTimeout(active?.timer);
    active = null;
    if (chunks.length) {
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      try { await tx('readwrite', (s) => s.put(blob, key)); saved.add(key); } catch { /* storage full */ }
    }
    onChange?.();
  };
  active = { key, rec, timer: setTimeout(stopRecording, 10000) };
  rec.start();
  onChange?.();
}

export function stopRecording() {
  if (active?.rec.state === 'recording') active.rec.stop();
}

let player;
export async function playRecording(key, btn) {
  const blob = await tx('readonly', (s) => s.get(key)).catch(() => null);
  if (!blob) return;
  player?.pause();
  const url = URL.createObjectURL(blob);
  player = new Audio(url);
  btn?.classList.add('on');
  const end = () => { btn?.classList.remove('on'); URL.revokeObjectURL(url); };
  player.onended = end;
  player.onerror = end;
  player.play().catch(end);
}
