const projectService = require("./projectService");
const featureService = require("./featureService");
const changelogService = require("./changelogService");
const categoryService = require("./categoryService");
const { pageOf } = require("../utils/pagination");
const {
  CHANGELOG_TYPE_NAMES,
  typeFromSlug,
} = require("../utils/changelogTypes");
const { publicPaths } = require("../utils/publicPaths");

const resolveCategory = (slug) => {
  if (!slug) return { found: true, category: null };
  const category = categoryService.getCategoryBySlug(slug);
  return { found: Boolean(category), category };
};

const getHomePageData = ({ categorySlug, page = 1, perPage }) => {
  const { found, category: activeCategory } = resolveCategory(categorySlug);
  if (!found) return null;
  const result = pageOf(
    (range) =>
      projectService.getPublishedProjectsPage({
        categoryId: activeCategory ? activeCategory.id : null,
        ...range,
      }),
    page,
    perPage,
  );
  if (!result) return null;
  const { items: projects, featured, publishedTotal, pagination } = result;
  const titleParts = [
    activeCategory && activeCategory.name,
    page > 1 && `Page ${page}`,
  ].filter(Boolean);
  return {
    projects,
    featured,
    projectCount: publishedTotal,
    categories: categoryService.getCategoriesWithProjects(),
    activeCategory,
    pagination,
    title: titleParts.length ? titleParts.join(" · ") : undefined,
    canonicalPath: publicPaths.home({
      category: activeCategory && activeCategory.slug,
      page,
    }),
  };
};

const getFeaturedPageData = ({ page = 1, perPage }) => {
  const result = pageOf(
    (range) =>
      projectService.getPublishedProjectsPage({ ...range, featuredOnly: true }),
    page,
    perPage,
  );
  if (!result) return null;
  return {
    projects: result.items,
    pagination: result.pagination,
    title: page > 1 ? `Featured · Page ${page}` : "Featured",
    canonicalPath: publicPaths.featured({ page }),
  };
};

const getUpdatesPageData = ({ categorySlug, typeSlug, page = 1, perPage }) => {
  const { found, category: activeCategory } = resolveCategory(categorySlug);
  if (!found) return null;
  const activeType = typeSlug ? typeFromSlug(typeSlug) : null;
  if (typeSlug && !activeType) return null;
  const result = pageOf(
    (range) =>
      changelogService.getUpdatesPage({
        categoryId: activeCategory ? activeCategory.id : null,
        type: activeType,
        ...range,
      }),
    page,
    perPage,
  );
  if (!result) return null;
  const { items: entries, pagination } = result;
  const title = [
    "Latest updates",
    activeCategory && activeCategory.name,
    activeType,
    page > 1 && `Page ${page}`,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    entries,
    categories: categoryService.getCategoriesWithChangelogs(),
    types: CHANGELOG_TYPE_NAMES,
    activeCategory,
    activeType,
    pagination,
    title,
    canonicalPath: publicPaths.updates({
      category: activeCategory && activeCategory.slug,
      type: activeType,
      page,
    }),
  };
};

const getProjectPageData = (slug, moreProjectsCount = 0) => {
  const project = projectService.getProjectBySlug(slug);
  if (!project) return null;
  return {
    project,
    category: project.categoryId
      ? categoryService.getCategoryById(project.categoryId)
      : null,
    feature: featureService.getFeatureByProjectId(project.id),
    changelogs: changelogService.getChangelogsByProjectId(project.id),
    moreProjects:
      moreProjectsCount > 0
        ? projectService.getRandomProjects(project.id, moreProjectsCount)
        : [],
    title: project.name,
  };
};

const getCategoriesPageData = () => ({
  categories: categoryService.getPublicCategories(),
  title: "Categories",
  canonicalPath: publicPaths.categories(),
});

module.exports = {
  getCategoriesPageData,
  getHomePageData,
  getFeaturedPageData,
  getUpdatesPageData,
  getProjectPageData,
};
