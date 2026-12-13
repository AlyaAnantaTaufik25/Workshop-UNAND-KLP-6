import client, { API_BASE_URL } from './client';
import { toast } from '../components/Dialog';

/**
 * Satu koneksi Server-Sent Events bersama untuk seluruh aplikasi:
 *  - event `notification` → toast + bunyi notifikasi + pelanggan notifikasi
 *  - event `change`       → data diubah seseorang; halaman memuat ulang datanya (tanpa refresh)
 * Dibuka saat ada pelanggan pertama, ditutup saat pelanggan terakhir pergi.
 * Browser otomatis menyambung ulang bila koneksi terputus.
 *
 * Cadangan polling: di hosting yang memutus koneksi panjang (mis. shared hosting dengan batas
 * waktu request) atau menjalankan beberapa proses Node, event SSE bisa terlewat. Selama ada
 * pelanggan notifikasi, daftar notifikasi juga dicek berkala (30 dtk bila SSE terputus,
 * 60 dtk bila tersambung); notifikasi baru yang belum datang lewat SSE diperlakukan sama.
 */
const notificationListeners = new Set();
const changeListeners = new Set();
let source = null;
let connected = false;

// ── Bunyi notifikasi (disintesis Web Audio, tanpa berkas suara) ──
const SOUND_KEY = 'wu_notif_sound';
let audioCtx = null;
export const isSoundEnabled = () => {
  try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch { return true; }
};
export const setSoundEnabled = on => {
  try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch { /* abaikan */ }
};
export function playNotificationSound() {
  if (!isSoundEnabled()) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    // Dua nada pendek naik (ding-dong lembut)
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
  } catch { /* perangkat tanpa audio */ }
}
// Browser hanya mengizinkan audio setelah interaksi pengguna: siapkan konteks pada klik pertama
if (typeof window !== 'undefined') {
  const unlock = () => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx && !audioCtx) audioCtx = new Ctx();
      audioCtx?.resume?.();
    } catch { /* abaikan */ }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

// ── Perubahan data: digabung agar banyak perubahan beruntun = satu muat ulang ──
let changeTimer = null;
let pendingResources = new Set();
function queueChange(payload) {
  pendingResources.add(payload?.resource || 'data');
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => {
    const resources = pendingResources;
    pendingResources = new Set();
    changeListeners.forEach(fn => { try { fn(resources); } catch { /* abaikan */ } });
  }, 350);
}

// ── Cadangan polling notifikasi ──
const POLL_PUTUS_MS = 30000;
const POLL_SAMBUNG_MS = 60000;
const sudahDiterima = new Set();
let idTerakhir = null;   // id notifikasi terbesar yang sudah diketahui (null = belum ada patokan)
let pollTimer = null;
let polling = false;

function terimaNotifikasi(payload) {
  if (payload?.id != null) {
    if (sudahDiterima.has(payload.id)) return;
    sudahDiterima.add(payload.id);
    if (idTerakhir == null || payload.id > idTerakhir) idTerakhir = payload.id;
  }
  // Satu toast & satu bunyi per notifikasi (bukan per komponen pelanggan)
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
      idTerakhir = maks; // panggilan pertama hanya menetapkan patokan
    } else {
      list
        .filter(n => Number(n.id) > idTerakhir && n.belumDibaca && !sudahDiterima.has(n.id))
        .sort((a, b) => a.id - b.id)
        .slice(-3) // jangan membanjiri layar bila tertinggal banyak
        .forEach(n => terimaNotifikasi({ id: n.id, judul: n.judul, deskripsi: n.deskripsi, link: n.link }));
      if (maks > idTerakhir) idTerakhir = maks;
    }
  } catch { /* notifikasi tidak kritis */ } finally {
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

/** Berlangganan notifikasi baru; mengembalikan fungsi berhenti berlangganan */
export function subscribeNotifications(fn) {
  notificationListeners.add(fn);
  open();
  if (!pollTimer) { cekNotifikasi(); jadwalkanPoll(); }
  return () => { notificationListeners.delete(fn); closeIfIdle(); };
}

/** Berlangganan perubahan data (fn menerima Set nama sumber data yang berubah) */
export function subscribeChanges(fn) {
  changeListeners.add(fn);
  open();
  return () => { changeListeners.delete(fn); closeIfIdle(); };
}

export const isRealtimeConnected = () => connected;
