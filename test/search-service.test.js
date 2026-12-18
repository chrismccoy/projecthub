const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const search = require("../services/searchService");
const { markdownToText } = require("../utils/markdown");

const feature = (id, projectId, title, content = "") => ({
  id,
  projectId,
  title,
  content,
});
const names = (raw, opts = {}) =>
  search.searchProjects(raw, opts).items.map((p) => p.name);

beforeEach(() => {
  h.seedDb();
});

test("parseQuery trims, caps and splits", () => {
  assert.deepEqual(search.parseQuery("  Foo   Bar "), ["foo", "bar"]);
  assert.equal(search.parseQuery("a b c d e f g").length, 5);
  assert.equal(search.parseQuery("x".repeat(150))[0].length, 100);
  assert.deepEqual(search.parseQuery(undefined), []);
});

test("matches name, category, feature title and text", () => {
  h.seedDb({
    categories: [{ id: "k", name: "Gadgets", slug: "gadgets" }],
    projects: [
      { id: "a", name: "Alpha", slug: "alpha" },
      { id: "b", name: "Beta", slug: "beta", categoryId: "k" },
      { id: "c", name: "Gamma", slug: "gamma" },
      { id: "d", name: "Delta", slug: "delta" },
    ],
    features: [
      feature("f1", "a", "One"),
      feature("f2", "b", "Two"),
      feature("f3", "c", "Zebrafish"),
      feature("f4", "d", "Four", "contains quokka text"),
    ],
  });
  assert.deepEqual(names("alpha"), ["Alpha"]);
  assert.deepEqual(names("gadgets"), ["Beta"]);
  assert.deepEqual(names("zebrafish"), ["Gamma"]);
  assert.deepEqual(names("quokka"), ["Delta"]);
});

test("every word must match", () => {
  h.seedDb({
    categories: [
      { id: "t", name: "Tools", slug: "tools" },
      { id: "b", name: "Business", slug: "business" },
    ],
    projects: [
      { id: "a", name: "Invoice Maker", slug: "a", categoryId: "t" },
      { id: "b", name: "Invoice Maker", slug: "b", categoryId: "b" },
    ],
    features: [feature("f1", "a", "x"), feature("f2", "b", "x")],
  });
  const { items: projects } = search.searchProjects("invoice tools", {});
  assert.deepEqual(
    projects.map((p) => p.slug),
    ["a"],
  );
});

test("ranking", () => {
  h.seedDb({
    categories: [{ id: "k", name: "Inventory", slug: "inventory" }],
    projects: [
      { id: "a", name: "Text hit", slug: "a" },
      { id: "b", name: "Category hit", slug: "b", categoryId: "k" },
      { id: "c", name: "The Inv Box", slug: "c" },
      { id: "d", name: "Invoice", slug: "d" },
    ],
    features: [
      feature("f1", "a", "x", "about inv here"),
      feature("f2", "b", "x"),
      feature("f3", "c", "x"),
      feature("f4", "d", "x"),
    ],
  });
  assert.deepEqual(names("inv"), [
    "Invoice",
    "The Inv Box",
    "Category hit",
    "Text hit",
  ]);
});

test("wildcards match literally", () => {
  h.seedDb({
    projects: [
      { id: "a", name: "100% Free", slug: "a" },
      { id: "b", name: "1000 Things", slug: "b" },
      { id: "c", name: "snake_case", slug: "c" },
      { id: "d", name: "snakeXcase", slug: "d" },
      { id: "e", name: "back\\slash", slug: "e" },
    ],
    features: ["a", "b", "c", "d", "e"].map((id) => feature(`f${id}`, id, "x")),
  });
  assert.deepEqual(names("%"), ["100% Free"]);
  assert.deepEqual(names("_"), ["snake_case"]);
  assert.deepEqual(names("100%"), ["100% Free"]);
  assert.deepEqual(names("\\"), ["back\\slash"]);
});

test("drafts never appear", () => {
  h.seedDb({
    categories: [{ id: "k", name: "Hidden Cat", slug: "hidden-cat" }],
    projects: [
      { id: "d", name: "Secret Draft", slug: "secret-draft", categoryId: "k" },
    ],
  });
  assert.deepEqual(names("secret"), []);
  assert.equal(search.searchProjects("secret", {}).total, 0);
  assert.deepEqual(search.searchCategories("hidden", {}), {
    items: [],
    total: 0,
  });
  for (let i = 0; i < 50; i++) {
    assert.equal(search.randomTerm(), null);
    assert.equal(search.randomProjectSlug(), null);
  }
});

test("drafts never appear next to published projects", () => {
  h.seedDb({
    categories: [
      { id: "k", name: "Hidden Cat", slug: "hidden-cat" },
      { id: "p", name: "Public", slug: "public" },
    ],
    projects: [
      { id: "d", name: "Secret Draft", slug: "secret-draft", categoryId: "k" },
      { id: "a", name: "Visible Thing", slug: "visible", categoryId: "p" },
    ],
    features: [feature("f1", "a", "x")],
  });
  assert.deepEqual(names("secret"), []);
  assert.deepEqual(search.searchCategories("hidden", {}), {
    items: [],
    total: 0,
  });
  for (let i = 0; i < 50; i++) {
    const term = search.randomTerm();
    assert.ok(term !== "secret" && term !== "draft" && term !== "Hidden Cat");
    assert.equal(search.randomProjectSlug(), "visible");
  }
});

