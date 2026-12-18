const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");

const categoryService = require("../services/categoryService");
const projectService = require("../services/projectService");

beforeEach(() => {
  h.seedDb();
});

test("creates, renames and deletes categories with unique slugs", () => {
  const tools = categoryService.createCategory({ name: "  Tools  " });
  assert.deepEqual(tools, {
    id: tools.id,
    name: "Tools",
    slug: "tools",
    icon: "folder",
    description: "",
    color: "indigo",
  });
  assert.equal(categoryService.createCategory({ name: "C++" }).slug, "c");
  assert.equal(categoryService.createCategory({ name: "C#" }).slug, "c-2");
  assert.equal(
    categoryService.createCategory({ name: "!!!" }).slug,
    "category",
  );
  assert.equal(
    categoryService.updateCategory(tools.id, { name: "Dev Tools" }).slug,
    "dev-tools",
  );
  assert.equal(
    categoryService.updateCategory(tools.id, { name: "dev tools" }).slug,
    "dev-tools",
  );
  assert.throws(
    () => categoryService.updateCategory("missing", { name: "Nope" }),
    {
      statusCode: 404,
      message: "Category not found.",
    },
  );
  assert.deepEqual(categoryService.deleteCategory(tools.id).name, "dev tools");
  assert.equal(categoryService.getCategoryById(tools.id), null);
  assert.throws(() => categoryService.deleteCategory(tools.id), {
    statusCode: 404,
    message: "Category not found.",
  });
});

test("categories are listed by name ignoring case and found by id and slug", () => {
  const b = categoryService.createCategory({ name: "beta" });
  const a = categoryService.createCategory({ name: "Alpha" });
  const c = categoryService.createCategory({ name: "Gamma" });
  assert.deepEqual(
    categoryService.getAllCategories().map((x) => x.name),
    ["Alpha", "beta", "Gamma"],
  );
  assert.deepEqual(categoryService.getCategoryBySlug("alpha"), a);
  assert.equal(categoryService.getCategoryBySlug("nope"), null);
  assert.equal(categoryService.categoryExists(b.id), true);
  assert.equal(categoryService.categoryExists(c.id), true);
  assert.equal(categoryService.categoryExists("nope"), false);
  assert.equal(categoryService.categoryExists(undefined), false);
});

test("category names are checked", () => {
  const tools = categoryService.createCategory({ name: "Tools" });
  const media = categoryService.createCategory({ name: "Media" });
  assert.throws(() => categoryService.createCategory({ name: "tools" }), {
    statusCode: 409,
    message: "A category with this name already exists.",
  });
  assert.throws(() => categoryService.createCategory({ name: "   " }), {
    statusCode: 400,
    message: "Category name is required.",
  });
  assert.throws(() => categoryService.createCategory({ name: undefined }), {
    statusCode: 400,
  });
  assert.throws(
    () => categoryService.createCategory({ name: "x".repeat(101) }),
    {
      statusCode: 400,
      message: "Category name must be at most 100 characters.",
    },
  );
  assert.equal(
    categoryService.createCategory({ name: "x".repeat(100) }).name.length,
    100,
  );
  assert.throws(
    () => categoryService.updateCategory(media.id, { name: "TOOLS" }),
    { statusCode: 409 },
  );
  assert.equal(
    categoryService.updateCategory(tools.id, { name: "TOOLS" }).name,
    "TOOLS",
  );
  assert.equal(categoryService.getAllCategories().length, 3);
});

