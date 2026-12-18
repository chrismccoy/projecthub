const searchService = require("../../services/searchService");
const { publicPaths } = require("../../utils/publicPaths");
const { categoryColorClasses } = require("../../utils/categoryIcons");

const PALETTE_PROJECTS = 8;
const PALETTE_CATEGORIES = 5;
const PAGE_PROJECTS = 50;

const cleanQuery = (value) =>
  typeof value === "string"
    ? value.trim().slice(0, searchService.MAX_QUERY_LENGTH)
    : "";

const queryOf = (req) => cleanQuery(req.query.q);

const categoryLink = (category) => ({
  name: category.name,
  url: publicPaths.home({ category: category.slug }),
  iconClass: `fa-solid fa-${category.icon}`,
  colorClass: categoryColorClasses(category.color),
});

const projectLink = (project) => ({
  name: project.name,
  url: publicPaths.project(project.slug),
  featured: project.featured,
  category: project.category ? categoryLink(project.category) : null,
});

const categoryResult = (category) => ({
  ...categoryLink(category),
  count: category.count,
});

const searchJson = (req, res) => {
  const q = queryOf(req);
  const { items: projects } = searchService.searchProjects(q, {
    limit: PALETTE_PROJECTS,
  });
  const { items: categories } = searchService.searchCategories(q, {
    limit: PALETTE_CATEGORIES,
  });
  res.json({
    projects: projects.map(projectLink),
    categories: categories.map(categoryResult),
  });
};

const randomSearchTerm = (req, res) => {
  res.json({ term: searchService.randomTerm() });
};

const randomProject = (req, res) => {
  const slug = searchService.randomProjectSlug();
  res.redirect(302, slug ? publicPaths.project(slug) : publicPaths.home());
};

const showSearchPage = (req, res) => {
  if (req.params.term === undefined && req.query.q !== undefined) {
    return res.redirect(301, publicPaths.search(queryOf(req)));
  }
  const q = cleanQuery(req.params.term);
  res.render("public/search", {
    title: q ? `Search: ${q}` : "Search",
    noindex: true,
    navActive: null,
    q,
    ...searchService.getSearchPageData(q, { projectLimit: PAGE_PROJECTS }),
    projectLimit: PAGE_PROJECTS,
  });
};

module.exports = {
  searchJson,
  randomSearchTerm,
  randomProject,
  showSearchPage,
};
