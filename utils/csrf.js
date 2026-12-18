const crypto = require("crypto");
const { createHttpError } = require("./httpError");

const invalidCsrfError = () =>
  createHttpError(
    403,
    "Invalid or missing form token. Reload the page and try again.",
  );

const rotateCsrfToken = (session) => {
  session.csrfToken = crypto.randomBytes(32).toString("hex");
  return session.csrfToken;
};

module.exports = {
  rotateCsrfToken,
  invalidCsrfError,
};
