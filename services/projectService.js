const { v4: uuidv4 } = require("uuid");
const { statement, transaction } = require("../database/connection");
const {
  toProject,
  toFeature,
  projectParams,
  INSERT_PROJECT,
  CHANGELOG_ORDER,
} = require("../database/mappers");
const { createHttpError } = require("../utils/httpError");
const { deleteMediaQuietly, featureMedia } = require("../utils/fileUtils");
const { uniqueSlug } = require("../utils/slug");
const { requiredText } = require("../utils/validate");
const { isPublished } = require("../utils/publishedSql");
const { categoryExists } = require("./categoryService");

const MAX_NAME_LENGTH = 200;

const normalizeProjectName = (name) =>
  requiredText(name, "Project name", MAX_NAME_LENGTH);

const isChecked = (value) => value === true || value === "1" || value === "on";

const resolveCategoryId = (categoryId) => {
  if (categoryId === undefined || categoryId === "") return null;
  if (!categoryExists(categoryId))
    throw createHttpError(400, "Unknown category.");
  return categoryId;
};

const getProjectById = (id) =>
  toProject(statement("SELECT * FROM projects WHERE id = ?").get(id));

const projectExists = (id) =>
  typeof id === "string" &&
  Boolean(statement("SELECT 1 FROM projects WHERE id = ?").get(id));

const notFound = () => createHttpError(404, "Project not found.");

const assertProjectExists = (id) => {
  if (!projectExists(id)) throw notFound();
};

const toCategoryRef = (row) =>
  row.category_slug
    ? { name: row.category_name, slug: row.category_slug }
    : null;

const getAllProjects = () =>
  statement("SELECT * FROM projects ORDER BY position").all().map(toProject);

const getProjectOrder = ({ featuredOnly = false } = {}) =>
  statement(
    "SELECT p.id, p.name, cat.name AS category, p.featured FROM projects p " +
      `LEFT JOIN categories cat ON cat.id = p.category_id${featuredOnly ? " WHERE p.featured = 1" : ""} ` +
      "ORDER BY p.position",
  )
    .all()
    .map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      featured: row.featured === 1,
    }));

const countProjects = ({ featuredOnly = false } = {}) =>
  statement(
    `SELECT COUNT(*) AS n FROM projects${featuredOnly ? " WHERE featured = 1" : ""}`,
  ).get().n;

const getProjectsPage = ({ limit, offset, featuredOnly = false }) => {
  const counts = statement(
    "SELECT COUNT(*) AS n, COUNT(CASE WHEN featured = 1 THEN 1 END) AS featured FROM projects",
  ).get();
  const allTotal = counts.n;
  const total = featuredOnly ? counts.featured : allTotal;
  const items = statement(
    "SELECT p.*, cat.name AS category_name, cat.slug AS category_slug " +
      "FROM projects p LEFT JOIN categories cat ON cat.id = p.category_id " +
      `${featuredOnly ? "WHERE p.featured = 1 " : ""}ORDER BY p.position LIMIT ? OFFSET ?`,
  )
    .all(limit, offset)
    .map((row) => ({ ...toProject(row), category: toCategoryRef(row) }));
  return { items, total, allTotal };
};

const pageOfProject = (id, perPage, { featuredOnly = false } = {}) => {
  const featuredFilter = featuredOnly ? "featured = 1 AND " : "";
  if (
    !statement(`SELECT 1 FROM projects WHERE ${featuredFilter}id = ?`).get(id)
  )
    return null;
  const { before } = statement(
    `SELECT COUNT(*) AS before FROM projects WHERE ${featuredFilter}position < (SELECT position FROM projects WHERE id = ?)`,
  ).get(id);
  return Math.floor(before / perPage) + 1;
};

const createProject = ({ name, categoryId, featured } = {}) => {
  const cleanName = normalizeProjectName(name);
  const resolvedCategoryId = resolveCategoryId(categoryId);
  return transaction(() => {
    const newProject = {
      id: uuidv4(),
      name: cleanName,
      slug: uniqueSlug("projects", cleanName),
      categoryId: resolvedCategoryId,
      featured: isChecked(featured),
    };
    const { next } = statement(
      "SELECT COALESCE(MAX(position), 0) + 1 AS next FROM projects",
    ).get();
    statement(INSERT_PROJECT).run(projectParams(newProject, next));
    return newProject;
  });
};

const updateProject = (id, { name, categoryId, featured } = {}) => {
  const cleanName = normalizeProjectName(name);
  return transaction(() => {
    const project = getProjectById(id);
    if (!project) throw notFound();
    project.name = cleanName;
    project.slug = uniqueSlug("projects", cleanName, id);
    if (categoryId !== undefined)
      project.categoryId = resolveCategoryId(categoryId);
    if (featured !== undefined) project.featured = isChecked(featured);
    statement(
      "UPDATE projects SET name = @name, slug = @slug, category_id = @categoryId, featured = @featured WHERE id = @id",
    ).run({ ...project, featured: project.featured ? 1 : 0 });
    return project;
  });
};

