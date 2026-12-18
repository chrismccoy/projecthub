const publicService = require("../../services/publicService");
const { renderNotFound } = require("../../utils/responses");
const { pageParam } = require("../../utils/pagination");
const { publicPaths, canonicalUrl } = require("../../utils/publicPaths");
const { categoryChips, typeChips } = require("../../utils/filterChips");
const {
  serializeJsonLd,
  listGraph,
  categoriesGraph,
  featuredGraph,
  projectGraph,
} = require("../../utils/structuredData");

const siteBase = (req) => ({
  origin: canonicalUrl(req, ""),
  appName: req.app.locals.site.appName,
  subtitle: req.app.locals.site.homeSubtitle,
});

const loadPage = (req, res, load, firstPagePath) => {
  const { page, isFirstPageAlias } = pageParam(req);
  const data = page === null ? null : load(page);
  if (!data) {
    renderNotFound(res);
    return null;
  }
  if (isFirstPageAlias) {
    res.redirect(301, firstPagePath(data));
    return null;
  }
  return data;
};

const showHomePage = (req, res) => {
  const data = loadPage(
    req,
    res,
    (page) =>
      publicService.getHomePageData({
        categorySlug: req.params.category,
        page,
        perPage: req.app.locals.runtime.perPage,
      }),
    (loaded) =>
      publicPaths.home({
        category: loaded.activeCategory && loaded.activeCategory.slug,
      }),
  );
  if (!data) return;
  res.locals.canonicalUrl = canonicalUrl(req, data.canonicalPath);
  const base = siteBase(req);
  res.locals.structuredData = serializeJsonLd(
    listGraph({
      ...base,
      pageName: data.title ? `${data.title} · ${base.appName}` : base.appName,
      canonicalPath: data.canonicalPath,
      pinned: data.featured,
      projects: data.projects,
      offset: data.pagination.offset,
      category: data.activeCategory,
    }),
  );
  res.render("public/index", {
    ...data,
    categoryChips: categoryChips(
      data.categories,
      data.activeCategory,
      (category) => publicPaths.home({ category }),
    ),
  });
};

const showUpdatesPage = (req, res) => {
  const data = loadPage(
    req,
    res,
    (page) =>
      publicService.getUpdatesPageData({
        categorySlug: req.params.category,
        typeSlug: req.params.type,
        page,
        perPage: req.app.locals.runtime.perPage,
      }),
    (loaded) =>
      publicPaths.updates({
        category: loaded.activeCategory && loaded.activeCategory.slug,
        type: loaded.activeType,
      }),
  );
  if (!data) return;
  res.locals.canonicalUrl = canonicalUrl(req, data.canonicalPath);
  const activeSlug = data.activeCategory && data.activeCategory.slug;
  res.render("public/updates", {
    ...data,
    activeSlug,
    categoryChips: categoryChips(
      data.categories,
      data.activeCategory,
      (category) => publicPaths.updates({ category, type: data.activeType }),
    ),
    typeChips: typeChips(data.types, data.activeType, (type) =>
      publicPaths.updates({ category: activeSlug, type }),
    ),
  });
};

const showCategoriesPage = (req, res) => {
  const data = publicService.getCategoriesPageData();
  res.locals.canonicalUrl = canonicalUrl(req, data.canonicalPath);
  const base = siteBase(req);
  res.locals.structuredData = serializeJsonLd(
    categoriesGraph({
      ...base,
      description: req.app.locals.site.categoriesSubtitle,
      pageName: `${data.title} · ${base.appName}`,
      canonicalPath: data.canonicalPath,
      categories: data.categories,
    }),
  );
  res.render("public/categories", data);
};

const showFeaturedPage = (req, res) => {
  const data = loadPage(
    req,
    res,
    (page) =>
      publicService.getFeaturedPageData({
        page,
        perPage: req.app.locals.runtime.perPage,
      }),
    () => publicPaths.featured(),
  );
  if (!data) return;
  res.locals.canonicalUrl = canonicalUrl(req, data.canonicalPath);
  const base = siteBase(req);
  res.locals.structuredData = serializeJsonLd(
    featuredGraph({
      ...base,
      description: req.app.locals.site.featuredSubtitle,
      pageName: `${data.title} · ${base.appName}`,
      canonicalPath: data.canonicalPath,
      projects: data.projects,
      offset: data.pagination.offset,
    }),
  );
  res.render("public/featured", { ...data, navActive: null });
};

const showProjectPage = (req, res) => {
  const { slug } = req.params;
  const pageData = publicService.getProjectPageData(
    slug,
    req.app.locals.runtime.moreProjects,
  );
  if (!pageData) {
    return renderNotFound(res, {
      title: "404 - Project Not Found",
      message: `Project with slug '${slug}' was not found.`,
    });
  }
  res.locals.canonicalUrl = canonicalUrl(
    req,
    publicPaths.project(pageData.project.slug),
  );
  const { origin, appName } = siteBase(req);
  res.locals.structuredData = serializeJsonLd(
    projectGraph({
      origin,
      appName,
      project: pageData.project,
      category: pageData.category,
      feature: pageData.feature,
      changelogs: pageData.changelogs,
    }),
  );
  res.render("public/project", pageData);
};

module.exports = {
  showHomePage,
  showUpdatesPage,
  showCategoriesPage,
  showFeaturedPage,
  showProjectPage,
};
