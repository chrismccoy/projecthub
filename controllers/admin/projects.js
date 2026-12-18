const projectService = require("../../services/projectService");
const categoryService = require("../../services/categoryService");
const { adminPaths, featuredOrigin } = require("../../utils/adminPaths");
const { pageParam, pageOf, paginate } = require("../../utils/pagination");
const { orNotFound, tryForm } = require("../../utils/httpError");
const { stringOrEmpty } = require("../../utils/validate");
const { featuredChips } = require("../../utils/filterChips");

const perPageOf = (req) => req.app.locals.runtime.adminPerPage;

const pageCountOf = (perPage, featuredOnly = false) =>
  paginate(projectService.countProjects({ featuredOnly }), 1, perPage)
    .pageCount;

const renderDashboard = (req, res, featuredOnly) => {
  const base = featuredOnly ? adminPaths.featuredProjects : adminPaths.projects;
  const pathFor = featuredOnly
    ? adminPaths.featuredProjectsPage
    : adminPaths.projectsPage;
  const { page, isFirstPageAlias } = pageParam(req);
  if (page === null || isFirstPageAlias) {
    return res.redirect(base);
  }
  const perPage = perPageOf(req);
  const result = pageOf(
    (range) => projectService.getProjectsPage({ ...range, featuredOnly }),
    page,
    perPage,
  );
  if (!result) {
    return res.redirect(pathFor(pageCountOf(perPage, featuredOnly)));
  }
  const { items: projects, allTotal, pagination } = result;
  res.render("admin/projects", {
    projects,
    categories: categoryService.getAllCategories(),
    pagination,
    allTotal,
    featuredOnly,
    featuredFilterChips: featuredChips(featuredOnly, {
      allHref: adminPaths.projects,
      featuredHref: adminPaths.featuredProjects,
    }),
    pathFor,
    currentPath: pathFor(page),
  });
};

const showProjectsDashboard = (req, res) => renderDashboard(req, res, false);

const showFeaturedDashboard = (req, res) => renderDashboard(req, res, true);

const sendProjectOrder = (req, res) => {
  res.json({ projects: projectService.getProjectOrder() });
};

const sendFeaturedOrder = (req, res) => {
  res.json({
    projects: projectService.getProjectOrder({ featuredOnly: true }),
  });
};

const reorderHandler = (reorder) => (req, res) => {
  const order = (req.body ?? {}).order;
  try {
    reorder(typeof order === "string" && order ? order.split(",") : []);
  } catch (error) {
    if (error.statusCode !== 400) throw error;
    return res.status(400).json({ error: error.message });
  }
  res.json({ ok: true });
};

const handleReorderFeatured = reorderHandler((ids) =>
  projectService.reorderProjects(ids, { featuredOnly: true }),
);

const handleReorderProjects = reorderHandler((ids) =>
  projectService.reorderProjects(ids),
);

const showNewProjectForm = (req, res) => {
  res.render("admin/new-project", {
    categories: categoryService.getAllCategories(),
    error: null,
    form: { name: "", categoryId: "", featured: false },
  });
};

const handleAddProject = (req, res) => {
  const { name, categoryId, featured } = req.body ?? {};
  let id;
  const saved = tryForm(
    () => {
      ({ id } = projectService.createProject({
        name,
        categoryId,
        featured: featured ?? "",
      }));
    },
    (err) =>
      res.status(err.statusCode).render("admin/new-project", {
        categories: categoryService.getAllCategories(),
        error: err.message,
        form: {
          name: stringOrEmpty(name),
          categoryId: stringOrEmpty(categoryId),
          featured: featured === "1" || featured === "on",
        },
      }),
  );
  if (!saved) return;
  res.redirect(
    adminPaths.projectsPage(projectService.pageOfProject(id, perPageOf(req))),
  );
};

const showEditProjectForm = (req, res) => {
  const project = orNotFound(
    projectService.getProjectById(req.params.id),
    "Project not found.",
  );
  res.render("admin/edit-project", {
    project,
    form: {
      name: project.name,
      categoryId: project.categoryId,
      featured: project.featured,
    },
    categories: categoryService.getAllCategories(),
    from: featuredOrigin(req.query.from),
  });
};

const isFeaturedList = (from) => Boolean(featuredOrigin(from));

const listPageOf = (req, id, from) =>
  projectService.pageOfProject(id, perPageOf(req), {
    featuredOnly: isFeaturedList(from),
  });

const redirectToListPage = (req, res, from, page) => {
  const featuredOnly = isFeaturedList(from);
  const pathFor = featuredOnly
    ? adminPaths.featuredProjectsPage
    : adminPaths.projectsPage;
  const last = pageCountOf(perPageOf(req), featuredOnly);
  res.redirect(pathFor(Math.min(page ?? last, last)));
};

const handleUpdateProject = (req, res) => {
  const { name, categoryId, featured, from } = req.body ?? {};
  const updated = projectService.updateProject(req.params.id, {
    name,
    categoryId,
    featured: featured ?? "",
  });
  redirectToListPage(req, res, from, listPageOf(req, updated.id, from));
};

const handleDeleteProject = async (req, res) => {
  const { from } = req.body ?? {};
  const page = listPageOf(req, req.params.id, from) ?? 1;
  await projectService.deleteProject(req.params.id);
  redirectToListPage(req, res, from, page);
};

module.exports = {
  showProjectsDashboard,
  showFeaturedDashboard,
  sendProjectOrder,
  sendFeaturedOrder,
  handleReorderProjects,
  handleReorderFeatured,
  showNewProjectForm,
  handleAddProject,
  showEditProjectForm,
  handleUpdateProject,
  handleDeleteProject,
};
