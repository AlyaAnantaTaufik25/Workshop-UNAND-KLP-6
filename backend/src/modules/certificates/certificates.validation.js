const { requireFields } = require('../../utils/http.util');

const wrap = (errors) => (errors.length ? { error: { details: errors } } : {});

const certificatesValidation = {
  template: (req) => wrap(requireFields(req.body, ['nama'])),
  submission: (req) => wrap(requireFields(req.body, ['workshopId'])),
  sign: (req) => wrap(requireFields(req.body, ['pin'])),
};

module.exports = certificatesValidation;
