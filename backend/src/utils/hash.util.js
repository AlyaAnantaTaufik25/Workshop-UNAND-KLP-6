/**
 * Hash kata sandi & PIN (bcrypt cost 10, pustaka bcryptjs).
 *
 * bcrypt sengaja lambat (±60 ms per hash). Bila dijalankan di thread utama, banyak login serentak
 * mengantre satu per satu (stress test: 300 login = 21 detik). Karena itu hashing dijalankan di
 * kumpulan worker thread sehingga diproses paralel di beberapa inti CPU tanpa memblokir event loop.
 *
 * - Jumlah worker: BCRYPT_WORKERS (bawaan: jumlah thread CPU − 2, min. 1, maks. 12 — sisanya untuk
 *   thread utama & MySQL; di atas 12 hampir tidak menambah kecepatan). 0 = tanpa worker (thread utama).
 * - Worker dibuat saat pertama dibutuhkan dan tidak menahan proses tetap hidup ketika menganggur.
 * - Bila worker gagal dibuat/berhenti, otomatis kembali ke bcryptjs async di thread utama.
 * Format hash tetap $2a$/$2b$ sehingga hash lama tetap berlaku.
 */
const path = require('path');
const os = require('os');
const bcrypt = require('bcryptjs');

const ROUNDS = 10;

const jumlahWorker = () => {
  const v = process.env.BCRYPT_WORKERS;
  if (v !== undefined && v !== '') return Math.max(0, Math.floor(Number(v)) || 0);
  return Math.min(12, Math.max(1, (os.availableParallelism ? os.availableParallelism() : os.cpus().length) - 2));
};

let workers = null; // [{ w, sibuk }]
let urut = 0;
const tunggu = new Map(); // id → { resolve, reject, worker }

function buatWorkers() {
  const { Worker } = require('worker_threads');
  const n = jumlahWorker();
  if (!n) return [];
  return Array.from({ length: n }, () => {
    const item = { w: new Worker(path.join(__dirname, 'hash.worker.js')), sibuk: 0 };
    item.w.on('message', ({ id, hasil, error }) => {
      const t = tunggu.get(id);
      if (!t) return;
      tunggu.delete(id);
      if (--item.sibuk === 0) item.w.unref();
      if (error) t.reject(new Error(error)); else t.resolve(hasil);
    });
    const gagal = (err) => {
      // Worker mati → tugas yang tertunda dikerjakan ulang di thread utama, worker dikeluarkan dari kumpulan
      if (Array.isArray(workers)) workers = workers.filter((x) => x !== item);
      for (const [id, t] of tunggu) {
        if (t.item !== item) continue;
        tunggu.delete(id);
        (t.op === 'hash' ? bcrypt.hash(t.a, t.b) : bcrypt.compare(t.a, t.b)).then(t.resolve, t.reject);
      }
      if (err && workers !== null) require('./logger.util').warn(`[Hash] worker berhenti: ${err.message}`);
    };
    item.w.on('error', gagal);
    item.w.on('exit', (code) => { if (code !== 0) gagal(new Error(`exit ${code}`)); else gagal(); });
    // unref SETELAH listener dipasang (memasang listener 'message' mengaktifkan ulang port worker)
    item.w.unref();
    return item;
  });
}

function jalankan(op, a, b) {
  if (workers === null) {
    try { workers = buatWorkers(); } catch { workers = []; }
  }
  if (!workers.length) return op === 'hash' ? bcrypt.hash(a, b) : bcrypt.compare(a, b);
  // Worker dengan antrean paling sedikit
  const item = workers.reduce((x, y) => (y.sibuk < x.sibuk ? y : x));
  const id = ++urut;
  return new Promise((resolve, reject) => {
    tunggu.set(id, { resolve, reject, item, op, a, b });
    if (item.sibuk++ === 0) item.w.ref(); // tahan proses selama ada tugas
    item.w.postMessage({ id, op, a, b });
  });
}

const hash = (plain, rounds = ROUNDS) => jalankan('hash', String(plain), rounds);
const compare = (plain, hashed) => (hashed ? jalankan('compare', String(plain), String(hashed)) : Promise.resolve(false));

/** Hentikan seluruh worker (mis. saat server dimatikan) */
async function tutup() {
  const daftar = workers || [];
  workers = null;
  await Promise.all(daftar.map((x) => x.w.terminate()));
}

module.exports = { hash, compare, tutup, jumlahWorker };
