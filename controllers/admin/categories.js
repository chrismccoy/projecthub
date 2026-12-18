const categoryService = require("../../services/categoryService");
const { adminPaths } = require("../../utils/adminPaths");
const {
  CATEGORY_ICONS,
  CATEGORY_COLORS,
  DEFAULT_ICON,
  isCategoryIcon,
  isCategoryColor,
} = require("../../utils/categoryIcons");
const { orNotFound, tryForm } = require("../../utils/httpError");
const { stringOrEmpty } = require("../../utils/validate");

const formFields = (body, fallbackIcon, fallbackColor) => ({
  name: stringOrEmpty(body.name),
  description: stringOrEmpty(body.description),
  selectedIcon: isCategoryIcon(body.icon) ? body.icon : fallbackIcon,
  selectedColor: isCategoryColor(body.color) ? body.color : fallbackColor,
  icons: CATEGORY_ICONS,
  colors: CATEGORY_COLORS,
  nameMaxLength: categoryService.MAX_CATEGORY_NAME_LENGTH,
  descriptionMaxLength: categoryService.MAX_DESCRIPTION_LENGTH,
});

const renderCategories = (res, status, error) => {
  res.status(status).render("admin/categories", {
    categories: categoryService.getCategoriesWithCounts(),
    error,
  });
};

const showCategories = (req, res) => {
  renderCategories(res, 200, null);
};

const showNewCategoryForm = (req, res) => {
  res.render("admin/new-category", {
    error: null,
    form: formFields({}, DEFAULT_ICON, categoryService.leastUsedColor()),
  });
};

const categoryInput = (body) => ({
  name: body.name,
  icon: body.icon,
  color: body.color,
  description: body.description,
});

const findCategory = (id) =>
  orNotFound(categoryService.getCategoryById(id), "Category not found.");

const handleAddCategory = (req, res) => {
  const body = req.body ?? {};
  const saved = tryForm(
    () => categoryService.createCategory(categoryInput(body)),
    (err) =>
      res.status(err.statusCode).render("admin/new-category", {
        error: err.message,
        form: formFields(body, DEFAULT_ICON, categoryService.leastUsedColor()),
      }),
  );
  if (saved) res.redirect(adminPaths.categories);
};

const showEditCategoryForm = (req, res) => {
  const category = findCategory(req.params.id);
  res.render("admin/edit-category", {
    category,
    error: null,
    form: formFields(
      { name: category.name, description: category.description },
      category.icon,
      category.color,
    ),
  });
};

const handleUpdateCategory = (req, res) => {
  const body = req.body ?? {};
  const saved = tryForm(
    () => categoryService.updateCategory(req.params.id, categoryInput(body)),
    (err) => {
      const category = findCategory(req.params.id);
      res.status(err.statusCode).render("admin/edit-category", {
        category,
        error: err.message,
        form: formFields(body, category.icon, category.color),
      });
    },
  );
  if (saved) res.redirect(adminPaths.categories);
};

const handleDeleteCategory = (req, res) => {
  const deleted = tryForm(
    () => categoryService.deleteCategory(req.params.id),
    (err) => renderCategories(res, err.statusCode, err.message),
  );
  if (deleted) res.redirect(adminPaths.categories);
};

module.exports = {
  showCategories,
  showNewCategoryForm,
  handleAddCategory,
  showEditCategoryForm,
  handleUpdateCategory,
  handleDeleteCategory,
};
