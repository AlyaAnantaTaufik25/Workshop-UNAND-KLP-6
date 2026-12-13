import client, { API_BASE_URL } from './client';
import { toast } from '../components/Dialog';

const notificationListeners = new Set();
const changeListeners = new Set();
let source = null;
let connected = false;

const SOUND_KEY = 'wu_notif_sound';
let audioCtx = null;
export const isSoundEnabled = () => {
  try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch { return true; }
};
export const setSoundEnabled = on => {
  try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch { }
};
export function playNotificationSound() {
  if (!isSoundEnabled()) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    [[880, 0], [1318.5, 0.13]].forEach(([freq, delay]) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.18, now + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.45);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + 0.5);
    });
  } catch { }
}
if (typeof window !== 'undefined') {
  const unlock = () => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx && !audioCtx) audioCtx = new Ctx();
      audioCtx?.resume?.();
    } catch { }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

let changeTimer = null;
let pendingResources = new Set();
function queueChange(payload) {
  pendingResources.add(payload?.resource || 'data');
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => {
    const resources = pendingResources;
    pendingResources = new Set();
    changeListeners.forEach(fn => { try { fn(resources); } catch { } });
  }, 350);
}

const POLL_PUTUS_MS = 30000;
const POLL_SAMBUNG_MS = 60000;
const sudahDiterima = new Set();
let idTerakhir = null;
let pollTimer = null;
let polling = false;

function terimaNotifikasi(payload) {
  if (payload?.id != null) {
    if (sudahDiterima.has(payload.id)) return;
    sudahDiterima.add(payload.id);
    if (idTerakhir == null || payload.id > idTerakhir) idTerakhir = payload.id;
  }
  toast(payload.judul, { tone: 'info' });
  playNotificationSound();
  notificationListeners.forEach(fn => fn(payload));
  queueChange({ resource: 'notifications' });
}

async function cekNotifikasi() {
  if (polling || !notificationListeners.size) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  polling = true;
  try {
    const items = await client.get('/notifications');
    const list = Array.isArray(items) ? items : [];
    const maks = list.reduce((m, n) => Math.max(m, Number(n.id) || 0), 0);
    if (idTerakhir == null) {
      idTerakhir = maks;
    } else {
      list
        .filter(n => Number(n.id) > idTerakhir && n.belumDibaca && !sudahDiterima.has(n.id))
        .sort((a, b) => a.id - b.id)
        .slice(-3)
        .forEach(n => terimaNotifikasi({ id: n.id, judul: n.judul, deskripsi: n.deskripsi, link: n.link }));
      if (maks > idTerakhir) idTerakhir = maks;
    }
  } catch { } finally {
    polling = false;
  }
}

function jadwalkanPoll() {
  clearTimeout(pollTimer);
  if (!notificationListeners.size) { pollTimer = null; return; }
  pollTimer = setTimeout(async () => {
    await cekNotifikasi();
    jadwalkanPoll();
  }, connected ? POLL_SAMBUNG_MS : POLL_PUTUS_MS);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && notificationListeners.size) cekNotifikasi();
  });
}

function open() {
  if (source || typeof EventSource === 'undefined') return;
  source = new EventSource(`${API_BASE_URL}/notifications/stream`, { withCredentials: true });
  source.addEventListener('ready', () => { connected = true; });
  source.addEventListener('notification', event => {
    let payload = null;
    try { payload = JSON.parse(event.data); } catch { return; }
    terimaNotifikasi(payload);
  });
  source.addEventListener('change', event => {
    let payload = null;
    try { payload = JSON.parse(event.data); } catch { return; }
    queueChange(payload);
  });
  source.onerror = () => { connected = false; };
}

function closeIfIdle() {
  if (notificationListeners.size || changeListeners.size) return;
  if (source) source.close();
  source = null;
  connected = false;
  clearTimeout(pollTimer);
  pollTimer = null;
}

export function subscribeNotifications(fn) {
  notificationListeners.add(fn);
  open();
  if (!pollTimer) { cekNotifikasi(); jadwalkanPoll(); }
  return () => { notificationListeners.delete(fn); closeIfIdle(); };
}

export function subscribeChanges(fn) {
  changeListeners.add(fn);
  open();
  return () => { changeListeners.delete(fn); closeIfIdle(); };
}

export const isRealtimeConnected = () => connected;
