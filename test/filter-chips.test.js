const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const h = require("./helpers");
const { statement } = require("../database/connection");

let app;
before(async () => {
  app = await h.startApp();
});
after(async () => {
  await app.close();
});

const seed = () =>
  h.seedDb({
    categories: [
      { id: "c1", name: "Tools", slug: "tools", icon: "screwdriver-wrench" },
      { id: "c2", name: "Games", slug: "games", icon: "gamepad" },
    ],
    projects: [
      { id: "p1", name: "Alpha", slug: "alpha", categoryId: "c1" },
      { id: "p2", name: "Beta", slug: "beta", categoryId: "c2" },
    ],
    features: [
      { id: "f1", projectId: "p1", title: "One" },
      { id: "f2", projectId: "p2", title: "Two" },
    ],
    changelogs: [
      { id: "l1", projectId: "p1", version: "1.0", type: "New", title: "A" },
      { id: "l2", projectId: "p2", version: "1.0", type: "Fixed", title: "B" },
    ],
  });

const chipRows = (html) => [
  ...html.matchAll(
    /<nav class="filter-chips" aria-label="([^"]*)">([\s\S]*?)<\/nav>/g,
  ),
];
const chip = (row, label) =>
  row.match(
    new RegExp(
      `<a [^>]*class="filter-chip[^"]*"[^>]*>(?:<i [^>]*></i>)?${label}</a>`,
    ),
  )[0];

test("home chips show each category icon and the All chip its own", async () => {
  seed();
  const { text } = await new h.Client(app.base).get("/");
  const [row] = chipRows(text);
  assert.match(
    chip(row[2], "All"),
    /<i class="fa-solid fa-border-all mr-1\.5 text-xs" aria-hidden="true"><\/i>All</,
  );
  assert.match(
    chip(row[2], "Tools"),
    /<i class="fa-solid fa-screwdriver-wrench mr-1\.5 text-xs" aria-hidden="true"><\/i>Tools</,
  );
  assert.match(
    chip(row[2], "Games"),
    /<i class="fa-solid fa-gamepad mr-1\.5 text-xs" aria-hidden="true"><\/i>Games</,
  );
});

test("category page chips show icons too", async () => {
  seed();
  const { text } = await new h.Client(app.base).get("/category/tools");
  const [row] = chipRows(text);
  assert.match(chip(row[2], "Games"), /fa-solid fa-gamepad/);
  assert.match(chip(row[2], "All"), /fa-solid fa-border-all/);
});

test("updates category chips show icons and the type chips have none", async () => {
  seed();
  const { text } = await new h.Client(app.base).get("/updates");
  const rows = chipRows(text);
  const category = rows.find((r) => r[1] === "Filter by category");
  const type = rows.find((r) => r[1] === "Filter by type");
  assert.match(chip(category[2], "All"), /fa-border-all/);
  assert.match(chip(category[2], "Tools"), /fa-screwdriver-wrench/);
  assert.match(chip(category[2], "Games"), /fa-gamepad/);
  assert.doesNotMatch(type[2], /<i /);
  assert.match(type[2], /New/);
});

test("a hostile stored icon falls back to the folder icon", async () => {
  seed();
  statement("UPDATE categories SET icon = ? WHERE id = ?").run(
    'x" onmouseover="alert(1)',
    "c1",
  );
  for (const url of ["/", "/updates"]) {
    const { text } = await new h.Client(app.base).get(url);
    const [row] = chipRows(text);
    assert.match(
      chip(row[2], "Tools"),
      /<i class="fa-solid fa-folder mr-1\.5 text-xs" aria-hidden="true"><\/i>Tools</,
      url,
    );
    assert.doesNotMatch(text, /onmouseover/, url);
  }
});

test("admin All and Featured chips have no icon", async () => {
  seed();
  const client = new h.Client(app.base);
  await h.login(client);
  const { text } = await client.get("/admin/projects");
  const [row] = chipRows(text);
  assert.doesNotMatch(row[2], /<i /);
});

test("compiled chip, pill and featured badge rules have no full round radius", () => {
  const css = fs.readFileSync(
    path.join(__dirname, "..", "public", "css", "app.css"),
    "utf8",
  );
  for (const selector of [".filter-chip", ".pill", ".badge-featured"]) {
    const rules =
      css.match(
        new RegExp(`(?:^|\\})\\${selector}(?![\\w-])[^{]*\\{[^}]*\\}`, "g"),
      ) || [];
    assert.ok(rules.length > 0, selector);
    for (const rule of rules)
      assert.doesNotMatch(rule, /9999px/, `${selector}: ${rule}`);
  }
});
