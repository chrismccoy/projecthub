const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const Database = require("better-sqlite3");
const h = require("./helpers");
const projectService = require("../services/projectService");
const { openDatabase } = require("../database/open");
const { SCHEMA_VERSION } = require("../database/migrations");
const {
  toProject,
  INSERT_PROJECT,
  projectParams,
} = require("../database/mappers");

const withTempDb = (fn) => {
  const file = path.join(
    h.tmpDir,
    `featured-${Math.random().toString(36).slice(2)}.sqlite`,
  );
  return fn(file);
};

test("a version 3 database upgrades to version 4 and its projects start not featured", () => {
  withTempDb((file) => {
    const raw = new Database(file);
    raw.exec(`
      CREATE TABLE categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        slug TEXT NOT NULL UNIQUE,
        icon TEXT NOT NULL DEFAULT 'folder',
        description TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT 'indigo'
      );
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        position INTEGER NOT NULL,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL
      );
    `);
    raw.pragma("user_version = 3");
    raw
      .prepare(
        "INSERT INTO projects (id, name, slug, position) VALUES (?, ?, ?, ?)",
      )
      .run("p1", "One", "one", 1);
    raw.close();
    const db = openDatabase(file);
    try {
      assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
      assert.deepEqual(toProject(db.prepare("SELECT * FROM projects").get()), {
        id: "p1",
        name: "One",
        slug: "one",
        categoryId: null,
        featured: false,
      });
      db.prepare(INSERT_PROJECT).run(
        projectParams(
          { id: "p2", name: "Two", slug: "two", featured: true },
          2,
        ),
      );
      assert.equal(
        toProject(db.prepare("SELECT * FROM projects WHERE id = ?").get("p2"))
          .featured,
        true,
      );
    } finally {
      db.close();
    }
  });
});

test("create saves featured from a checkbox value and defaults to not featured", () => {
  h.seedDb();
  assert.equal(projectService.createProject({ name: "Plain" }).featured, false);
  assert.equal(
    projectService.createProject({ name: "One", featured: "1" }).featured,
    true,
  );
  assert.equal(
    projectService.createProject({ name: "Two", featured: "on" }).featured,
    true,
  );
  assert.equal(
    projectService.createProject({ name: "Three", featured: "" }).featured,
    false,
  );
  assert.equal(
    projectService.createProject({ name: "Four", featured: "yes" }).featured,
    false,
  );
  assert.deepEqual(
    h.readData().projects.map((p) => p.featured),
    [false, true, true, false, false],
  );
});

test("update sets and clears featured and keeps it when featured is undefined", () => {
  h.seedDb({
    projects: [
      { id: "a", name: "Alpha", slug: "alpha", featured: true },
      { id: "b", name: "Beta", slug: "beta" },
    ],
  });
  assert.equal(
    projectService.updateProject("a", { name: "Alpha 2" }).featured,
    true,
  );
  assert.equal(
    projectService.updateProject("a", {
      name: "Alpha 3",
      categoryId: undefined,
      featured: undefined,
    }).featured,
    true,
  );
  assert.equal(
    projectService.updateProject("a", { name: "Alpha 4", featured: "" })
      .featured,
    false,
  );
  assert.equal(
    projectService.updateProject("b", { name: "Beta 2", featured: "on" })
      .featured,
    true,
  );
  assert.equal(
    projectService.updateProject("b", { name: "Beta 3", featured: "1" })
      .featured,
    true,
  );
  assert.deepEqual(
    h.readData().projects.map((p) => p.featured),
    [false, true],
  );
});

test("a full reorder keeps every featured flag", () => {
  h.seedDb({
    projects: [
      { id: "a", name: "A", slug: "a", featured: true },
      { id: "b", name: "B", slug: "b" },
      { id: "c", name: "C", slug: "c", featured: true },
    ],
  });
  projectService.reorderProjects(["c", "b", "a"]);
  assert.deepEqual(
    h.readData().projects.map((p) => [p.id, p.featured]),
    [
      ["c", true],
      ["b", false],
      ["a", true],
    ],
  );
});

const positions = () =>
  Object.fromEntries(
    require("../database/connection")
      .statement("SELECT id, position FROM projects")
      .all()
      .map((r) => [r.id, r.position]),
  );

