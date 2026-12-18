const settingsService = require("../../services/settingsService");
const { refreshSettings } = require("../../config/runtimeSettings");
const { adminPaths } = require("../../utils/adminPaths");
const { tryForm } = require("../../utils/httpError");

const renderSettings = (
  req,
  res,
  { status = 200, error = null, typed = null, saved = false },
) => {
  res.status(status).render("admin/settings", {
    groups: settingsService.describeSettings(
      req.app.locals.runtime.envSettings,
      settingsService.getSettings(),
      typed,
    ),
    error,
    saved,
  });
};

const showSettings = (req, res) => {
  renderSettings(req, res, { saved: req.query.saved === "1" });
};

const handleSaveSettings = (req, res) => {
  const body = req.body ?? {};
  const saved = tryForm(
    () => settingsService.saveSettings(body),
    (err) =>
      renderSettings(req, res, {
        status: err.statusCode,
        error: err.message,
        typed: body,
      }),
  );
  if (!saved) return;
  refreshSettings(req.app);
  res.redirect(`${adminPaths.settings}?saved=1`);
};

module.exports = { showSettings, handleSaveSettings };
