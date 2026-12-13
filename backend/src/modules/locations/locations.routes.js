const express = require('express');
const router = express.Router();
const c = require('./locations.controller');
const { authenticate } = require('../../middlewares/auth.middleware');
const { authorizeRoles } = require('../../middlewares/role.middleware');
const { asyncHandler } = require('../../utils/http.util');

router.get('/', asyncHandler(c.list));
// Kalender ketersediaan & cek bentrok (staf yang menjadwalkan kegiatan) — sebelum '/:id'
router.get('/jadwal', authenticate, authorizeRoles('humas', 'mitra', 'sekretariat', 'rektor'), asyncHandler(c.jadwal));
router.post('/cek-bentrok', authenticate, authorizeRoles('humas', 'mitra'), asyncHandler(c.cekBentrok));
router.get('/:id', asyncHandler(c.get));
// Validasi isian (nama gedung/ruangan wajib) di service agar pesannya jelas untuk pengguna
router.post('/', authenticate, authorizeRoles('humas'), asyncHandler(c.create));
router.put('/:id', authenticate, authorizeRoles('humas'), asyncHandler(c.update));
router.delete('/:id', authenticate, authorizeRoles('humas'), asyncHandler(c.remove));

module.exports = router;
