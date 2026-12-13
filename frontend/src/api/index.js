import client, { API_BASE_URL, downloadFile } from './client';

const safeName = s => String(s || '').normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 80) || 'berkas';

export const authApi = {
  login: (email, password) => client.post('/auth/login', { email, password }),
  requestReactivation: (email, password, alasan) => client.post('/auth/reactivation-request', { email, password, alasan }),
  requestPasswordReset: email => client.post('/auth/password-reset-request', { email }),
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
  meetingLink: (id, meetingUrl) => client.patch(`/workshops/${id}/meeting-link`, { meetingUrl }),
  setujuiMitra: id => client.post(`/workshops/${id}/setujui-mitra`),
  keputusan: (id, keputusan, catatan) => client.post(`/workshops/${id}/keputusan`, { keputusan, catatan }),
  remove: id => client.delete(`/workshops/${id}`),
  arsipkan: id => client.post(`/workshops/${id}/arsip`),
  pulihkan: id => client.post(`/workshops/${id}/pulihkan`),
  kalender: params => client.get('/workshops/kalender', { params }),
  laporanPdf: (id, nama) => downloadFile(`/workshops/${id}/laporan.pdf`, `LPJ_Kegiatan_${safeName(nama || id)}.pdf`, { timeout: 120000 }),
  dokumentasi: id => client.get(`/workshops/${id}/dokumentasi`),
  tambahDokumentasi: (id, foto, keterangan) => client.post(`/workshops/${id}/dokumentasi`, { foto, keterangan }, { timeout: 120000 }),
  hapusDokumentasi: (id, fotoId) => client.delete(`/workshops/${id}/dokumentasi/${fotoId}`),
  calendarUrl: idOrSlug => `${API_BASE_URL}/workshops/${encodeURIComponent(idOrSlug)}/calendar.ics`,
};

export const registrationsApi = {
  register: (workshopId, jawaban) => client.post('/registrations', { workshopId, jawaban }, { timeout: 120000 }),
  ubahJawaban: (registrationId, jawaban) => client.put(`/registrations/${registrationId}/jawaban`, { jawaban }, { timeout: 120000 }),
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
  currentQr: workshopId => client.get(`/attendance/qr/${workshopId}`),
  verify: (id, status, reason) => client.patch(`/attendance/${id}/verify`, { status, reason }),
  manual: data => client.post('/attendance/manual', data),
  byWorkshop: workshopId => client.get(`/attendance/workshop/${workshopId}`),
};

export const partnersApi = {
  list: () => client.get('/partners'),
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
  resetPassword: id => client.post(`/users/${id}/reset-password`),
  importUsers: (rows, dryRun = false) => client.post('/users/import', { rows, dryRun }),
};

export const certificatesApi = {
  templates: params => client.get('/certificates/templates', { params }),
  createTemplate: data => client.post('/certificates/templates', data),
  updateTemplate: (id, data) => client.put(`/certificates/templates/${id}`, data),
  updateTemplateLayout: (id, tataLetak) => client.put(`/certificates/templates/${id}/tata-letak`, { tataLetak }),
  deleteTemplate: id => client.delete(`/certificates/templates/${id}`),
  templateFile: (id, { isi = false } = {}) => client.get(`/certificates/templates/${id}/file`, { params: isi ? { isi: 1 } : undefined }),
  sertifikatKegiatan: workshopId => client.get(`/certificates/workshop/${workshopId}`),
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
  submit: data => client.post('/certificates/submissions', data),
  sign: (id, pin, signature, stamp, posisi, penandatangan = {}) => client.post(`/certificates/submissions/${id}/sign`, { pin, signature, stamp, posisi, ...penandatangan }),
  signBatch: (ids, pin, signature, stamp, posisi) => client.post('/certificates/submissions/sign-batch', { ids, pin, signature, stamp, posisi }),
  kegiatanTemplate: id => client.get(`/certificates/templates/${id}/kegiatan`),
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

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) { resolve(null); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Berkas tidak dapat dibaca.'));
    reader.readAsDataURL(file);
  });
}

export const certificatePdfApi = {
  blob: code => client.get(`/certificates/issued/${encodeURIComponent(code)}/pdf`, { responseType: 'blob' }),
  download: (code, nomor) => downloadFile(
    `/certificates/issued/${encodeURIComponent(code)}/pdf`,
    `Sertifikat-${String(nomor || code).replace(/[^\w.-]+/g, '-')}.pdf`,
  ),
};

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
