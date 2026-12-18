const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");

let app;
let client;
before(async () => {
  app = await h.startApp();
});
after(async () => {
  await app.close();
});
beforeEach(() => {
  h.seedDb({
    categories: [{ id: "c1", name: "Tools", slug: "tools" }],
    projects: [{ id: "p1", name: "Alpha", slug: "alpha" }],
  });
  client = new h.Client(app.base);
});

const hooks = (html) => {
  assert.match(html, /<table class="data-table data-table-stack">/);
  assert.match(html, /<div class="row-actions default-actions">/);
  assert.match(html, /<div class="row-confirm confirm-actions hidden">/);
  assert.match(html, /<td class="row-actions-cell">/);
  assert.match(html, /data-action="ask-delete"/);
  assert.match(html, /data-action="cancel-delete"/);
  assert.doesNotMatch(html, /Delete (this|the) /);
  assert.match(html, /aria-label="Yes, delete [^"]+"/);
};

test("projects table carries the stacked-row class hooks", async () => {
  await h.login(client);
  const page = await client.get("/admin/projects");
  assert.equal(page.status, 200);
  hooks(page.text);
  assert.match(
    page.text,
    /<div class="row-actions default-actions">\s*<a [^>]*row-action-half[^>]*>[\s\S]*?Features/,
  );
  assert.equal((page.text.match(/row-action-half/g) || []).length, 2);
  assert.equal((page.text.match(/row-action-third/g) || []).length, 3);
});

test("categories table carries the stacked-row class hooks", async () => {
  await h.login(client);
  const page = await client.get("/admin/categories/manage");
  assert.equal(page.status, 200);
  hooks(page.text);
  assert.equal((page.text.match(/row-action-half/g) || []).length, 2);
  assert.equal((page.text.match(/row-action-third/g) || []).length, 0);
});

test("feature and changelog delete confirms have no question text and name the item", async () => {
  h.seedDb({
    projects: [{ id: "p1", name: "Alpha", slug: "alpha" }],
    features: [{ id: "f1", projectId: "p1", title: "Big Feature" }],
    changelogs: [
      {
        id: "l1",
        projectId: "p1",
        version: "1.0.0",
        title: "First Release",
        type: "New",
        date: "2026-01-01",
      },
    ],
  });
  await h.login(client);
  const features = await client.get("/admin/features/manage/p1");
  assert.equal(features.status, 200);
  assert.doesNotMatch(features.text, /Delete the feature list\?/);
  assert.match(features.text, /aria-label="Yes, delete Big Feature"/);
  const logs = await client.get("/admin/changelogs/manage/p1");
  assert.equal(logs.status, 200);
  assert.doesNotMatch(logs.text, /Delete this entry\?/);
  assert.match(logs.text, /aria-label="Yes, delete First Release"/);
});

test("compiled css has no rewritten :not(.data-table-stack selector", () => {
  const css = require("node:fs").readFileSync(
    require("node:path").join(__dirname, "..", "public", "css", "app.css"),
    "utf8",
  );
  assert.equal(css.includes(":not(.data-table-stack"), false);
});
