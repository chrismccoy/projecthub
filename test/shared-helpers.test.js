const { test } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");

const { isFormError, tryForm, createHttpError } = require("../utils/httpError");
const { requiredText, pickAllowed } = require("../utils/validate");
const { isPublished } = require("../utils/publishedSql");
const { isIsoDay } = require("../utils/dates");
const {
  offsetOf,
  pageOf,
  pageParam,
  paginate,
} = require("../utils/pagination");
const { projectTint } = require("../utils/projectTint");
const { CATEGORY_COLORS } = require("../utils/categoryIcons");
const { featureMedia } = require("../utils/fileUtils");
const { wantsJson } = require("../utils/wantsJson");
const { limitsOf } = require("../config/settingsSchema");

test("limitsOf reads the bounds of a number setting", () => {
  assert.deepEqual(limitsOf("MORE_PROJECTS"), { min: 0, max: 12 });
  assert.deepEqual(limitsOf("PER_PAGE"), { min: 1, max: 100 });
  assert.deepEqual(limitsOf("ADMIN_PER_PAGE"), { min: 1, max: 200 });
});

test("isFormError is true only for 400 and 409", () => {
  assert.equal(isFormError(createHttpError(400, "x")), true);
  assert.equal(isFormError(createHttpError(409, "x")), true);
  assert.equal(isFormError(createHttpError(404, "x")), false);
  assert.equal(isFormError(new Error("x")), false);
  assert.equal(isFormError(undefined), false);
});

test("tryForm reports success, hands form errors over and rethrows the rest", () => {
  const seen = [];
  assert.equal(
    tryForm(
      () => seen.push("ran"),
      () => seen.push("handled"),
    ),
    true,
  );
  assert.deepEqual(seen, ["ran"]);
  const bad = createHttpError(409, "Taken.");
  assert.equal(
    tryForm(
      () => {
        throw bad;
      },
      (err) => seen.push(err),
    ),
    false,
  );
  assert.equal(seen[1], bad);
  const missing = createHttpError(404, "Gone.");
  assert.throws(
    () =>
      tryForm(
        () => {
          throw missing;
        },
        () => seen.push("no"),
      ),
    missing,
  );
  assert.equal(seen.length, 2);
});

test("requiredText trims and checks presence and length with the given label", () => {
  assert.equal(requiredText("  Tools  ", "Category name", 10), "Tools");
  assert.equal(requiredText("x".repeat(10), "Category name", 10).length, 10);
  for (const value of [undefined, null, 5, "", "   "]) {
    assert.throws(() => requiredText(value, "Project name", 10), {
      statusCode: 400,
      message: "Project name is required.",
    });
  }
  assert.throws(() => requiredText("x".repeat(11), "Project name", 10), {
    statusCode: 400,
    message: "Project name must be at most 10 characters.",
  });
});

test("pickAllowed falls back on blank and refuses values outside the list", () => {
  const allowed = (value) => value === "a";
  for (const blank of [undefined, null, ""])
    assert.equal(pickAllowed(blank, "fb", allowed, "No."), "fb");
  assert.equal(pickAllowed("a", "fb", allowed, "No."), "a");
  assert.throws(() => pickAllowed("b", "fb", allowed, "No."), {
    statusCode: 400,
    message: "No.",
  });
});

test("isPublished builds the same condition for any project alias", () => {
  const { statement } = require("../database/connection");
  h.seedDb({
    projects: [
      { id: "a", name: "A", slug: "a" },
      { id: "b", name: "B", slug: "b" },
      { id: "c", name: "C", slug: "c" },
    ],
    features: [{ id: "f", projectId: "a", title: "T", screenshots: [] }],
    changelogs: [{ id: "l", projectId: "c", date: "2025-01-01" }],
  });
  assert.match(isPublished("q"), /= q\.id/);
  const ids = statement(
    `SELECT q.id FROM projects q WHERE ${isPublished("q")} ORDER BY q.id`,
  )
    .all()
    .map((r) => r.id);
  assert.deepEqual(ids, ["a", "c"]);
  h.seedDb();
});

test("isIsoDay accepts only real YYYY-MM-DD days", () => {
  for (const day of ["2025-01-01", "2024-02-29", "1999-12-31"])
    assert.equal(isIsoDay(day), true, day);
  for (const day of [
    "2025-02-30",
    "2023-02-29",
    "2025-1-01",
    "2025-01-01T00:00",
    " 2025-01-01",
    "",
    null,
    20250101,
  ]) {
    assert.equal(isIsoDay(day), false, String(day));
  }
});

test("pageOf fetches one page and returns null past the last page", () => {
  const calls = [];
  const fetch = (range) => {
    calls.push(range);
    return { items: ["x"], total: 25, extra: "kept" };
  };
  const second = pageOf(fetch, 2, 10);
  assert.deepEqual(calls[0], { limit: 10, offset: 10 });
  assert.deepEqual(second.items, ["x"]);
  assert.equal(second.extra, "kept");
  assert.deepEqual(second.pagination, paginate(25, 2, 10));
  assert.equal(pageOf(fetch, 4, 10), null);
  assert.equal(
    pageOf(() => ({ items: [], total: 0 }), 1, 10).pagination.pageCount,
    1,
  );
  assert.equal(offsetOf(3, 12), 24);
});

test("pageParam parses the page and spots a redundant page 1", () => {
  assert.deepEqual(pageParam({ params: {} }), {
    page: 1,
    isFirstPageAlias: false,
  });
  assert.deepEqual(pageParam({ params: { page: "1" } }), {
    page: 1,
    isFirstPageAlias: true,
  });
  assert.deepEqual(pageParam({ params: { page: "3" } }), {
    page: 3,
    isFirstPageAlias: false,
  });
  assert.deepEqual(pageParam({ params: { page: "01" } }), {
    page: null,
    isFirstPageAlias: false,
  });
});

test("project tints are the category colour classes", () => {
  const classes = CATEGORY_COLORS.map((color) => color.classes);
  const seen = new Set();
  for (let i = 0; i < 200; i++) seen.add(projectTint(`key-${i}`));
  assert.deepEqual([...seen].sort(), [...classes].sort());
});

test("featureMedia collects screenshots and local videos only", () => {
  assert.deepEqual(
    featureMedia([
      {
        screenshots: ["/uploads/screenshots/a.png"],
        videoUrl: "/uploads/videos/v.mp4",
      },
      {
        screenshots: null,
        videoUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ",
      },
      { videoUrl: null },
    ]),
    {
      screenshots: ["/uploads/screenshots/a.png"],
      videos: ["/uploads/videos/v.mp4"],
    },
  );
});

test("wantsJson follows what the request prefers", () => {
  assert.equal(wantsJson({ accepts: () => "json" }), true);
  assert.equal(wantsJson({ accepts: () => "html" }), false);
  assert.equal(wantsJson({ accepts: () => false }), false);
});
