const authService = require("../services/authService");
const { adminPaths } = require("../utils/adminPaths");
const { wantsJson } = require("../utils/wantsJson");

const requireAuth = (req, res, next) => {
  if (authService.isAuthenticated(req.session)) return next();
  if (wantsJson(req)) return res.status(401).json({ error: "Sign in again." });
  res.redirect(adminPaths.login);
};

module.exports = { requireAuth };
