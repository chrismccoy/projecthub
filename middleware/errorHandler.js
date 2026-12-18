const { wantsJson } = require("../utils/wantsJson");
const { renderNotFound } = require("../utils/responses");

const createErrorHandler =
  ({ showErrorDetails = false } = {}) =>
  (err, req, res, next) => {
    const statusCode = err.statusCode || err.status || 500;
    if (statusCode >= 500) console.error("Unhandled Server Error:", err);
    if (res.headersSent) return next(err);

    const showMessage = (err.expose || showErrorDetails) && err.message;
    const message = showMessage
      ? err.message
      : "Something went wrong on the server.";
    if (wantsJson(req)) return res.status(statusCode).json({ error: message });
    if (statusCode === 404)
      return renderNotFound(res, showMessage ? { message } : {});
    res.status(statusCode).render("public/error", {
      noindex: true,
      title: statusCode >= 500 ? "Server Error" : "Request Error",
      message,
      stack: showErrorDetails ? err.stack : undefined,
    });
  };

module.exports = { createErrorHandler };
