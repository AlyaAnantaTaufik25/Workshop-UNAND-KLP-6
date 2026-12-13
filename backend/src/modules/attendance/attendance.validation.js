const { requireFields } = require('../../utils/http.util');

const attendanceValidation = {
  submit(req) {
    const errors = requireFields(req.body, ['workshopId']);
    return errors.length ? { error: { details: errors } } : {};
  },
};

module.exports = attendanceValidation;
