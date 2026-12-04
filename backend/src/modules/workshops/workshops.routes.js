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
router.get('/:id/calendar.ics', optionalAuth, asyncHandler(c.calendar));
// Riwayat perubahan (audit log) — Humas & mitra penyelenggara
router.get('/:id/riwayat', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.riwayat));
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
router.delete('/:id', authenticate, authorizeRoles('humas'), asyncHandler(c.remove));

module.exports = router;
