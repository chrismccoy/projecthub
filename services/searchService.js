const { statement } = require("../database/connection");
const { toCategory } = require("../database/mappers");
const { isPublished } = require("../utils/publishedSql");
const { markdownToText } = require("../utils/markdown");
const { getCategoriesWithProjects } = require("./categoryService");
const { getPublishedProjectsByIds } = require("./projectService");

const MAX_QUERY_LENGTH = 100;
const MAX_WORDS = 5;
const STOP_WORDS = new Set(["the", "and", "for", "app", "with"]);
const TERM_WORD = /^\p{L}{3,}$/u;

const parseQuery = (raw) => {
  if (typeof raw !== "string") return [];
  const trimmed = raw.trim().slice(0, MAX_QUERY_LENGTH);
  if (!trimmed) return [];
  return trimmed
    .split(/\s+/)
    .slice(0, MAX_WORDS)
    .map((word) => word.toLowerCase());
};

const likePattern = (word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`;

const LIKE = "LIKE ? ESCAPE '\\'";
const ulike = (column) => `lower_u(${column}) ${LIKE}`;

const PROJECT_COLUMNS = ["p.name", "cat.name"];
const FEATURE_COLUMNS = ["fx.title", "fx.content"];
const WORD_PLACEHOLDERS = PROJECT_COLUMNS.length + FEATURE_COLUMNS.length;

const anyLike = (columns) => columns.map(ulike).join(" OR ");

const projectWordClause =
  `(${anyLike(PROJECT_COLUMNS)} OR EXISTS (SELECT 1 FROM features fx WHERE fx.project_id = p.id ` +
  `AND (${anyLike(FEATURE_COLUMNS)})))`;

const projectCandidates = (words) =>
  statement(
    "SELECT p.id, p.name, p.slug, p.featured, p.position, " +
      "cat.id AS cat_id, cat.name AS cat_name, cat.slug AS cat_slug, cat.icon AS cat_icon, " +
      "cat.color AS cat_color, cat.description AS cat_description, " +
      "(SELECT json_group_array(json_object('title', fy.title, 'content', fy.content)) " +
      "FROM features fy WHERE fy.project_id = p.id) AS feature_json " +
      "FROM projects p LEFT JOIN categories cat ON cat.id = p.category_id " +
      `WHERE ${isPublished("p")} AND ${words.map(() => projectWordClause).join(" AND ")}`,
  ).all(
    ...words.flatMap((word) =>
      Array(WORD_PLACEHOLDERS).fill(likePattern(word)),
    ),
  );

const projectHaystack = (row) => {
  const features = JSON.parse(row.feature_json ?? "[]");
  return [
    row.name,
    row.cat_name ?? "",
    ...features.flatMap((feature) => [
      feature.title ?? "",
      markdownToText(feature.content),
    ]),
  ]
    .join("\n")
    .toLowerCase();
};

const projectRank = (row, query) => {
  const name = row.name.toLowerCase();
  if (name.startsWith(query)) return 0;
  if (name.includes(query)) return 1;
  if ((row.cat_name ?? "").toLowerCase().includes(query)) return 2;
  return 3;
};

const toPublicCategory = (category) => ({
  name: category.name,
  slug: category.slug,
  icon: category.icon,
  color: category.color,
});

const toSearchProject = (row) => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  featured: row.featured === 1,
  category: row.cat_id
    ? toPublicCategory(
        toCategory({
          id: row.cat_id,
          name: row.cat_name,
          slug: row.cat_slug,
          icon: row.cat_icon,
          color: row.cat_color,
          description: row.cat_description,
        }),
      )
    : null,
});

const searchProjects = (raw, { limit } = {}) => {
  const words = parseQuery(raw);
  if (!words.length) return { items: [], total: 0 };
  const query = words.join(" ");
  const matches = projectCandidates(words)
    .filter((row) => {
      const haystack = projectHaystack(row);
      return words.every((word) => haystack.includes(word));
    })
    .map((row) => ({ row, rank: projectRank(row, query) }))
    .sort((a, b) => a.rank - b.rank || a.row.position - b.row.position);
  const shown = limit === undefined ? matches : matches.slice(0, limit);
  return {
    items: shown.map(({ row }) => toSearchProject(row)),
    total: matches.length,
  };
};

const compareText = (a, b) => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

const matchCategories = (raw) => {
  const words = parseQuery(raw);
  if (!words.length) return [];
  const query = words.join(" ");
  const rows = statement(
    "SELECT c.*, COUNT(p.id) AS project_count FROM categories c JOIN projects p ON p.category_id = c.id " +
      `WHERE ${isPublished("p")} AND ${words.map(() => ulike("c.name")).join(" AND ")} GROUP BY c.id`,
  ).all(...words.map(likePattern));
  return rows
    .filter((row) => {
      const name = row.name.toLowerCase();
      return words.every((word) => name.includes(word));
    })
    .map((row) => ({
      category: toCategory(row),
      count: row.project_count,
      rank: row.name.toLowerCase().startsWith(query) ? 0 : 1,
    }))
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.count - a.count ||
        compareText(
          a.category.name.toLowerCase(),
          b.category.name.toLowerCase(),
        ),
    );
};

const searchCategories = (raw, { limit = Infinity } = {}) => {
  const matches = matchCategories(raw);
  const items = matches
    .slice(0, limit)
    .map(({ category, count }) => ({ ...toPublicCategory(category), count }));
  return { items, total: matches.length };
};

const randomProjectSlug = () =>
  statement(
    `SELECT p.slug FROM projects p WHERE ${isPublished("p")} ORDER BY RANDOM() LIMIT 1`,
  ).get()?.slug ?? null;

const randomTerm = () => {
  const categoryNames = getCategoriesWithProjects().map(
    (category) => category.name,
  );
  const projectWords = statement(
    `SELECT p.name FROM projects p WHERE ${isPublished("p")}`,
  )
    .all()
    .flatMap((row) => row.name.split(/[\s\p{P}]+/u))
    .filter(
      (word) => TERM_WORD.test(word) && !STOP_WORDS.has(word.toLowerCase()),
    );
  const candidates = [...categoryNames, ...projectWords];
  if (!candidates.length) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
};

const getSearchPageData = (q, { projectLimit }) => {
  const { items, total } = searchProjects(q, { limit: projectLimit });
  return {
    hasQuery: parseQuery(q).length > 0,
    total,
    projects: getPublishedProjectsByIds(items.map((project) => project.id)),
    categories: matchCategories(q).map(({ category, count }) => ({
      ...category,
      projectCount: count,
    })),
  };
};

module.exports = {
  MAX_QUERY_LENGTH,
  parseQuery,
  searchProjects,
  searchCategories,
  randomProjectSlug,
  randomTerm,
  getSearchPageData,
};
