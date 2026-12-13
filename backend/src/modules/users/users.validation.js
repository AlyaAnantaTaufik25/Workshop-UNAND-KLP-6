const { requireFields } = require('../../utils/http.util');

const usersValidation = {
  create(req) {
    const errors = requireFields(req.body, ['nama']);
    if (req.body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email)) errors.push('Format email tidak valid');
    return errors.length ? { error: { details: errors } } : {};
  },
};

module.exports = usersValidation;