test("projects take, keep and clear a category; unknown ids are refused", () => {
  const tools = categoryService.createCategory({ name: "Tools" });
  const project = projectService.createProject({
    name: "Alpha",
    categoryId: tools.id,
  });
  assert.equal(project.categoryId, tools.id);
  assert.equal(
    projectService.createProject({ name: "Plain" }).categoryId,
    null,
  );
  assert.equal(
    projectService.createProject({ name: "Empty", categoryId: "" }).categoryId,
    null,
  );
  assert.equal(
    projectService.updateProject(project.id, { name: "Alpha 2" }).categoryId,
    tools.id,
  );
  assert.equal(
    projectService.updateProject(project.id, {
      name: "Alpha 2",
      categoryId: "",
    }).categoryId,
    null,
  );
  assert.equal(
    projectService.updateProject(project.id, {
      name: "Alpha 3",
      categoryId: tools.id,
    }).categoryId,
    tools.id,
  );
  assert.throws(
    () => projectService.createProject({ name: "Beta", categoryId: "nope" }),
    {
      statusCode: 400,
      message: "Unknown category.",
    },
  );
  assert.throws(
    () =>
      projectService.updateProject(project.id, {
        name: "Alpha 3",
        categoryId: "nope",
      }),
    {
      statusCode: 400,
      message: "Unknown category.",
    },
  );
  assert.equal(projectService.getProjectById(project.id).categoryId, tools.id);
  assert.throws(
    () =>
      projectService.updateProject("missing", {
        name: "X",
        categoryId: "nope",
      }),
    {
      statusCode: 404,
      message: "Project not found.",
    },
  );
});

test("a category with projects cannot be deleted", () => {
  const tools = categoryService.createCategory({ name: "Tools" });
  const project = projectService.createProject({
    name: "Alpha",
    categoryId: tools.id,
  });
  assert.throws(() => categoryService.deleteCategory(tools.id), {
    statusCode: 409,
    message: "Move its projects to another category before deleting it.",
  });
  assert.equal(categoryService.getCategoryById(tools.id).name, "Tools");
  assert.equal(projectService.getProjectById(project.id).categoryId, tools.id);
  projectService.updateProject(project.id, { name: "Alpha", categoryId: "" });
  assert.equal(categoryService.deleteCategory(tools.id).name, "Tools");
});

test("categories with counts include every project of each category", () => {
  const tools = categoryService.createCategory({ name: "Tools" });
  const empty = categoryService.createCategory({ name: "Empty" });
  projectService.createProject({ name: "A", categoryId: tools.id });
  projectService.createProject({ name: "B", categoryId: tools.id });
  assert.deepEqual(
    categoryService
      .getCategoriesWithCounts()
      .map((c) => [c.name, c.projectCount]),
    [
      ["Empty", 0],
      ["Tools", 2],
    ],
  );
  assert.equal(empty.name, "Empty");
});

test("category lists for the public filters only include categories in use", () => {
  h.seedDb({
    categories: [
      { id: "c-tools", name: "Tools", slug: "tools" },
      { id: "c-media", name: "Media", slug: "media" },
      { id: "c-empty", name: "Empty", slug: "empty" },
    ],
    projects: [
      { id: "p-tools", name: "T", slug: "t", categoryId: "c-tools" },
      { id: "p-media", name: "M", slug: "m", categoryId: "c-media" },
      { id: "p-empty", name: "E", slug: "e", categoryId: "c-empty" },
    ],
    features: [{ id: "f-media", projectId: "p-media", title: "Media feature" }],
    changelogs: [{ id: "l-tools", projectId: "p-tools", title: "Release" }],
  });
  assert.deepEqual(
    categoryService.getCategoriesWithProjects().map((c) => c.name),
    ["Media", "Tools"],
  );
  assert.deepEqual(
    categoryService.getCategoriesWithChangelogs().map((c) => c.name),
    ["Tools"],
  );
});

