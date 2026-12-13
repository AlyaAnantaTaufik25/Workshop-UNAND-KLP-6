import client, { API_BASE_URL, downloadFile } from './client';

/** Nama berkas aman (tanpa karakter khusus) */
const safeName = s => String(s || '').normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 80) || 'berkas';

/** Endpoint REST API SERTA UNAND (lihat docs/api-contract.md) */

export const authApi = {
  login: (email, password) => client.post('/auth/login', { email, password }),
  // Akun nonaktif meminta Humas meninjau & mengaktifkan kembali
  requestReactivation: (email, password, alasan) => client.post('/auth/reactivation-request', { email, password, alasan }),
  /** Lupa kata sandi: permintaan reset dikirim ke Humas sebagai notifikasi */
  requestPasswordReset: email => client.post('/auth/password-reset-request', { email }),
  /** Uji coba: daftar akun aktif per peran untuk dipilih di halaman login */
  me: () => client.get('/auth/me'),
  session: () => client.get('/auth/session'),
  updateMe: data => client.put('/auth/me', data),
  changePassword: data => client.put('/auth/me/password', data),
  updatePhoto: foto => client.put('/auth/me/photo', { foto }),
  removePhoto: () => client.delete('/auth/me/photo'),
  verifyPin: pin => client.post('/auth/me/pin/verify', { pin }),
  changePin: (oldPin, newPin) => client.put('/auth/me/pin', { oldPin, newPin }),
  resetPin: () => client.post('/auth/me/pin/reset'),
  logout: () => client.post('/auth/logout'),
};

export const workshopsApi = {
  list: params => client.get('/workshops', { params }),
  kategori: () => client.get('/workshops/kategori'),
  rekomendasi: params => client.get('/workshops/rekomendasi', { params }),
  get: id => client.get(`/workshops/${id}`),
  create: data => client.post('/workshops', data),
  update: (id, data) => client.put(`/workshops/${id}`, data),
  setStatus: (id, data) => client.patch(`/workshops/${id}/status`, data),
  /** Humas / Mitra penyelenggara: link pertemuan online (Zoom/Meet) */
  meetingLink: (id, meetingUrl) => client.patch(`/workshops/${id}/meeting-link`, { meetingUrl }),
  /** Kegiatan bermitra: mitra menyetujui draf; Humas menyetujui ('setujui') / menolak ('tolak' + catatan) */
  setujuiMitra: id => client.post(`/workshops/${id}/setujui-mitra`),
  keputusan: (id, keputusan, catatan) => client.post(`/workshops/${id}/keputusan`, { keputusan, catatan }),
  remove: id => client.delete(`/workshops/${id}`),
  arsipkan: id => client.post(`/workshops/${id}/arsip`),
  pulihkan: id => client.post(`/workshops/${id}/pulihkan`),
  /** Humas / Mitra penyelenggara: laporan pertanggungjawaban kegiatan (PDF) */
  /** Kalender kegiatan Humas/Mitra (offline & online, tanda bentrok ruangan) — { dari, sampai } maks 62 hari */
  kalender: params => client.get('/workshops/kalender', { params }),
  laporanPdf: (id, nama) => downloadFile(`/workshops/${id}/laporan.pdf`, `LPJ_Kegiatan_${safeName(nama || id)}.pdf`, { timeout: 120000 }),
  /** Foto dokumentasi kegiatan (lampiran LPJ) */
  dokumentasi: id => client.get(`/workshops/${id}/dokumentasi`),
  tambahDokumentasi: (id, foto, keterangan) => client.post(`/workshops/${id}/dokumentasi`, { foto, keterangan }, { timeout: 120000 }),
  hapusDokumentasi: (id, fotoId) => client.delete(`/workshops/${id}/dokumentasi/${fotoId}`),
  /** Tautan berkas kalender (.ics) kegiatan */
  calendarUrl: idOrSlug => `${API_BASE_URL}/workshops/${encodeURIComponent(idOrSlug)}/calendar.ics`,
};

export const registrationsApi = {
  /** jawaban = { [questionId]: nilai } untuk form pendaftaran kustom (berkas: { dataUrl, nama }) */
  register: (workshopId, jawaban) => client.post('/registrations', { workshopId, jawaban }, { timeout: 120000 }),
  ubahJawaban: (registrationId, jawaban) => client.put(`/registrations/${registrationId}/jawaban`, { jawaban }, { timeout: 120000 }),
  /** Berkas jawaban (KTM/CV) — privat, diunduh lewat sesi */
  berkas: (registrationId, questionId, nama) => downloadFile(`/registrations/${registrationId}/berkas/${encodeURIComponent(questionId)}`, nama || 'berkas'),
  cancel: registrationId => client.patch(`/registrations/${registrationId}/cancel`),
  my: () => client.get('/registrations/my'),
  list: params => client.get('/registrations', { params }),
  byWorkshop: workshopId => client.get(`/registrations/workshop/${workshopId}`),
};

