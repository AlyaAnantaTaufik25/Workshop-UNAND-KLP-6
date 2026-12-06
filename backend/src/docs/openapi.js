/**
 * Spesifikasi OpenAPI 3.0 yang dibangkitkan dari router Express (src/routes/api.routes.js).
 *
 * Setiap rute yang terdaftar otomatis muncul — dokumentasi tidak tertinggal saat endpoint
 * ditambah. Informasi hak akses dibaca dari middleware: `authenticate` / `optionalAuth`
 * dan `authorizeRoles(...)` (yang menandai fungsi dengan `.roles`).
 * Ringkasan & contoh isi permintaan endpoint penting ditulis di DESKRIPSI di bawah.
 */
const pkg = require('../../package.json');

const TAG = {
  auth: 'Autentikasi', users: 'Pengguna', roles: 'Peran', workshops: 'Kegiatan', registrations: 'Pendaftaran',
  attendance: 'Presensi', partners: 'Mitra', locations: 'Gedung & Ruangan', certificates: 'Sertifikat',
  reports: 'Laporan', notifications: 'Notifikasi', feedback: 'Pengumuman & Ulasan', health: 'Sistem',
};

/** Ringkasan per "METHOD /path" (path gaya OpenAPI) — endpoint lain memakai ringkasan otomatis */
const DESKRIPSI = {
  'GET /health': { summary: 'Cek kesiapan server & database' },
  'POST /auth/login': {
    summary: 'Masuk (web: cookie sesi; mobile: token Bearer bila tanpa header Origin)',
    body: { email: 'humas@unand.ac.id', password: 'password123' },
  },
  'POST /auth/logout': { summary: 'Keluar & hapus sesi' },
  'GET /auth/me': { summary: 'Profil pengguna yang sedang masuk' },
  'GET /workshops': {
    summary: 'Katalog kegiatan (filter: search, tema/kategori, jenis, mode, dari, sampai, adaKuota)',
    query: ['search', 'tema', 'jenis', 'mode', 'dari', 'sampai', 'adaKuota', 'status'],
  },
  'GET /workshops/{id}': { summary: 'Detail kegiatan (id angka atau slug)' },
  'POST /workshops': {
    summary: 'Buat kegiatan (Humas/Mitra) — ditolak 409 bila ruangan bentrok',
    body: {
      nama: 'Workshop Data Science', jenis: 'Workshop', mode: 'offline', gedung: 'Convention Hall', ruangan: 'Ruang A',
      tanggalMulai: '2027-03-01', tanggalSelesai: '2027-03-03', waktuMulai: '09:00', waktuSelesai: '12:00',
      jadwalSesi: [{ tanggal: '2027-03-02', mulai: '13:00', selesai: '16:00', judul: 'Praktik' }],
      formPendaftaran: [{ id: 'laptop', label: 'Bawa laptop?', tipe: 'ya-tidak', wajib: true }, { id: 'cv', label: 'Unggah CV', tipe: 'berkas', terima: ['pdf'] }],
      izinkanRombongan: true,
      kuotaJenis: 'Terbatas', kuota: 100, status: 'publik',
    },
  },
  'PUT /workshops/{id}': { summary: 'Ubah kegiatan — bentrok ruangan diperiksa bila jadwal/lokasi berubah' },
  'GET /workshops/{id}/laporan.pdf': { summary: 'Unduh Laporan Pertanggungjawaban (LPJ) PDF', pdf: true },
  'GET /workshops/{id}/dokumentasi': { summary: 'Daftar foto dokumentasi kegiatan' },
  'POST /workshops/{id}/dokumentasi': { summary: 'Unggah foto dokumentasi (data URL JPG/PNG, maks 5 MB)', body: { foto: 'data:image/jpeg;base64,...', keterangan: 'Pembukaan' } },
  'GET /workshops/rekomendasi': { summary: 'Rekomendasi kegiatan untuk peserta' },
  'GET /locations/jadwal': { summary: 'Kalender pemakaian ruangan per sesi (maks 62 hari)', query: ['dari', 'sampai', 'locationId'] },
  'POST /locations/cek-bentrok': { summary: 'Cek bentrok ruangan sebelum menyimpan kegiatan', body: { gedung: 'Convention Hall', ruangan: 'Ruang A', tanggalMulai: '2027-03-01', waktuMulai: '09:00', waktuSelesai: '12:00' } },
  'POST /registrations': {
    summary: 'Daftar kegiatan (peserta) + jawaban form pendaftaran kustom',
    body: { workshopId: 'workshop-data-science', jawaban: { laptop: 'ya', level: 'Menengah', ktm: { dataUrl: 'data:image/png;base64,...', nama: 'ktm.png' } } },
  },
  'PUT /registrations/{id}/jawaban': { summary: 'Lengkapi / ubah jawaban form pendaftaran (berkas lama dipertahankan bila tidak diganti)', body: { jawaban: { laptop: 'tidak' } } },
  'GET /registrations/{id}/berkas/{questionId}': { summary: 'Unduh berkas jawaban (KTM/CV) — pemilik, Humas, atau mitra kegiatan' },
  'POST /registrations/rombongan': {
    summary: 'Daftarkan rombongan: ketua mendaftarkan anggota lewat email/NIM (maks 30)',
    body: { workshopId: 'workshop-data-science', namaRombongan: 'HIMA Sistem Informasi', anggota: ['2111522001', 'anggota@student.unand.ac.id'], ikutSertakanSaya: true },
  },
  'GET /registrations/rombongan/{workshopId}': { summary: 'Rombongan yang saya pimpin pada suatu kegiatan' },
  'GET /registrations/my': { summary: 'Pendaftaran saya + progres kehadiran (kehadiran.hadirSesi/totalSesi)' },
  'GET /workshops/kalender': { summary: 'Kalender kegiatan (offline & online) beserta gedung/ruangan & tanda bentrok — maks 62 hari', query: ['dari', 'sampai'] },
  'GET /reports/dampak': { summary: 'Dashboard dampak mitra: rating, kehadiran vs pendaftar, asal peserta', query: ['partnerId'] },
  'POST /notifications/devices': { summary: 'Daftarkan token FCM perangkat (push notification)', body: { token: 'fcm-token', platform: 'android' } },
};