const deleteProject = async (id) => {
  const removed = transaction(() => {
    const project = getProjectById(id);
    if (!project) throw notFound();
    const features = statement("SELECT * FROM features WHERE project_id = ?")
      .all(id)
      .map(toFeature);
    statement("DELETE FROM projects WHERE id = ?").run(id);
    return { project, features };
  });
  await deleteMediaQuietly(featureMedia(removed.features));
  return removed.project;
};

const assertExactOrder = (ids, known, message) => {
  const knownIds = new Set(known);
  const valid =
    Array.isArray(ids) &&
    ids.length === known.length &&
    new Set(ids).size === ids.length &&
    ids.every((id) => knownIds.has(id));
  if (!valid) throw createHttpError(400, message);
};

const reorderProjects = (ids, { featuredOnly = false } = {}) => {
  transaction(() => {
    const current = statement(
      `SELECT id, position FROM projects${featuredOnly ? " WHERE featured = 1" : ""} ORDER BY position`,
    ).all();
    assertExactOrder(
      ids,
      current.map((row) => row.id),
      `The order must list every ${featuredOnly ? "featured " : ""}project exactly once.`,
    );
    const update = statement("UPDATE projects SET position = ? WHERE id = ?");
    ids.forEach((id, index) =>
      update.run(featuredOnly ? current[index].position : index + 1, id),
    );
  });
};

const latestChangelog = (column) =>
  `(SELECT ${column} FROM changelogs c WHERE c.project_id = p.id ORDER BY ${CHANGELOG_ORDER} LIMIT 1)`;

const toProjectSummary = (row) => ({
  ...toProject(row),
  latestVersion: row.latest_version,
  latestDate: row.latest_date,
  cover: row.cover,
  category: toCategoryRef(row),
});

const SUMMARY_SELECT =
  `SELECT p.*, ${latestChangelog("version")} AS latest_version, ${latestChangelog("date")} AS latest_date, ` +
  "(SELECT json_extract(f.screenshots, '$[0]') FROM features f WHERE f.project_id = p.id) AS cover, " +
  "cat.name AS category_name, cat.slug AS category_slug " +
  `FROM projects p LEFT JOIN categories cat ON cat.id = p.category_id WHERE ${isPublished("p")}`;

const getPublishedProjectsPage = ({
  categoryId = null,
  limit,
  offset,
  featuredOnly = false,
}) => {
  const filter = categoryId ? " AND p.category_id = ?" : "";
  const args = categoryId ? [categoryId] : [];
  const listed = ` AND p.featured = ${featuredOnly ? 1 : 0}`;
  const total = statement(
    `SELECT COUNT(*) AS n FROM projects p WHERE ${isPublished("p")}${filter}${listed}`,
  ).get(...args).n;
  const items = statement(
    `${SUMMARY_SELECT}${filter}${listed} ORDER BY p.position LIMIT ? OFFSET ?`,
  )
    .all(...args, limit, offset)
    .map(toProjectSummary);
  if (featuredOnly) return { items, total };
  const featured = statement(
    `${SUMMARY_SELECT}${filter} AND p.featured = 1 ORDER BY p.position`,
  )
    .all(...args)
    .map(toProjectSummary);
  return { items, total, featured, publishedTotal: total + featured.length };
};

const getPublishedProjectsByIds = (ids) => {
  if (!ids.length) return [];
  const byId = new Map(
    statement(
      `${SUMMARY_SELECT} AND p.id IN (${ids.map(() => "?").join(", ")})`,
    )
      .all(...ids)
      .map(toProjectSummary)
      .map((project) => [project.id, project]),
  );
  return ids.map((id) => byId.get(id)).filter(Boolean);
};

const getRandomProjects = (excludeId, limit) =>
  statement(`${SUMMARY_SELECT} AND p.id != ? ORDER BY RANDOM() LIMIT ?`)
    .all(excludeId, limit)
    .map(toProjectSummary);

const getProjectBySlug = (slug) =>
  toProject(statement("SELECT * FROM projects WHERE slug = ?").get(slug));

module.exports = {
  projectExists,
  assertProjectExists,
  countProjects,
  getAllProjects,
  getProjectOrder,
  getProjectsPage,
  pageOfProject,
  reorderProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
  getPublishedProjectsPage,
  getPublishedProjectsByIds,
  getRandomProjects,
  getProjectBySlug,
};
