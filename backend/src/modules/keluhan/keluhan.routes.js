const express = require('express');
const router = express.Router();
const service = require('./keluhan.service');
const { authenticate } = require('../../middlewares/auth.middleware');
const { authorizeRoles } = require('../../middlewares/role.middleware');
const { asyncHandler } = require('../../utils/http.util');
const { successResponse } = require('../../utils/response.util');

router.use(authenticate);

// Pengguna (semua aktor selain Humas) melapor ke Humas UNAND
router.get('/kategori', asyncHandler(async (req, res) => successResponse(res, 'Kategori keluhan', service.kategori())));
router.get('/saya', asyncHandler(async (req, res) => successResponse(res, 'Keluhan saya', await service.mine(req.user))));
router.post('/', authorizeRoles('peserta', 'mitra', 'sekretariat', 'rektor'), asyncHandler(async (req, res) =>
  successResponse(res, 'Keluhan terkirim ke Humas UNAND', await service.create(req.body, req.user), 201)));

// Humas mengelola keluhan
router.get('/', authorizeRoles('humas'), asyncHandler(async (req, res) =>
  successResponse(res, 'Daftar keluhan', await service.list(req.query))));
router.get('/:id', asyncHandler(async (req, res) => successResponse(res, 'Detail keluhan', await service.get(req.params.id, req.user))));
router.patch('/:id', authorizeRoles('humas'), asyncHandler(async (req, res) =>
  successResponse(res, 'Keluhan diperbarui', await service.respond(req.params.id, req.body, req.user))));

module.exports = router;
