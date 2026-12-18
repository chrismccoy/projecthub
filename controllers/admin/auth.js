const authService = require("../../services/authService");
const { regenerateSession, destroySession } = require("../../utils/session");
const { adminPaths } = require("../../utils/adminPaths");

const showLoginPage = (req, res) => {
  res.render("admin/login", { error: null });
};

const createLoginHandler = (credentials) => async (req, res) => {
  const { username, password } = req.body ?? {};
  if (!authService.credentialsMatch(username, password, credentials)) {
    return res
      .status(401)
      .render("admin/login", { error: "Invalid credentials" });
  }
  await regenerateSession(req);
  authService.markLoggedIn(req.session);
  res.redirect(adminPaths.projects);
};

const handleLogout = async (req, res) => {
  await destroySession(req);
  res.redirect(adminPaths.login);
};

module.exports = { showLoginPage, createLoginHandler, handleLogout };