const METODE_KATA = { get: 'Ambil', post: 'Buat / kirim', put: 'Ubah', patch: 'Perbarui', delete: 'Hapus' };

/** '/^\/auth\/?(?=\/|$)/i' → '/auth' */
function mountPath(layer) {
  if (layer.path) return layer.path;
  const m = /^\^\\\/(.*?)\\\/\?\(\?=\\\/\|\$\)/.exec(layer.regexp?.source || '');
  return m ? `/${m[1].replace(/\\\//g, '/').replace(/\\-/g, '-')}` : '';
}

const keOpenApi = (p) => (p.length > 1 ? p.replace(/\/$/, '') : p).replace(/:(\w+)/g, '{$1}');

/** Kumpulkan rute: { method, path, auth: 'wajib'|'opsional'|null, roles: [] } */
function kumpulkan(router, prefix = '', warisan = { auth: null, roles: null }) {
  const out = [];
  let konteks = { ...warisan };
  for (const layer of router.stack || []) {
    if (layer.route) {
      let auth = konteks.auth;
      let roles = konteks.roles;
      for (const s of layer.route.stack) {
        if (s.handle.name === 'authenticate') auth = 'wajib';
        if (s.handle.name === 'optionalAuth' && !auth) auth = 'opsional';
        if (Array.isArray(s.handle.roles)) roles = s.handle.roles;
      }
      for (const method of Object.keys(layer.route.methods).filter((m) => layer.route.methods[m] && m !== '_all')) {
        out.push({ method, path: keOpenApi(prefix + layer.route.path), auth, roles });
      }
    } else if (layer.handle?.stack) {
      out.push(...kumpulkan(layer.handle, prefix + mountPath(layer), konteks));
    } else if (layer.handle?.name === 'authenticate') {
      konteks = { ...konteks, auth: 'wajib' };
    } else if (Array.isArray(layer.handle?.roles)) {
      konteks = { ...konteks, roles: layer.handle.roles };
    }
  }
  return out;
}