export const attendanceApi = {
  checkIn: data => client.post('/attendance/check-in', data),
  upload: data => client.post('/attendance/upload', data),
  generateQr: (workshopId, minutes) => client.post('/attendance/generate-qr', { workshopId, minutes }),
  /** Kode QR dinamis yang sedang berlaku (berganti setiap 30 detik) */
  currentQr: workshopId => client.get(`/attendance/qr/${workshopId}`),
  verify: (id, status, reason) => client.patch(`/attendance/${id}/verify`, { status, reason }),
  manual: data => client.post('/attendance/manual', data),
  byWorkshop: workshopId => client.get(`/attendance/workshop/${workshopId}`),
};

export const partnersApi = {
  list: () => client.get('/partners'),
  /** Mitra: daftar instansi lain (nama & jenis) yang bisa diajak berkolaborasi */
  kolaborasi: () => client.get('/partners', { params: { kolaborasi: 1 } }),
  get: id => client.get(`/partners/${id}`),
  create: data => client.post('/partners', data),
  update: (id, data) => client.put(`/partners/${id}`, data),
  remove: id => client.delete(`/partners/${id}`),
};

export const locationsApi = {
  list: () => client.get('/locations'),
  create: data => client.post('/locations', data),
  update: (id, data) => client.put(`/locations/${id}`, data),
  remove: id => client.delete(`/locations/${id}`),
  jadwal: params => client.get('/locations/jadwal', { params }),
  cekBentrok: data => client.post('/locations/cek-bentrok', data),
};

export const usersApi = {
  list: params => client.get('/users', { params }),
  create: data => client.post('/users', data),
  update: (id, data) => client.put(`/users/${id}`, data),
  setStatus: (id, status) => client.patch(`/users/${id}/status`, { status }),
  /** Humas: reset kata sandi ke bawaan; pengguna wajib menggantinya saat masuk */
  resetPassword: id => client.post(`/users/${id}/reset-password`),
  /** Humas: impor akun dari Excel; dryRun = hanya memeriksa */
  importUsers: (rows, dryRun = false) => client.post('/users/import', { rows, dryRun }),
};

