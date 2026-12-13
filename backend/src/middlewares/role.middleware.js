const { errorResponse } = require('../utils/response.util');

function authorizeRoles(...allowedRoles) {
  const middleware = (req, res, next) => {
    const userRole = req.user ? req.user.role : null;

    if (!userRole || !allowedRoles.includes(userRole)) {
      return errorResponse(
        res,
        'Akses terlarang: Anda tidak memiliki izin untuk mengakses resource ini',
        [`Role '${userRole}' tidak diizinkan. Dibutuhkan: ${allowedRoles.join(', ')}`],
        403
      );
    }

    return next();
  };
  middleware.roles = allowedRoles;
  return middleware;
}

module.exports = {
  authorizeRoles,
};