const ENVELOPE = {
  type: 'object',
  properties: {
    success: { type: 'boolean' },
    message: { type: 'string' },
    data: {},
  },
};
const GALAT = {
  type: 'object',
  properties: {
    success: { type: 'boolean', example: false },
    message: { type: 'string' },
    errors: { type: 'array', items: {} },
  },
};

function buildSpec({ serverUrl = '/api/v1' } = {}) {
  const apiRoutes = require('../routes/api.routes');
  const routes = kumpulkan(apiRoutes);
  const paths = {};
  for (const r of routes) {
    const kunci = `${r.method.toUpperCase()} ${r.path}`;
    const d = DESKRIPSI[kunci] || {};
    const tag = TAG[r.path.split('/')[1]] || 'Lainnya';
    const params = [...r.path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
      name, in: 'path', required: true, schema: { type: 'string' }, description: name === 'id' ? 'id angka atau slug' : undefined,
    }));
    for (const q of d.query || []) params.push({ name: q, in: 'query', required: false, schema: { type: 'string' } });
    const akses = r.auth === 'wajib'
      ? `Perlu masuk${r.roles ? ` · peran: ${r.roles.join(', ')}` : ''}.`
      : r.auth === 'opsional' ? 'Publik; data tambahan bila masuk.' : 'Publik.';
    const op = {
      tags: [tag],
      summary: d.summary || `${METODE_KATA[r.method] || r.method.toUpperCase()} ${r.path.replace(/\{\w+\}/g, '…')}`,
      description: akses,
      operationId: `${r.method}${r.path.replace(/[{}]/g, '').replace(/[^\w]+(\w)?/g, (_, c) => (c ? c.toUpperCase() : ''))}`,
      ...(params.length ? { parameters: params } : {}),
      ...(r.auth === 'wajib' ? { security: [{ bearerAuth: [] }, { cookieAuth: [] }] } : {}),
      ...(['post', 'put', 'patch'].includes(r.method) ? {
        requestBody: {
          required: false,
          content: { 'application/json': { schema: { type: 'object' }, ...(d.body ? { example: d.body } : {}) } },
        },
      } : {}),
      responses: {
        200: d.pdf
          ? { description: 'Berkas PDF', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } }
          : { description: 'Berhasil', content: { 'application/json': { schema: { $ref: '#/components/schemas/Envelope' } } } },
        ...(r.auth === 'wajib' ? { 401: { $ref: '#/components/responses/TidakMasuk' } } : {}),
        ...(r.roles ? { 403: { $ref: '#/components/responses/Terlarang' } } : {}),
      },
    };
    paths[r.path] = { ...(paths[r.path] || {}), [r.method]: op };
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'SERTA UNAND API',
      version: pkg.version || '1.0.0',
      description: [
        'REST API Sistem Informasi Manajemen Workshop Universitas Andalas.',
        '',
        '**Autentikasi** — web memakai cookie sesi `wu_session` (dikirim otomatis setelah `POST /auth/login`).',
        'Aplikasi mobile/klien lain: kirim login **tanpa header Origin** untuk menerima `data.token`, lalu pakai `Authorization: Bearer <token>`.',
        '',
        'Semua respons JSON berbentuk `{ success, message, data }`; galat `{ success: false, message, errors }`.',
        `Spesifikasi ini dibangkitkan otomatis dari ${routes.length} rute yang terdaftar.`,
      ].join('\n'),
    },
    servers: [{ url: serverUrl }],
    tags: [...new Set(Object.values(TAG))].map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', description: 'Token dari POST /auth/login (klien tanpa header Origin)' },
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'wu_session' },
      },
      schemas: { Envelope: ENVELOPE, Galat: GALAT },
      responses: {
        TidakMasuk: { description: 'Belum masuk / sesi berakhir', content: { 'application/json': { schema: { $ref: '#/components/schemas/Galat' } } } },
        Terlarang: { description: 'Peran tidak diizinkan', content: { 'application/json': { schema: { $ref: '#/components/schemas/Galat' } } } },
      },
    },
  };
}

module.exports = { buildSpec, kumpulkan };
