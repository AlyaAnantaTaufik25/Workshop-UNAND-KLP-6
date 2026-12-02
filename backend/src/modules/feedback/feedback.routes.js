const express = require('express');
const router = express.Router();
const service = require('./feedback.service');
const { authenticate } = require('../../middlewares/auth.middleware');
const { authorizeRoles } = require('../../middlewares/role.middleware');
const { asyncHandler } = require('../../utils/http.util');
const { successResponse } = require('../../utils/response.util');

router.use(authenticate);

// Ulasan kegiatan
router.get('/reviews/my', authorizeRoles('peserta'), asyncHandler(async (req, res) =>
  successResponse(res, 'Ulasan saya', await service.my(req.user))));
router.put('/reviews/:workshop', authorizeRoles('peserta'), asyncHandler(async (req, res) =>
  successResponse(res, 'Terima kasih, ulasan Anda tersimpan', await service.upsert(req.params.workshop, req.body, req.user))));
router.get('/reviews/workshop/:workshop', authorizeRoles('humas', 'mitra', 'sekretariat', 'rektor'), asyncHandler(async (req, res) =>
  successResponse(res, 'Ulasan kegiatan', await service.forWorkshop(req.params.workshop, req.user))));

// Pengumuman ke peserta (notifikasi)
router.get('/announcements/:workshop', authorizeRoles('humas', 'mitra'), asyncHandler(async (req, res) =>
  successResponse(res, 'Riwayat pengumuman', await service.announcements(req.params.workshop, req.user))));
router.post('/announcements/:workshop', authorizeRoles('humas', 'mitra'), asyncHandler(async (req, res) => {
  const data = await service.announce(req.params.workshop, req.body, req.user);
  return successResponse(res, `Pengumuman terkirim ke ${data.jumlahPenerima} peserta`, data, 201);
}));

module.exports = router;
