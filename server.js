/*
 * Project Hub
 *
 * A web app for publishing projects, each with a feature list, screenshots
 * a video, and project and purchase links and a changelog
 */
const path = require("path");
const express = require("express");
const session = require("express-session");
const MemoryStore = require("memorystore")(session);

const { configureUploads, uploadsUrl } = require("./utils/paths");
const { guardPaths } = require("./middleware/adminAllowList");
const { createAdminGuard } = require("./middleware/adminAccess");
const { createErrorHandler } = require("./middleware/errorHandler");
const noStore = require("./middleware/noStore");
const { notFoundHandler } = require("./middleware/notFound");
const { adminPaths } = require("./utils/adminPaths");
const viewHelpers = require("./utils/viewHelpers");
const { initSettings } = require("./config/runtimeSettings");
const { readConfig } = require("./config");
const { initializeDatabase } = require("./database/initialize");

const publicRoutes = require("./routes/public");
const { createAdminRouter } = require("./routes/admin");

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const SESSION_LIFETIME_MS = 8 * HOUR_MS;
const SESSION_PRUNE_INTERVAL_MS = HOUR_MS;
const FORM_BODY_LIMIT = "1mb";
const ADMIN_SCRIPTS = "/js/admin/";

const isUploadPath = (urlPath) =>
  urlPath === uploadsUrl || urlPath.startsWith(`${uploadsUrl}/`);

const createApp = (config) => {
  configureUploads(config);

  const app = express();
  const adminGuard = createAdminGuard(config.adminAccess);
  const serveAssets = express.static(path.join(__dirname, "public"));

  if (config.trustProxy !== null) app.set("trust proxy", config.trustProxy);
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));

  initSettings(app, config.envSettings);
  app.locals.runtime.publicOrigin = config.publicOrigin ?? null;
  Object.assign(app.locals, viewHelpers);

  app.use("/admin", noStore, adminGuard);
  app.use(guardPaths([ADMIN_SCRIPTS], adminGuard));

  app.use(
    uploadsUrl,
    express.static(config.uploadsDir, {
      setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
    }),
  );
  app.use((req, res, next) =>
    isUploadPath(req.path) ? next() : serveAssets(req, res, next),
  );
  app.use(express.urlencoded({ extended: true, limit: FORM_BODY_LIMIT }));

  app.use(
    session({
      secret: config.sessionSecret,
      store: new MemoryStore({ checkPeriod: SESSION_PRUNE_INTERVAL_MS }),
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: "auto",
        maxAge: SESSION_LIFETIME_MS,
      },
    }),
  );

  app.use("/", publicRoutes);
  app.use(
    "/admin",
    createAdminRouter({ adminCredentials: config.adminCredentials }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler({ showErrorDetails: config.showErrorDetails }));

  return app;
};

const start = async () => {
  require("dotenv").config();
  const config = readConfig(process.env);
  if (config.problems.length > 0) {
    config.problems.forEach((problem) => console.error(problem));
    process.exit(1);
  }

  try {
    await initializeDatabase(config);
    const app = createApp(config);
    app.listen(config.port, () => {
      console.log("-----------------------------------------");
      console.log(`Public site running on http://localhost:${config.port}`);
      console.log(
        `Admin panel login: http://localhost:${config.port}${adminPaths.login}`,
      );
      console.log("-----------------------------------------");
    });
  } catch (error) {
    console.error("Failed to initialize application:", error);
    process.exit(1);
  }
};

module.exports = { createApp };

if (require.main === module) {
  start();
}
