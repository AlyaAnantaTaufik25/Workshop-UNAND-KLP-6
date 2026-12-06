const express = require('express');
const router = express.Router();
const c = require('./certificates.controller');
const v = require('./certificates.validation');
const { validate } = require('../../middlewares/validation.middleware');
const { authenticate } = require('../../middlewares/auth.middleware');
const { authorizeRoles } = require('../../middlewares/role.middleware');
const { asyncHandler } = require('../../utils/http.util');

const auth = (...roles) => [authenticate, authorizeRoles(...roles)];

// Verifikasi publik keabsahan nomor sertifikat
router.get('/verify/:serialNumber', asyncHandler(c.verify));

// Template desain sertifikat
router.get('/templates', auth('humas', 'mitra', 'sekretariat', 'rektor'), asyncHandler(c.listTemplates));
router.post('/templates', auth('humas', 'mitra'), validate(v.template), asyncHandler(c.createTemplate));
router.put('/templates/:id/tata-letak', auth('humas', 'mitra'), asyncHandler(c.updateTemplateLayout));
router.put('/templates/:id', auth('humas', 'mitra'), asyncHandler(c.updateTemplate));
router.delete('/templates/:id', auth('humas', 'mitra'), asyncHandler(c.deleteTemplate));
router.post('/templates/preview', auth('humas', 'mitra'), asyncHandler(c.templateDraftPreview));
// Pakai template untuk kegiatan yang sudah selesai (satu template bisa untuk banyak kegiatan)
router.get('/templates/:id/kegiatan', auth('humas', 'mitra'), asyncHandler(c.kegiatanUntukTemplate));
router.post('/templates/:id/pakai', auth('humas', 'mitra'), asyncHandler(c.pakaiTemplate));
router.get('/templates/:id/preview', auth('humas', 'mitra', 'sekretariat', 'rektor'), asyncHandler(c.templatePreview));
router.get('/templates/:id/file', auth('humas', 'mitra', 'sekretariat', 'rektor'), asyncHandler(c.templateFile));

// Pengajuan sertifikat & tanda tangan elektronik
router.get('/submissions', auth('humas', 'mitra', 'sekretariat', 'rektor'), asyncHandler(c.listSubmissions));
router.get('/submissions/:id/preview', auth('humas', 'mitra', 'sekretariat', 'rektor'), asyncHandler(c.submissionPreview));
router.put('/submissions/:id/nama-penerima', auth('mitra'), asyncHandler(c.ubahNamaPenerima));
router.get('/submissions/:id', auth('humas', 'mitra', 'sekretariat', 'rektor'), asyncHandler(c.getSubmission));
router.post('/submissions', auth('humas'), validate(v.submission), asyncHandler(c.createSubmission));
router.post('/submissions/sign-batch', auth('mitra', 'rektor'), asyncHandler(c.signBatch));
router.post('/submissions/:id/sign', auth('mitra', 'rektor'), validate(v.sign), asyncHandler(c.signSubmission));
router.patch('/submissions/:id/verify', auth('sekretariat'), asyncHandler(c.verifySubmission));
router.post('/submissions/:id/reject', auth('sekretariat'), asyncHandler(c.tolakSubmission));
router.post('/submissions/:id/sign-wakil', auth('sekretariat'), asyncHandler(c.signWakilRektor));
router.post('/submissions/:id/forward', auth('sekretariat'), asyncHandler(c.forwardSubmission));
// Sekretariat (alur dengan Rektor) atau mitra penyelenggara (sertifikat terbit oleh mitra)
router.post('/submissions/:id/send', auth('sekretariat', 'mitra'), asyncHandler(c.sendSubmission));

// Sertifikat peserta
// Sertifikat terbit per kegiatan: daftar + status unduhan, unduh semua (ZIP), kirim ulang ke peserta
router.get('/workshop/:workshopId', auth('humas', 'mitra', 'sekretariat', 'rektor'), asyncHandler(c.sertifikatKegiatan));
router.get('/workshop/:workshopId/zip', auth('humas', 'mitra', 'sekretariat', 'rektor'), asyncHandler(c.zipKegiatan));
router.post('/workshop/:workshopId/kirim-ulang', auth('humas', 'mitra', 'sekretariat'), asyncHandler(c.kirimUlang));
router.get('/my', auth('peserta'), asyncHandler(c.my));
// PDF sertifikat resmi (server) — peserta pemilik, staf UNAND, atau mitra penyelenggara
router.get('/issued/:code/pdf', auth('peserta', 'humas', 'sekretariat', 'rektor', 'mitra'), asyncHandler(c.certificatePdf));

module.exports = router;
