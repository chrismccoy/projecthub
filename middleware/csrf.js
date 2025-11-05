const crypto = require('crypto');
const { rotateCsrfToken, invalidCsrfError } = require('../utils/csrf');

const provideCsrfToken = (req, res, next) => {
  res.locals.csrfToken = req.session.csrfToken || rotateCsrfToken(req.session);
  next();
};

const isValidCsrfToken = (req) => {
  const expected = req.session && req.session.csrfToken;
  const actual = req.body && req.body._csrf;
  if (typeof expected !== 'string' || typeof actual !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const verifyCsrf = (req, res, next) => {
  if (isValidCsrfToken(req)) return next();
  next(invalidCsrfError());
};

module.exports = { provideCsrfToken, isValidCsrfToken, verifyCsrf };
