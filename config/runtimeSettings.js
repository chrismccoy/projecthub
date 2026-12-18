const { resolveSettings, getSettings } = require("../services/settingsService");

const applySettings = (app, saved) => {
  const { site, perPage, adminPerPage, moreProjects } = resolveSettings(
    app.locals.runtime.envSettings,
    saved,
  );
  app.locals.site = site;
  Object.assign(app.locals.runtime, { perPage, adminPerPage, moreProjects });
};

const refreshSettings = (app) => applySettings(app, getSettings());

const initSettings = (app, envSettings) => {
  app.locals.runtime = { envSettings };
  applySettings(app, {});
  try {
    refreshSettings(app);
  } catch (error) {
    console.error(
      "Could not read the saved settings, using the .env values:",
      error,
    );
  }
};

module.exports = { applySettings, refreshSettings, initSettings };
