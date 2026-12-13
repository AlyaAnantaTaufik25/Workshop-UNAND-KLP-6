const { errorResponse } = require('../utils/response.util');

function notFoundHandler(req, res, next) { // eslint-disable-line no-unused-vars
  return errorResponse(
    res,
    `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan`,
    [{ path: req.originalUrl, method: req.method }],
    404
  );
}

module.exports = notFoundHandler;

