const {
  isCategoryIcon,
  isCategoryColor,
  DEFAULT_ICON,
  DEFAULT_COLOR,
} = require("../utils/categoryIcons");

const INSERT_PROJECT =
  "INSERT INTO projects (id, name, slug, position, category_id, featured) " +
  "VALUES (@id, @name, @slug, @position, @category_id, @featured)";
const INSERT_CATEGORY =
  "INSERT INTO categories (id, name, slug, icon, description, color) VALUES (@id, @name, @slug, @icon, @description, @color)";
const INSERT_FEATURE =
  "INSERT INTO features (id, project_id, title, content, screenshots, video_url, project_link, purchase_link) " +
  "VALUES (@id, @project_id, @title, @content, @screenshots, @video_url, @project_link, @purchase_link)";
const INSERT_CHANGELOG =
  "INSERT INTO changelogs (id, project_id, version, type, date, title, content) " +
  "VALUES (@id, @project_id, @version, @type, @date, @title, @content)";

const changelogOrder = (prefix = "") =>
  `(${prefix}date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]') DESC, ${prefix}date DESC, ${prefix}rowid`;

const CHANGELOG_ORDER = changelogOrder();

const parseScreenshots = (text) => {
  const value = JSON.parse(text);
  return Array.isArray(value) ? value : [];
};

const toProject = (row) =>
  row
    ? {
        id: row.id,
        name: row.name,
        slug: row.slug,
        categoryId: row.category_id ?? null,
        featured: row.featured === 1,
      }
    : null;

const toCategory = (row) =>
  row
    ? {
        id: row.id,
        name: row.name,
        slug: row.slug,
        icon: isCategoryIcon(row.icon) ? row.icon : DEFAULT_ICON,
        description: row.description,
        color: isCategoryColor(row.color) ? row.color : DEFAULT_COLOR,
      }
    : null;

const toFeature = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    content: row.content,
    screenshots: parseScreenshots(row.screenshots),
    videoUrl: row.video_url,
    projectLink: row.project_link,
    purchaseLink: row.purchase_link,
  };
};

const toChangelog = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.project_id,
    version: row.version,
    type: row.type,
    date: row.date,
    title: row.title,
    content: row.content,
  };
};

const projectParams = (project, position) => ({
  id: project.id,
  name: project.name,
  slug: project.slug,
  position,
  category_id: project.categoryId ?? null,
  featured: project.featured ? 1 : 0,
});

const categoryParams = (category) => ({
  id: category.id,
  name: category.name,
  slug: category.slug,
  icon: category.icon ?? DEFAULT_ICON,
  description: category.description ?? "",
  color: category.color ?? DEFAULT_COLOR,
});

const featureParams = (feature) => ({
  id: feature.id,
  project_id: feature.projectId,
  title: feature.title,
  content: feature.content ?? "",
  screenshots: JSON.stringify(feature.screenshots ?? []),
  video_url: feature.videoUrl ?? null,
  project_link: feature.projectLink ?? null,
  purchase_link: feature.purchaseLink ?? null,
});

const changelogParams = (log) => ({
  id: log.id,
  project_id: log.projectId,
  version: log.version,
  type: log.type,
  date: log.date,
  title: log.title,
  content: log.content ?? "",
});

module.exports = {
  toProject,
  toCategory,
  toFeature,
  toChangelog,
  projectParams,
  categoryParams,
  featureParams,
  changelogParams,
  INSERT_PROJECT,
  INSERT_CATEGORY,
  INSERT_FEATURE,
  INSERT_CHANGELOG,
  CHANGELOG_ORDER,
  changelogOrder,
};
