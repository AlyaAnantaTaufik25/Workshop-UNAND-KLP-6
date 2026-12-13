const express = require('express');
const router = express.Router();
const c = require('./workshops.controller');
const v = require('./workshops.validation');
const { validate } = require('../../middlewares/validation.middleware');
const { authenticate, optionalAuth } = require('../../middlewares/auth.middleware');
const { authorizeRoles } = require('../../middlewares/role.middleware');
const { asyncHandler } = require('../../utils/http.util');

router.get('/', optionalAuth, asyncHandler(c.list));
router.get('/kategori', asyncHandler(c.kategori));
router.get('/rekomendasi', authenticate, authorizeRoles('peserta'), asyncHandler(c.rekomendasi));
router.get('/kalender', authenticate, authorizeRoles('humas', 'mitra', 'sekretariat'), asyncHandler(c.kalender));
router.get('/:id/calendar.ics', optionalAuth, asyncHandler(c.calendar));
router.get('/:id/laporan.pdf', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.laporanPdf));
router.get('/:id/dokumentasi', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.dokumentasi));
router.post('/:id/dokumentasi', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.tambahDokumentasi));
router.delete('/:id/dokumentasi/:fotoId', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.hapusDokumentasi));
router.get('/:id', optionalAuth, asyncHandler(c.detail));

router.post('/', authenticate, authorizeRoles('humas', 'mitra'), validate(v.create), asyncHandler(c.create));
router.put('/:id', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.update));
router.patch('/:id/status', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.updateStatus));
router.post('/:id/setujui-mitra', authenticate, authorizeRoles('mitra'), asyncHandler(c.setujuiMitra));
router.post('/:id/keputusan', authenticate, authorizeRoles('humas'), asyncHandler(c.keputusanHumas));
router.patch('/:id/meeting-link', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.meetingLink));
router.post('/:id/arsip', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.arsipkan));
router.post('/:id/pulihkan', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.pulihkan));
router.delete('/:id', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.remove));

module.exports = router;