export const certificatesApi = {
  templates: params => client.get('/certificates/templates', { params }),
  createTemplate: data => client.post('/certificates/templates', data),
  updateTemplate: (id, data) => client.put(`/certificates/templates/${id}`, data),
  /** Atur posisi isian saja (template yang sudah dipakai pengajuan, sebelum terbit) */
  updateTemplateLayout: (id, tataLetak) => client.put(`/certificates/templates/${id}/tata-letak`, { tataLetak }),
  deleteTemplate: id => client.delete(`/certificates/templates/${id}`),
  templateFile: (id, { isi = false } = {}) => client.get(`/certificates/templates/${id}/file`, { params: isi ? { isi: 1 } : undefined }),
  /** Pratinjau PDF dari server (Blob): template tersimpan, draf form, atau pengajuan */
  /** Sertifikat terbit per kegiatan: daftar + status unduhan, unduh semua (ZIP), kirim ulang pemberitahuan */
  sertifikatKegiatan: workshopId => client.get(`/certificates/workshop/${workshopId}`),
  /** ZIP sertifikat kegiatan; dengan { bagian, per } hanya sebagian (agar tiap unduhan cepat selesai) */
  zipKegiatan: (workshopId, nama, { bagian, per, totalBagian } = {}) => downloadFile(
    `/certificates/workshop/${workshopId}/zip${per ? `?bagian=${bagian}&per=${per}` : ''}`,
    `Sertifikat_${safeName(nama || workshopId)}${totalBagian > 1 ? `_bagian-${bagian}-dari-${totalBagian}` : ''}.zip`,
    { timeout: 300000 },
  ),
  kirimUlang: (workshopId, body = {}) => client.post(`/certificates/workshop/${workshopId}/kirim-ulang`, body),
  templatePreview: id => client.get(`/certificates/templates/${id}/preview`, { responseType: 'blob' }),
  templatePreviewDraft: data => client.post('/certificates/templates/preview', data, { responseType: 'blob' }),
  submissionPreview: (id, params) => client.get(`/certificates/submissions/${id}/preview`, { params, responseType: 'blob' }),

  submissions: () => client.get('/certificates/submissions'),
  submission: id => client.get(`/certificates/submissions/${id}`),
  /** Mitra penerbit: nama yang dicetak di sertifikat per penerima ([{ userId, nama }]) */
  submit: data => client.post('/certificates/submissions', data),
  sign: (id, pin, signature, stamp, posisi, penandatangan = {}) => client.post(`/certificates/submissions/${id}/sign`, { pin, signature, stamp, posisi, ...penandatangan }),
  signBatch: (ids, pin, signature, stamp, posisi) => client.post('/certificates/submissions/sign-batch', { ids, pin, signature, stamp, posisi }),
  /** Sekretariat: teruskan ke Rektor (opsional sekaligus simpan nomor/template) & kirim ke peserta */
  // Humas mengajukan template kegiatan UNAND ke Sekretariat Rektor; Sekretariat menolak dengan catatan
  /** Kegiatan selesai yang dapat diberi template ini */
  kegiatanTemplate: id => client.get(`/certificates/templates/${id}/kegiatan`),
  /** Pakai satu template untuk banyak kegiatan (yang sudah selesai) */
  pakaiTemplate: (id, workshopIds) => client.post(`/certificates/templates/${id}/pakai`, { workshopIds }),
  rejectSubmission: (id, catatan) => client.post(`/certificates/submissions/${id}/reject`, { catatan }),
  signWakilRektor: (id, data) => client.post(`/certificates/submissions/${id}/sign-wakil`, data),
  forwardSubmission: (id, data) => client.post(`/certificates/submissions/${id}/forward`, data || {}),
  sendSubmission: id => client.post(`/certificates/submissions/${id}/send`),
  verifySubmission: (id, data) => client.patch(`/certificates/submissions/${id}/verify`, data),

  my: () => client.get('/certificates/my'),
  verify: nomor => client.get(`/certificates/verify/${encodeURIComponent(nomor)}`),


};

export const reportsApi = {
  dashboard: () => client.get('/reports/dashboard'),
  summary: () => client.get('/reports/summary'),
  workshops: () => client.get('/reports/workshops'),
  daily: () => client.get('/reports/daily'),
  evaluations: () => client.get('/reports/evaluations'),
  trend: () => client.get('/reports/trend'),
  dampak: params => client.get('/reports/dampak', { params }),
};

/** Ulasan kegiatan & pengumuman ke peserta */
export const feedbackApi = {
  myReviews: () => client.get('/feedback/reviews/my'),
  saveReview: (workshopId, data) => client.put('/feedback/reviews/' + encodeURIComponent(workshopId), data),
  workshopReviews: workshopId => client.get('/feedback/reviews/workshop/' + encodeURIComponent(workshopId)),
  announcements: workshopId => client.get('/feedback/announcements/' + encodeURIComponent(workshopId)),
  announce: (workshopId, data) => client.post('/feedback/announcements/' + encodeURIComponent(workshopId), data),
};

export const notificationsApi = {
  list: () => client.get('/notifications'),
  markRead: id => client.patch('/notifications/read', { id }),
};

/** Membaca File menjadi data URL (base64) untuk diunggah */
export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) { resolve(null); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Berkas tidak dapat dibaca.'));
    reader.readAsDataURL(file);
  });
}

/** PDF sertifikat resmi dari server (dengan QR verifikasi) */
export const certificatePdfApi = {
  /** PDF sebagai Blob — untuk pratinjau & cetak di halaman (sama persis dengan berkas unduhan) */
  blob: code => client.get(`/certificates/issued/${encodeURIComponent(code)}/pdf`, { responseType: 'blob' }),
  download: (code, nomor) => downloadFile(
    `/certificates/issued/${encodeURIComponent(code)}/pdf`,
    `Sertifikat-${String(nomor || code).replace(/[^\w.-]+/g, '-')}.pdf`,
  ),
};

/** Status server (menu "Tentang SERTA") */
export const systemApi = {
  health: () => client.get('/health'),
};

export const keluhanApi = {
  kategori: () => client.get('/keluhan/kategori'),
  saya: () => client.get('/keluhan/saya'),
  kirim: data => client.post('/keluhan', data),
  list: params => client.get('/keluhan', { params }),
  detail: id => client.get('/keluhan/' + id),
  tanggapi: (id, data) => client.patch('/keluhan/' + id, data),
};