test("a featured reorder swaps only the featured slots", () => {
  h.seedDb({
    projects: [
      { id: "a", name: "A", slug: "a" },
      { id: "f1", name: "F1", slug: "f1", featured: true },
      { id: "x", name: "X", slug: "x" },
      { id: "b", name: "B", slug: "b" },
      { id: "f2", name: "F2", slug: "f2", featured: true },
      { id: "c", name: "C", slug: "c" },
    ],
  });
  assert.deepEqual(positions(), { a: 1, f1: 2, x: 3, b: 4, f2: 5, c: 6 });
  projectService.reorderProjects(["f2", "f1"], { featuredOnly: true });
  assert.deepEqual(positions(), { a: 1, f2: 2, x: 3, b: 4, f1: 5, c: 6 });
  projectService.reorderProjects(["f1", "f2"], { featuredOnly: true });
  assert.deepEqual(positions(), { a: 1, f1: 2, x: 3, b: 4, f2: 5, c: 6 });
});

test("a featured reorder refuses missing, extra, repeated and non-featured ids and changes nothing", () => {
  h.seedDb({
    projects: [
      { id: "f1", name: "F1", slug: "f1", featured: true },
      { id: "x", name: "X", slug: "x" },
      { id: "f2", name: "F2", slug: "f2", featured: true },
    ],
  });
  const before = positions();
  for (const ids of [
    ["f1"],
    [],
    ["f1", "f2", "x"],
    ["f1", "f1"],
    ["f1", "x"],
    ["f1", "f2", "zzz"],
    undefined,
    "f1,f2",
  ]) {
    assert.throws(
      () => projectService.reorderProjects(ids, { featuredOnly: true }),
      {
        statusCode: 400,
        message: "The order must list every featured project exactly once.",
      },
    );
    assert.deepEqual(positions(), before);
  }
});

test("the order list and the dashboard page can be limited to featured projects", () => {
  h.seedDb({
    categories: [{ id: "k", name: "Tools", slug: "tools" }],
    projects: [
      { id: "a", name: "A", slug: "a" },
      { id: "f1", name: "F1", slug: "f1", featured: true, categoryId: "k" },
      { id: "b", name: "B", slug: "b" },
      { id: "f2", name: "F2", slug: "f2", featured: true },
    ],
  });
  assert.deepEqual(projectService.getProjectOrder(), [
    { id: "a", name: "A", category: null, featured: false },
    { id: "f1", name: "F1", category: "Tools", featured: true },
    { id: "b", name: "B", category: null, featured: false },
    { id: "f2", name: "F2", category: null, featured: true },
  ]);
  assert.deepEqual(
    projectService.getProjectOrder({ featuredOnly: true }).map((p) => p.id),
    ["f1", "f2"],
  );
  const all = projectService.getProjectsPage({ limit: 10, offset: 0 });
  assert.equal(all.total, 4);
  assert.equal(all.allTotal, 4);
  const only = projectService.getProjectsPage({
    limit: 1,
    offset: 1,
    featuredOnly: true,
  });
  assert.equal(only.total, 2);
  assert.equal(only.allTotal, 4);
  assert.deepEqual(
    only.items.map((p) => p.id),
    ["f2"],
  );
  assert.equal(projectService.countProjects(), 4);
  assert.equal(projectService.countProjects({ featuredOnly: true }), 2);
});

test("published pages split pinned projects from the paged list", () => {
  h.seedDb({
    categories: [{ id: "k", name: "Tools", slug: "tools" }],
    projects: [
      { id: "a", name: "A", slug: "a", categoryId: "k" },
      { id: "f1", name: "F1", slug: "f1", featured: true, categoryId: "k" },
      { id: "b", name: "B", slug: "b" },
      { id: "f2", name: "F2", slug: "f2", featured: true },
      { id: "hidden", name: "Hidden", slug: "hidden", featured: true },
    ],
    changelogs: ["a", "f1", "b", "f2"].map((id) => ({
      id: `c-${id}`,
      projectId: id,
      date: "2026-01-01",
    })),
  });
  const all = projectService.getPublishedProjectsPage({ limit: 1, offset: 1 });
  assert.deepEqual(
    all.featured.map((p) => p.id),
    ["f1", "f2"],
  );
  assert.equal(all.total, 2);
  assert.equal(all.publishedTotal, 4);
  assert.deepEqual(
    all.items.map((p) => p.id),
    ["b"],
  );
  const tools = projectService.getPublishedProjectsPage({
    categoryId: "k",
    limit: 5,
    offset: 0,
  });
  assert.deepEqual(
    tools.featured.map((p) => p.id),
    ["f1"],
  );
  assert.deepEqual(
    tools.items.map((p) => p.id),
    ["a"],
  );
  assert.equal(tools.publishedTotal, 2);
});
