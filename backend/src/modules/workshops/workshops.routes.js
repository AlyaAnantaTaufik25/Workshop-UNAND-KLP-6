const express = require('express');
const router = express.Router();
const c = require('./workshops.controller');
const v = require('./workshops.validation');
const { validate } = require('../../middlewares/validation.middleware');
const { authenticate, optionalAuth } = require('../../middlewares/auth.middleware');
const { authorizeRoles } = require('../../middlewares/role.middleware');
const { asyncHandler } = require('../../utils/http.util');

// Katalog publik; bila login, data disesuaikan dengan role (mitra hanya kegiatannya, peserta + status pendaftaran)
router.get('/', optionalAuth, asyncHandler(c.list));
// Pilihan filter (kategori/tema, jenis, mode) & rekomendasi untuk peserta — sebelum '/:id'
router.get('/kategori', asyncHandler(c.kategori));
router.get('/rekomendasi', authenticate, authorizeRoles('peserta'), asyncHandler(c.rekomendasi));
// Kalender kegiatan (semua mode, maks 62 hari) untuk menjadwalkan tanpa bentrok — sebelum '/:id'
router.get('/kalender', authenticate, authorizeRoles('humas', 'mitra', 'sekretariat'), asyncHandler(c.kalender));
router.get('/:id/calendar.ics', optionalAuth, asyncHandler(c.calendar));
// Riwayat perubahan (audit log) — Humas & mitra penyelenggara
// Laporan pertanggungjawaban kegiatan (PDF) — Humas & mitra penyelenggara
router.get('/:id/laporan.pdf', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.laporanPdf));
router.get('/:id/dokumentasi', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.dokumentasi));
router.post('/:id/dokumentasi', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.tambahDokumentasi));
router.delete('/:id/dokumentasi/:fotoId', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.hapusDokumentasi));
router.get('/:id', optionalAuth, asyncHandler(c.detail));

// Humas membuat kegiatan UNAND / bermitra; Mitra membuat kegiatan bersama mitra lain atau bersama UNAND
router.post('/', authenticate, authorizeRoles('humas', 'mitra'), validate(v.create), asyncHandler(c.create));
// Mitra penyelenggara ikut mengelola kegiatannya (hak dibatasi di service: lihat guardUpdate)
router.put('/:id', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.update));
router.patch('/:id/status', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.updateStatus));
// Kegiatan bermitra: tiap mitra menyetujui draf → diajukan → Humas menyetujui / menolak
router.post('/:id/setujui-mitra', authenticate, authorizeRoles('mitra'), asyncHandler(c.setujuiMitra));
router.post('/:id/keputusan', authenticate, authorizeRoles('humas'), asyncHandler(c.keputusanHumas));
router.patch('/:id/meeting-link', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.meetingLink));
// Arsip: sembunyikan kegiatan selesai/dibatalkan tanpa menghapus data & sertifikat peserta
router.post('/:id/arsip', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.arsipkan));
router.post('/:id/pulihkan', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.pulihkan));
router.delete('/:id', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.remove));

module.exports = router;
