const { v4: uuidv4 } = require("uuid");
const { statement, transaction } = require("../database/connection");
const {
  toCategory,
  categoryParams,
  INSERT_CATEGORY,
} = require("../database/mappers");
const { createHttpError } = require("../utils/httpError");
const {
  isCategoryIcon,
  isCategoryColor,
  CATEGORY_COLORS,
  DEFAULT_ICON,
} = require("../utils/categoryIcons");
const { uniqueSlug } = require("../utils/slug");
const { requiredText, pickAllowed } = require("../utils/validate");
const { isPublished } = require("../utils/publishedSql");

const MAX_CATEGORY_NAME_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 300;

const normalizeCategoryName = (name) =>
  requiredText(name, "Category name", MAX_CATEGORY_NAME_LENGTH);

const normalizeIcon = (icon, fallback) =>
  pickAllowed(icon, fallback, isCategoryIcon, "Choose an icon from the list.");

const leastUsedColor = () => {
  const used = new Map();
  for (const { color } of statement("SELECT color FROM categories").all()) {
    used.set(color, (used.get(color) ?? 0) + 1);
  }
  let best = CATEGORY_COLORS[0].name;
  for (const { name } of CATEGORY_COLORS) {
    if ((used.get(name) ?? 0) < (used.get(best) ?? 0)) best = name;
  }
  return best;
};

const normalizeColor = (color, fallback) =>
  pickAllowed(
    color,
    fallback,
    isCategoryColor,
    "Choose a color from the list.",
  );

const normalizeDescription = (description, fallback) => {
  if (description === undefined || description === null) return fallback;
  if (typeof description !== "string")
    throw createHttpError(400, "Description must be text.");
  const trimmed = description.trim();
  if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
    throw createHttpError(
      400,
      `Description can be up to ${MAX_DESCRIPTION_LENGTH} characters.`,
    );
  }
  return trimmed;
};

const assertNameFree = (name, ownId) => {
  const clash = statement("SELECT id FROM categories WHERE name = ?").get(name);
  if (clash && clash.id !== ownId) {
    throw createHttpError(409, "A category with this name already exists.");
  }
};

const getAllCategories = () =>
  statement("SELECT * FROM categories ORDER BY name COLLATE NOCASE, rowid")
    .all()
    .map(toCategory);

const getCategoriesWithCounts = () =>
  statement(
    "SELECT c.*, COUNT(p.id) AS project_count FROM categories c " +
      "LEFT JOIN projects p ON p.category_id = c.id GROUP BY c.id ORDER BY c.name COLLATE NOCASE, c.rowid",
  )
    .all()
    .map((row) => ({ ...toCategory(row), projectCount: row.project_count }));

const getCategoryById = (id) =>
  toCategory(statement("SELECT * FROM categories WHERE id = ?").get(id));

const getCategoryBySlug = (slug) =>
  toCategory(statement("SELECT * FROM categories WHERE slug = ?").get(slug));

const categoryExists = (id) =>
  typeof id === "string" &&
  Boolean(statement("SELECT 1 FROM categories WHERE id = ?").get(id));

const notFound = () => createHttpError(404, "Category not found.");

const createCategory = ({ name, icon, description, color } = {}) => {
  const cleanName = normalizeCategoryName(name);
  const cleanIcon = normalizeIcon(icon, DEFAULT_ICON);
  const cleanDescription = normalizeDescription(description, "");
  const cleanColor = normalizeColor(color, null);
  return transaction(() => {
    assertNameFree(cleanName);
    const category = {
      id: uuidv4(),
      name: cleanName,
      slug: uniqueSlug("categories", cleanName),
      icon: cleanIcon,
      description: cleanDescription,
      color: cleanColor ?? leastUsedColor(),
    };
    statement(INSERT_CATEGORY).run(categoryParams(category));
    return category;
  });
};

const updateCategory = (id, { name, icon, description, color } = {}) => {
  const cleanName = normalizeCategoryName(name);
  return transaction(() => {
    const category = getCategoryById(id);
    if (!category) throw notFound();
    const cleanIcon = normalizeIcon(icon, category.icon);
    const cleanDescription = normalizeDescription(
      description,
      category.description,
    );
    const cleanColor = normalizeColor(color, category.color);
    assertNameFree(cleanName, id);
    category.name = cleanName;
    category.slug = uniqueSlug("categories", cleanName, id);
    category.icon = cleanIcon;
    category.description = cleanDescription;
    category.color = cleanColor;
    statement(
      "UPDATE categories SET name = @name, slug = @slug, icon = @icon, description = @description, color = @color WHERE id = @id",
    ).run(categoryParams(category));
    return category;
  });
};

const deleteCategory = (id) =>
  transaction(() => {
    const category = getCategoryById(id);
    if (!category) throw notFound();
    const { count } = statement(
      "SELECT COUNT(*) AS count FROM projects WHERE category_id = ?",
    ).get(id);
    if (count > 0) {
      throw createHttpError(
        409,
        "Move its projects to another category before deleting it.",
      );
    }
    statement("DELETE FROM categories WHERE id = ?").run(id);
    return category;
  });

const categoriesWhere = (condition) =>
  statement(
    "SELECT c.* FROM categories c WHERE EXISTS (SELECT 1 FROM projects p WHERE p.category_id = c.id AND " +
      condition +
      ") ORDER BY c.name COLLATE NOCASE, c.rowid",
  )
    .all()
    .map(toCategory);

const getCategoriesWithProjects = () => categoriesWhere(isPublished("p"));

const getCategoriesWithChangelogs = () =>
  categoriesWhere(
    "(EXISTS (SELECT 1 FROM changelogs l WHERE l.project_id = p.id))",
  );

const getPublicCategories = () =>
  statement(
    "SELECT c.*, COUNT(p.id) AS project_count FROM categories c JOIN projects p ON p.category_id = c.id " +
      `WHERE ${isPublished("p")} ` +
      "GROUP BY c.id ORDER BY project_count DESC, c.name COLLATE NOCASE, c.rowid",
  )
    .all()
    .map((row) => ({ ...toCategory(row), projectCount: row.project_count }));

module.exports = {
  MAX_CATEGORY_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  leastUsedColor,
  getAllCategories,
  getCategoriesWithCounts,
  getPublicCategories,
  getCategoryById,
  getCategoryBySlug,
  categoryExists,
  createCategory,
  updateCategory,
  deleteCategory,
  getCategoriesWithProjects,
  getCategoriesWithChangelogs,
};
