const { requireFields } = require('../../utils/http.util');

/**
 * Validasi skema request untuk modul users
 */
const usersValidation = {
  create(req) {
    // Email wajib untuk non-peserta; peserta wajib NIM — diperiksa di users.service (aturIdentitas)
    const errors = requireFields(req.body, ['nama']);
    if (req.body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email)) errors.push('Format email tidak valid');
    return errors.length ? { error: { details: errors } } : {};
  },
};

module.exports = usersValidation;
