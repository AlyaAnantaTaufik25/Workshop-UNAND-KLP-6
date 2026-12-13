const express = require('express');
const router = express.Router();
const c = require('./auth.controller');
const v = require('./auth.validation');
const { validate } = require('../../middlewares/validation.middleware');
const { authenticate, optionalAuth } = require('../../middlewares/auth.middleware');
const { authorizeRoles } = require('../../middlewares/role.middleware');
const { asyncHandler } = require('../../utils/http.util');

router.post('/login', validate(v.login), asyncHandler(c.login));
router.post('/reactivation-request', validate(v.login), asyncHandler(c.requestReactivation));
router.post('/password-reset-request', asyncHandler(c.requestPasswordReset));
router.get('/akun-demo', asyncHandler(c.akunDemo));
router.post('/logout', optionalAuth, asyncHandler(c.logout));
router.get('/me', authenticate, asyncHandler(c.me));
router.get('/session', optionalAuth, asyncHandler(c.session));
router.put('/me', authenticate, asyncHandler(c.updateMe));
router.put('/me/password', authenticate, asyncHandler(c.changePassword));
router.put('/me/photo', authenticate, asyncHandler(c.updatePhoto));
router.delete('/me/photo', authenticate, asyncHandler(c.removePhoto));

router.post('/me/pin/verify', authenticate, authorizeRoles('rektor', 'mitra'), asyncHandler(c.verifyPin));
router.put('/me/pin', authenticate, authorizeRoles('rektor', 'mitra'), asyncHandler(c.changePin));
router.post('/me/pin/reset', authenticate, authorizeRoles('rektor', 'mitra'), asyncHandler(c.resetPin));

module.exports = router;
