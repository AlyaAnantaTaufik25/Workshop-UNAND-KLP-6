const { requireFields } = require('../../utils/http.util');
const { cekNim } = require('../../utils/nim.util');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validasi skema request untuk modul auth.
 * Setiap validator menerima req dan mengembalikan { error } bila gagal.
 */
const authValidation = {
  login(req) {
    // Isian "Email / NIM": klien lama mengirim `email`, klien baru boleh `identitas` atau `nim`
    const b = req.body || {};
    if (!b.email && (b.identitas || b.nim)) b.email = b.identitas || b.nim;
    const errors = requireFields(b, ['email', 'password']).map((e) => e.replace("'email'", "'email/NIM'"));
    return errors.length ? { error: { details: errors } } : {};
  },
  register(req) {
    const errors = requireFields(req.body, ['nama', 'nim', 'password']);
    const salahNim = req.body.nim ? cekNim(req.body.nim) : null;
    if (salahNim) errors.push(salahNim);
    if (req.body.email && !EMAIL_RE.test(req.body.email)) errors.push('Format email tidak valid');
    if (req.body.password && String(req.body.password).length < 8) errors.push('Kata sandi minimal 8 karakter');
    return errors.length ? { error: { details: errors } } : {};
  },
};

module.exports = authValidation;
