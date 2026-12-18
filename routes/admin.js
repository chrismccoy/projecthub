const express = require("express");
const { rateLimit } = require("express-rate-limit");
const auth = require("../controllers/admin/auth");
const projects = require("../controllers/admin/projects");
const categories = require("../controllers/admin/categories");
const features = require("../controllers/admin/features");
const changelogs = require("../controllers/admin/changelogs");
const settings = require("../controllers/admin/settings");
const preview = require("../controllers/admin/preview");
const { withFeatureUpload } = require("../middleware/upload");
const { provideCsrfToken, verifyCsrf } = require("../middleware/csrf");
const { requireAuth } = require("../middleware/requireAuth");

const LOGIN_WINDOW_MINUTES = 15;
const MAX_FAILED_LOGINS = 10;

const createAdminRouter = ({ adminCredentials }) => {
  const router = express.Router();

  const loginLimiter = rateLimit({
    windowMs: LOGIN_WINDOW_MINUTES * 60 * 1000,
    limit: MAX_FAILED_LOGINS,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).render("admin/login", {
        error: `Too many failed login attempts. Try again in ${LOGIN_WINDOW_MINUTES} minutes.`,
      });
    },
  });

  router.use(provideCsrfToken);

  router.get("/login", auth.showLoginPage);
  router.post(
    "/login",
    loginLimiter,
    verifyCsrf,
    auth.createLoginHandler(adminCredentials),
  );
  router.post("/logout", verifyCsrf, auth.handleLogout);

  router.get("/projects", requireAuth, projects.showProjectsDashboard);
  router.get(
    "/projects/page/:page",
    requireAuth,
    projects.showProjectsDashboard,
  );
  router.get("/projects/featured", requireAuth, projects.showFeaturedDashboard);
  router.get(
    "/projects/featured/page/:page",
    requireAuth,
    projects.showFeaturedDashboard,
  );
  router.get(
    "/projects/featured/order",
    requireAuth,
    projects.sendFeaturedOrder,
  );
  router.post(
    "/projects/featured/reorder",
    requireAuth,
    verifyCsrf,
    projects.handleReorderFeatured,
  );
  router.get("/projects/order", requireAuth, projects.sendProjectOrder);
  router.post(
    "/projects/reorder",
    requireAuth,
    verifyCsrf,
    projects.handleReorderProjects,
  );
  router.get("/projects/new", requireAuth, projects.showNewProjectForm);
  router.post(
    "/projects/add",
    requireAuth,
    verifyCsrf,
    projects.handleAddProject,
  );
  router.get("/projects/edit/:id", requireAuth, projects.showEditProjectForm);
  router.post(
    "/projects/edit/:id",
    requireAuth,
    verifyCsrf,
    projects.handleUpdateProject,
  );
  router.post(
    "/projects/delete/:id",
    requireAuth,
    verifyCsrf,
    projects.handleDeleteProject,
  );

  router.get("/categories/manage", requireAuth, categories.showCategories);
  router.get("/categories/new", requireAuth, categories.showNewCategoryForm);
  router.post(
    "/categories/add",
    requireAuth,
    verifyCsrf,
    categories.handleAddCategory,
  );
  router.get(
    "/categories/edit/:id",
    requireAuth,
    categories.showEditCategoryForm,
  );
  router.post(
    "/categories/edit/:id",
    requireAuth,
    verifyCsrf,
    categories.handleUpdateCategory,
  );
  router.post(
    "/categories/delete/:id",
    requireAuth,
    verifyCsrf,
    categories.handleDeleteCategory,
  );

  router.get("/features/manage/:id", requireAuth, features.showFeatureManager);
  router.get("/features/edit/:id", requireAuth, features.showEditFeatureForm);
  router.post(
    "/features/save/:id",
    requireAuth,
    withFeatureUpload,
    features.handleSaveFeature,
    features.handleFeatureFormError,
  );
  router.post(
    "/features/delete/:id",
    requireAuth,
    verifyCsrf,
    features.handleDeleteFeature,
  );

  router.get("/settings", requireAuth, settings.showSettings);
  router.post(
    "/settings",
    requireAuth,
    verifyCsrf,
    settings.handleSaveSettings,
  );

  router.post("/preview", requireAuth, verifyCsrf, preview.handlePreview);

  router.get(
    "/changelogs/manage/:id",
    requireAuth,
    changelogs.showChangelogManager,
  );
  router.post(
    "/changelogs/add/:id",
    requireAuth,
    verifyCsrf,
    changelogs.handleAddChangelog,
  );
  router.get(
    "/changelogs/edit/:id",
    requireAuth,
    changelogs.showEditChangelogForm,
  );
  router.post(
    "/changelogs/edit/:id",
    requireAuth,
    verifyCsrf,
    changelogs.handleUpdateChangelog,
  );
  router.post(
    "/changelogs/delete/:id",
    requireAuth,
    verifyCsrf,
    changelogs.handleDeleteChangelog,
  );

  return router;
};

module.exports = { createAdminRouter };
