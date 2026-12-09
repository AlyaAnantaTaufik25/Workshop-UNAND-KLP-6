import axios from 'axios';

// Default relatif: di dev diteruskan proxy Vite, di produksi oleh nginx ke backend.
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

// Backend menulis URL berkas unggahan sebagai alamat absolut localhost (PUBLIC_URL).
// Saat API diakses relatif (lewat proxy), ubah menjadi '/uploads/...' agar gambar,
// tanda tangan, dan bukti tetap termuat walau aplikasi dibuka lewat port forwarding.
const LOCAL_UPLOAD = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?=\/uploads\/)/;
function relatifkanUnggahan(value) {
  if (typeof value === 'string') return LOCAL_UPLOAD.test(value) ? value.replace(LOCAL_UPLOAD, '') : value;
  if (Array.isArray(value)) return value.map(relatifkanUnggahan);
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) value[key] = relatifkanUnggahan(value[key]);
  }
  return value;
}
const API_RELATIF = API_BASE_URL.startsWith('/');

/**
 * Sesi login memakai cookie httpOnly dari server (tidak bisa dibaca JavaScript,
 * sehingga tidak bisa dicuri lewat XSS). Browser hanya menyimpan CACHE profil
 * (bukan token) agar antarmuka langsung tampil saat dibuka ulang.
 */
export const USER_KEY = 'workshop-unand:user';
const LEGACY_TOKEN_KEY = 'workshop-unand:token';

// Bersihkan token lama dari versi sebelum cookie httpOnly
try { localStorage.removeItem(LEGACY_TOKEN_KEY); } catch { /* abaikan */ }

export function storeUser(user) {
  try { if (user) localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch { /* penyimpanan tidak tersedia */ }
}

export function clearSession() {
  try { localStorage.removeItem(USER_KEY); } catch { /* abaikan */ }
}

export function readStoredUser() {
  try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; }
}

const client = axios.create({ baseURL: API_BASE_URL, timeout: 30000, withCredentials: true });

/**
 * Error API yang dinormalisasi: message berbahasa Indonesia dari backend,
 * status HTTP, dan `state` (kode status presensi peserta bila ada).
 */
export class ApiError extends Error {
  constructor(message, status, errors = []) {
    super(message);
    this.status = status;
    this.errors = errors;
    this.state = errors.find(e => e && typeof e === 'object' && e.state)?.state;
  }
}

/**
 * Popup kanan bawah untuk SETIAP tindakan yang mengubah data (POST/PUT/PATCH/DELETE):
 * berhasil → pesan dari server (mis. "Template berhasil diperbarui"), gagal → pesan galatnya.
 * Permintaan latar belakang (tandai notifikasi dibaca, push, pratinjau, login/logout) dilewati;
 * permintaan lain bisa dibisukan dengan config { silent: true }.
 */
const UBAH = ['post', 'put', 'patch', 'delete'];
const LATAR = [/\/notifications\/read/, /\/push\//, /preview/, /\/auth\/(login|logout|reactivation-request|password-reset-request)/, /\/realtime/];
const GENERIK = new Set(['Berhasil', 'OK', 'Success']);
const perluPopup = config => config && !config.silent && UBAH.includes(String(config.method).toLowerCase())
  && !LATAR.some(r => r.test(config.url || ''));
const pesanBawaan = config => (String(config.method).toLowerCase() === 'delete' ? 'Data berhasil dihapus.' : 'Perubahan berhasil disimpan.');
let popup = null;
const tampilkan = async (message, tone) => {
  popup ||= import('../components/Dialog').then(m => m.autoToast);
  (await popup)(message, { tone });
};

client.interceptors.response.use(
  // Unduhan berkas (blob) dikembalikan utuh; JSON dikembalikan bagian `data`-nya
  response => {
    if (perluPopup(response.config) && response.config.responseType !== 'blob') {
      const msg = response.data?.message;
      tampilkan(msg && !GENERIK.has(msg) ? msg : pesanBawaan(response.config), 'success');
    }
    if (response.config.responseType === 'blob') return response.data;
    const data = response.data?.data;
    return API_RELATIF ? relatifkanUnggahan(data) : data;
  },
  async error => {
    const status = error.response?.status || 0;
    let body = error.response?.data;
    if (body instanceof Blob) { try { body = JSON.parse(await body.text()); } catch { body = null; } }
    const url = error.config?.url || '';
    // Sesi kedaluwarsa saat memakai aplikasi → kembali ke halaman masuk
    if (status === 401 && readStoredUser() && !url.includes('/auth/')) {
      clearSession();
      if (window.location.pathname !== '/') window.location.assign('/');
    }
    const message = body?.message
      || (status === 0 ? 'Tidak dapat terhubung ke server. Pastikan backend berjalan.' : 'Terjadi kesalahan pada server.');
    const details = Array.isArray(body?.errors) ? body.errors : [];
    const readable = details.filter(e => typeof e === 'string' && !e.includes('\n    at '));
    const apiError = new ApiError(status === 422 && readable.length && message === 'Validasi gagal' ? readable.join(', ') : message, status, details);
    if (perluPopup(error.config) && status !== 401) tampilkan(apiError.message, 'error');
    return Promise.reject(apiError);
  },
);

/** Unduh berkas dari API (mis. PDF) lalu simpan dengan nama tertentu */
export async function downloadFile(path, filename, config = {}) {
  const blob = await client.get(path, { responseType: 'blob', ...config });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default client;
