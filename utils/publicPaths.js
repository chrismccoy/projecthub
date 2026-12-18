const { typeSlug } = require("./changelogTypes");

const pageSuffix = (page) => (page && page > 1 ? `/page/${page}` : "");

const publicPaths = Object.freeze({
  home: ({ category, page } = {}) => {
    const path = `${category ? `/category/${category}` : ""}${pageSuffix(page)}`;
    return path || "/";
  },
  updates: ({ category, type, page } = {}) =>
    `/updates${category ? `/category/${category}` : ""}${type ? `/type/${typeSlug(type)}` : ""}${pageSuffix(page)}`,
  categories: () => "/categories",
  featured: ({ page } = {}) => `/featured${pageSuffix(page)}`,
  project: (slug) => `/project/${slug}`,
  search: (q) => (q ? `/search/${encodeURIComponent(q)}` : "/search"),
  searchJson: () => "/search.json",
  randomTerm: () => "/random/term",
  random: () => "/random",
});

const siteOrigin = (req) =>
  req.app?.locals?.runtime?.publicOrigin || `${req.protocol}://${req.host}`;

const canonicalUrl = (req, path) => `${siteOrigin(req)}${path}`;

module.exports = { publicPaths, canonicalUrl };
