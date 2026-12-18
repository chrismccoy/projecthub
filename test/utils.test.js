const { test } = require("node:test");
const assert = require("node:assert/strict");
const { slugBase, nextFreeSlug } = require("../utils/slug");
const { formatDate } = require("../utils/dates");
const {
  CHANGELOG_TYPES,
  CHANGELOG_TYPE_NAMES,
  typeList,
  typeFromSlug,
  typeSlug,
} = require("../utils/changelogTypes");
const { parsePage, paginate, pageNumbers } = require("../utils/pagination");
const { publicPaths } = require("../utils/publicPaths");
const { openDatabase } = require("../database/open");

test('slugs drop accents and symbols and fall back to "project"', () => {
  assert.equal(slugBase("Café Déjà Vu!"), "cafe-deja-vu");
  assert.equal(slugBase("  --Hello   World--  "), "hello-world");
  assert.equal(slugBase("日本"), "project");
});

test("the next free slug counts up from 2", () => {
  assert.equal(nextFreeSlug("alpha", new Set()), "alpha");
  assert.equal(nextFreeSlug("alpha", new Set(["alpha", "alpha-2"])), "alpha-3");
});

test("dates are shown in UTC so the day never shifts", () => {
  assert.equal(formatDate("2026-11-20"), "November 20, 2026");
  assert.equal(formatDate("2026-11-20", "short"), "Nov 20, 2026");
});

test("changelog types have a style each and a readable list", () => {
  assert.deepEqual(CHANGELOG_TYPE_NAMES, ["New", "Improved", "Fixed"]);
  assert.equal(typeList, "New, Improved or Fixed");
  for (const name of CHANGELOG_TYPE_NAMES) {
    assert.ok(CHANGELOG_TYPES[name].pill && CHANGELOG_TYPES[name].icon, name);
  }
});

test("the database CHECK lists exactly the changelog types", () => {
  const db = openDatabase(":memory:");
  try {
    const { sql } = db
      .prepare("SELECT sql FROM sqlite_master WHERE name = 'changelogs'")
      .get();
    const listed = sql
      .match(/type IN \(([^)]*)\)/)[1]
      .split(",")
      .map((t) => t.trim().replace(/'/g, ""));
    assert.deepEqual(listed, [...CHANGELOG_TYPE_NAMES]);
  } finally {
    db.close();
  }
});

test("page numbers are strict whole numbers", () => {
  assert.equal(parsePage(undefined), 1);
  assert.equal(parsePage("2"), 2);
  for (const bad of [
    "0",
    "01",
    "1e3",
    "2.0",
    "-1",
    "abc",
    "99999999999999999999",
  ])
    assert.equal(parsePage(bad), null, bad);
});

test("paginate works out offsets and ranges", () => {
  assert.deepEqual(paginate(180, 2, 25), {
    page: 2,
    perPage: 25,
    total: 180,
    pageCount: 8,
    offset: 25,
    from: 26,
    to: 50,
    hasPrev: true,
    hasNext: true,
  });
  assert.equal(paginate(0, 1, 12).pageCount, 1);
  assert.deepEqual(paginate(0, 1, 12), {
    page: 1,
    perPage: 12,
    total: 0,
    pageCount: 1,
    offset: 0,
    from: 0,
    to: 0,
    hasPrev: false,
    hasNext: false,
  });
});

test("page number lists show the ends and the neighbours", () => {
  assert.deepEqual(pageNumbers(5, 10), [1, "gap", 4, 5, 6, "gap", 10]);
  assert.deepEqual(pageNumbers(4, 10), [1, 2, 3, 4, 5, "gap", 10]);
  assert.deepEqual(pageNumbers(7, 10), [1, "gap", 6, 7, 8, 9, 10]);
  assert.deepEqual(pageNumbers(1, 3), [1, 2, 3]);
  assert.deepEqual(pageNumbers(3, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pageNumbers(1, 1), [1]);
});

test("public addresses leave out page 1 and lowercase types", () => {
  assert.equal(publicPaths.home(), "/");
  assert.equal(publicPaths.home({ page: 1 }), "/");
  assert.equal(publicPaths.home({ page: 2 }), "/page/2");
  assert.equal(
    publicPaths.home({ category: "tools", page: 3 }),
    "/category/tools/page/3",
  );
  assert.equal(publicPaths.home({ category: "tools" }), "/category/tools");
  assert.equal(publicPaths.updates(), "/updates");
  assert.equal(publicPaths.updates({ page: 2 }), "/updates/page/2");
  assert.equal(
    publicPaths.updates({ category: "tools", type: "Fixed", page: 2 }),
    "/updates/category/tools/type/fixed/page/2",
  );
  assert.equal(publicPaths.project("my-app"), "/project/my-app");
  assert.equal(typeSlug("Fixed"), "fixed");
  assert.equal(typeFromSlug("fixed"), "Fixed");
  assert.equal(typeFromSlug("Fixed"), null);
  assert.equal(typeFromSlug("nope"), null);
});