test("markdown targets do not match", () => {
  h.seedDb({
    projects: [{ id: "a", name: "Alpha", slug: "a" }],
    features: [
      feature(
        "f1",
        "a",
        "x",
        "![shot](/uploads/a.png) see [site](https://example.com)",
      ),
    ],
  });
  assert.deepEqual(names("png"), []);
  assert.deepEqual(names("example"), []);
  assert.deepEqual(names("https"), []);
  assert.deepEqual(names("see"), ["Alpha"]);
});

test("limit and total", () => {
  const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
  h.seedDb({
    projects: ids.map((id) => ({ id, name: `Match ${id}`, slug: id })),
    features: ids.map((id) => feature(`f${id}`, id, "x")),
  });
  const result = search.searchProjects("match", { limit: 8 });
  assert.equal(result.items.length, 8);
  assert.equal(result.total, 12);
});

test("project shape carries a validated category", () => {
  h.seedDb({
    categories: [
      { id: "k", name: "Tools", slug: "tools", icon: "nope", color: "nope" },
    ],
    projects: [
      {
        id: "a",
        name: "Alpha",
        slug: "alpha",
        categoryId: "k",
        featured: true,
      },
      { id: "b", name: "Alpine", slug: "alpine" },
    ],
    features: [feature("f1", "a", "x"), feature("f2", "b", "x")],
  });
  const { items: projects } = search.searchProjects("alp", {});
  const alpha = projects.find((p) => p.slug === "alpha");
  assert.equal(alpha.featured, true);
  assert.deepEqual(Object.keys(alpha.category), [
    "name",
    "slug",
    "icon",
    "color",
  ]);
  assert.equal(alpha.category.name, "Tools");
  assert.notEqual(alpha.category.icon, "nope");
  assert.notEqual(alpha.category.color, "nope");
  assert.equal(projects.find((p) => p.slug === "alpine").category, null);
});

test("searchCategories ranks, counts published only and honours limit", () => {
  h.seedDb({
    categories: [
      { id: "a", name: "Tools", slug: "tools" },
      { id: "b", name: "Hand Tools", slug: "hand-tools" },
      { id: "c", name: "Toolbox", slug: "toolbox" },
      { id: "d", name: "Empty Tools", slug: "empty-tools" },
    ],
    projects: [
      { id: "p1", name: "One", slug: "p1", categoryId: "a" },
      { id: "p2", name: "Two", slug: "p2", categoryId: "b" },
      { id: "p3", name: "Three", slug: "p3", categoryId: "b" },
      { id: "p4", name: "Four", slug: "p4", categoryId: "c" },
      { id: "p5", name: "Draft", slug: "p5", categoryId: "a" },
      { id: "p6", name: "Draft2", slug: "p6", categoryId: "d" },
    ],
    features: ["p1", "p2", "p3", "p4"].map((id) => feature(`f${id}`, id, "x")),
  });
  const { items: rows, total } = search.searchCategories("tool", {});
  assert.equal(total, 3);
  assert.deepEqual(
    rows.map((r) => [r.slug, r.count]),
    [
      ["toolbox", 1],
      ["tools", 1],
      ["hand-tools", 2],
    ],
  );
  assert.deepEqual(Object.keys(rows[0]), [
    "name",
    "slug",
    "icon",
    "color",
    "count",
  ]);
  const limited = search.searchCategories("tool", { limit: 2 });
  assert.equal(limited.items.length, 2);
  assert.equal(limited.total, 3);
  assert.deepEqual(search.searchCategories("", {}), { items: [], total: 0 });
});

test("randomTerm skips stop words and short words", () => {
  h.seedDb({
    projects: [{ id: "a", name: "The App For X", slug: "a" }],
    features: [feature("f1", "a", "x")],
  });
  assert.equal(search.randomTerm(), null);
});

test("randomTerm draws category names and unicode words", () => {
  h.seedDb({
    categories: [{ id: "k", name: "Games", slug: "games" }],
    projects: [
      { id: "a", name: "Café-Maker 3000", slug: "a", categoryId: "k" },
    ],
    features: [feature("f1", "a", "x")],
  });
  const seen = new Set();
  for (let i = 0; i < 200; i++) seen.add(search.randomTerm());
  assert.deepEqual([...seen].sort(), ["Café", "Games", "Maker"]);
});

test("markdownToText strips links, urls and markdown symbols", () => {
  assert.equal(
    markdownToText(
      "# Hi *there* ![a](/x.png) [b](https://e.com) http://z.io `c`",
    )
      .replace(/\s+/g, " ")
      .trim(),
    "Hi there a b c",
  );
});

test("non-ASCII case folds", () => {
  h.seedDb({
    categories: [{ id: "k", name: "Éditeurs", slug: "editeurs" }],
    projects: [{ id: "a", name: "École Maker", slug: "a", categoryId: "k" }],
    features: [feature("f1", "a", "x")],
  });
  assert.deepEqual(names("école"), ["École Maker"]);
  assert.deepEqual(names("École"), ["École Maker"]);
  assert.deepEqual(
    search.searchCategories("éditeurs", {}).items.map((c) => c.slug),
    ["editeurs"],
  );
  assert.deepEqual(
    search.searchCategories("ÉDITEURS", {}).items.map((c) => c.slug),
    ["editeurs"],
  );
});

test("every random term finds something", () => {
  h.seedDb({
    categories: [{ id: "k", name: "Éditeurs", slug: "editeurs" }],
    projects: [{ id: "a", name: "École Maker", slug: "a", categoryId: "k" }],
    features: [feature("f1", "a", "x")],
  });
  for (let i = 0; i < 30; i++) {
    const term = search.randomTerm();
    assert.ok(term);
    assert.ok(
      search.searchProjects(term).total + search.searchCategories(term).total >
        0,
    );
  }
});
