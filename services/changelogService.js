const { v4: uuidv4 } = require("uuid");
const { statement, transaction } = require("../database/connection");
const {
  toChangelog,
  changelogParams,
  INSERT_CHANGELOG,
  CHANGELOG_ORDER,
  changelogOrder,
} = require("../database/mappers");
const { createHttpError } = require("../utils/httpError");
const { CHANGELOG_TYPE_NAMES, typeList } = require("../utils/changelogTypes");
const { isIsoDay } = require("../utils/dates");
const { requiredText } = require("../utils/validate");
const { assertProjectExists } = require("./projectService");

const fieldLabel = (key) => `Changelog field "${key}"`;

const optionalText = (value, key) => {
  if (value === undefined) return "";
  if (typeof value !== "string")
    throw createHttpError(400, `${fieldLabel(key)} is required.`);
  return value.trim();
};

const pickChangelogFields = (data) => {
  const body = data || {};
  const version = requiredText(body.version, fieldLabel("version"));
  const title = requiredText(body.title, fieldLabel("title"));
  const content = optionalText(body.content, "content");
  const date = requiredText(body.date, fieldLabel("date"));
  const type = body.type;

  if (!CHANGELOG_TYPE_NAMES.includes(type)) {
    throw createHttpError(400, `Changelog type must be ${typeList}.`);
  }
  if (!isIsoDay(date)) {
    throw createHttpError(
      400,
      "Changelog date must be a valid YYYY-MM-DD date.",
    );
  }

  return { version, type, date, title, content };
};

const getChangelogById = (id) =>
  toChangelog(statement("SELECT * FROM changelogs WHERE id = ?").get(id));

const notFound = () => createHttpError(404, "Changelog entry not found.");

const getChangelogsByProjectId = (projectId) =>
  statement(
    `SELECT * FROM changelogs WHERE project_id = ? ORDER BY ${CHANGELOG_ORDER}`,
  )
    .all(projectId)
    .map(toChangelog);

const getUpdatesPage = ({ categoryId = null, type = null, limit, offset }) => {
  const conditions = [];
  const args = [];
  if (categoryId) {
    conditions.push("p.category_id = ?");
    args.push(categoryId);
  }
  if (type) {
    conditions.push("c.type = ?");
    args.push(type);
  }
  const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
  const from = `FROM changelogs c JOIN projects p ON p.id = c.project_id${where}`;
  const total = statement(`SELECT COUNT(*) AS n ${from}`).get(...args).n;
  const items = statement(
    `SELECT c.*, p.name AS project_name, p.slug AS project_slug ${from} ORDER BY ${changelogOrder("c.")} LIMIT ? OFFSET ?`,
  )
    .all(...args, limit, offset)
    .map((row) => ({
      ...toChangelog(row),
      project: { name: row.project_name, slug: row.project_slug },
    }));
  return { items, total };
};

const createChangelog = (input = {}) => {
  const fields = pickChangelogFields(input);
  const { projectId } = input;
  return transaction(() => {
    assertProjectExists(projectId);
    const newLog = { id: uuidv4(), projectId, ...fields };
    statement(INSERT_CHANGELOG).run(changelogParams(newLog));
    return newLog;
  });
};

const updateChangelog = (id, input = {}) => {
  const fields = pickChangelogFields(input);
  const requestedProjectId = input.projectId;
  return transaction(() => {
    const log = getChangelogById(id);
    if (!log) throw notFound();

    let projectId = log.projectId;
    if (requestedProjectId !== undefined) {
      assertProjectExists(requestedProjectId);
      projectId = requestedProjectId;
    }
    const updated = { ...log, ...fields, projectId };
    statement(
      "UPDATE changelogs SET project_id = @project_id, version = @version, type = @type, " +
        "date = @date, title = @title, content = @content WHERE id = @id",
    ).run(changelogParams(updated));
    return updated;
  });
};

const deleteChangelog = (id) =>
  transaction(() => {
    const changelog = getChangelogById(id);
    if (!changelog) throw notFound();
    statement("DELETE FROM changelogs WHERE id = ?").run(id);
    return changelog;
  });

module.exports = {
  getChangelogById,
  getChangelogsByProjectId,
  getUpdatesPage,
  createChangelog,
  updateChangelog,
  deleteChangelog,
};