test("icon and description are saved, trimmed and defaulted", () => {
  const plain = categoryService.createCategory({ name: "Plain" });
  assert.equal(plain.icon, "folder");
  assert.equal(plain.description, "");
  const tools = categoryService.createCategory({
    name: "Tools",
    icon: "code",
    description: "  Handy tools.  ",
  });
  assert.equal(tools.icon, "code");
  assert.equal(tools.description, "Handy tools.");
  assert.equal(
    categoryService.getCategoryById(tools.id).description,
    "Handy tools.",
  );
  const blankIcon = categoryService.createCategory({
    name: "Blank",
    icon: "",
    description: undefined,
  });
  assert.equal(blankIcon.icon, "folder");
  const updated = categoryService.updateCategory(tools.id, {
    name: "Tools",
    icon: "rocket",
    description: "Faster.",
  });
  assert.equal(updated.icon, "rocket");
  assert.equal(updated.description, "Faster.");
  assert.equal(categoryService.getCategoryById(tools.id).icon, "rocket");
  const cleared = categoryService.updateCategory(tools.id, {
    name: "Tools",
    icon: "rocket",
    description: "   ",
  });
  assert.equal(cleared.description, "");
  const renamed = categoryService.updateCategory(tools.id, {
    name: "Utilities",
  });
  assert.equal(renamed.icon, "rocket");
  assert.equal(renamed.slug, "utilities");
  assert.equal(
    categoryService.getCategoriesWithCounts().find((c) => c.id === tools.id)
      .icon,
    "rocket",
  );
  assert.equal(
    categoryService.createCategory({
      name: "Max",
      description: "x".repeat(300),
    }).description.length,
    300,
  );
});

test("an icon outside the list and a long description are refused with 400", () => {
  const tools = categoryService.createCategory({ name: "Tools" });
  for (const icon of ["nope", "code fa-spin", "../x", 42, {}]) {
    assert.throws(
      () => categoryService.createCategory({ name: "Bad", icon }),
      (err) =>
        err.statusCode === 400 &&
        err.message === "Choose an icon from the list.",
    );
    assert.throws(
      () => categoryService.updateCategory(tools.id, { name: "Tools", icon }),
      (err) =>
        err.statusCode === 400 &&
        err.message === "Choose an icon from the list.",
    );
  }
  const long = "x".repeat(301);
  assert.throws(
    () => categoryService.createCategory({ name: "Bad", description: long }),
    (err) =>
      err.statusCode === 400 &&
      err.message === "Description can be up to 300 characters.",
  );
  assert.throws(
    () =>
      categoryService.updateCategory(tools.id, {
        name: "Tools",
        description: long,
      }),
    (err) =>
      err.statusCode === 400 &&
      err.message === "Description can be up to 300 characters.",
  );
  assert.throws(
    () => categoryService.createCategory({ name: "Bad", description: 5 }),
    (err) => err.statusCode === 400,
  );
  assert.equal(categoryService.getAllCategories().length, 1);
});

test("a color outside the list is refused and a new category gets the least used color", () => {
  const tools = categoryService.createCategory({
    name: "Tools",
    color: "rose",
  });
  assert.equal(tools.color, "rose");
  assert.equal(categoryService.getCategoryById(tools.id).color, "rose");
  for (const color of ["pink", "rose bg-red-500", 42, {}]) {
    assert.throws(
      () => categoryService.createCategory({ name: "Bad", color }),
      (err) =>
        err.statusCode === 400 &&
        err.message === "Choose a color from the list.",
    );
    assert.throws(
      () => categoryService.updateCategory(tools.id, { name: "Tools", color }),
      (err) =>
        err.statusCode === 400 &&
        err.message === "Choose a color from the list.",
    );
  }
  assert.equal(
    categoryService.updateCategory(tools.id, { name: "Tools", color: "sky" })
      .color,
    "sky",
  );
  assert.equal(
    categoryService.updateCategory(tools.id, { name: "Tools2" }).color,
    "sky",
  );
  h.seedDb();
  const picked = [];
  for (let i = 0; i < 7; i++)
    picked.push(categoryService.createCategory({ name: `C${i}` }).color);
  assert.deepEqual(picked, [
    "indigo",
    "sky",
    "emerald",
    "amber",
    "rose",
    "violet",
    "indigo",
  ]);
  categoryService.createCategory({ name: "Fixed", color: "violet" });
  assert.equal(categoryService.createCategory({ name: "Next" }).color, "sky");
  assert.equal(
    categoryService.getCategoriesWithCounts()[0].color.length > 0,
    true,
  );
});
