const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { cssRule } = require("./support/css");
const { statement } = require("../database/connection");
const settingsService = require("../services/settingsService");

let app;
let client;
let csrf;

before(async () => {
  process.env.ADMIN_PER_PAGE = "2";
  app = await h.startApp();
});
after(async () => {
  await app.close();
});
beforeEach(async () => {
  h.seedDb({
    projects: [
      { id: "a", name: "Alpha", slug: "alpha" },
      { id: "f1", name: "Fone", slug: "fone", featured: true },
      { id: "f2", name: "Ftwo", slug: "ftwo", featured: true },
      { id: "f3", name: "Fthree", slug: "fthree", featured: true },
      { id: "f4", name: "Ffour", slug: "ffour", featured: true },
      { id: "f5", name: "Ffive", slug: "ffive", featured: true },
    ],
  });
  client = new h.Client(app.base);
  csrf = await h.login(client);
});

test("seedDb clears the settings table", () => {
  statement("INSERT INTO settings (key, value) VALUES (?, ?)").run(
    "APP_NAME",
    "Leftover",
  );
  h.seedDb({});
  assert.equal(statement("SELECT COUNT(*) AS n FROM settings").get().n, 0);
});

test("a long site name renders a truncating, shrinkable brand on public and admin pages", async () => {
  const name = "My Awesome Project Collection";
  await client.post("/admin/settings", {
    form: { _csrf: csrf, APP_NAME: name },
  });
  for (const url of ["/", "/admin/projects"]) {
    const res = await client.get(url);
    const link = res.text.match(/<a href="[^"]*" class="brand-link[^>]*>/);
    assert.ok(link, url);
    assert.match(cssRule("brand-link"), /min-width:0/);
    assert.ok(link[0].includes(`title="${name}"`));
    assert.ok(res.text.includes(`<span class="truncate">${name}</span>`), url);
  }
  await client.post("/admin/settings", { form: { _csrf: csrf, APP_NAME: "" } });
});

test("the edit form and delete form on the Featured view carry the Featured address", async () => {
  const page = await client.get("/admin/projects/featured/page/2");
  assert.match(
    page.text,
    /href="\/admin\/projects\/edit\/f3\?from=%2Fadmin%2Fprojects%2Ffeatured%2Fpage%2F2"/,
  );
  assert.match(
    page.text,
    /name="from" value="\/admin\/projects\/featured\/page\/2"/,
  );
  const edit = await client.get(
    "/admin/projects/edit/f3?from=%2Fadmin%2Fprojects%2Ffeatured%2Fpage%2F2",
  );
  assert.match(
    edit.text,
    /name="from" value="\/admin\/projects\/featured\/page\/2"/,
  );
  const evil = await client.get(
    "/admin/projects/edit/f3?from=https%3A%2F%2Fevil.example",
  );
  assert.doesNotMatch(evil.text, /name="from"/);
});

test("editing from the Featured view returns to the Featured page holding the project", async () => {
  const res = await client.post("/admin/projects/edit/f3", {
    form: {
      _csrf: csrf,
      name: "Fthree",
      featured: "1",
      from: "/admin/projects/featured/page/2",
    },
  });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/admin/projects/featured/page/2");
  const first = await client.post("/admin/projects/edit/f1", {
    form: {
      _csrf: csrf,
      name: "Fone",
      featured: "1",
      from: "/admin/projects/featured",
    },
  });
  assert.equal(first.headers.get("location"), "/admin/projects/featured");
});

test("un-featuring from the Featured view returns to the last Featured page", async () => {
  const res = await client.post("/admin/projects/edit/f1", {
    form: { _csrf: csrf, name: "Fone", from: "/admin/projects/featured" },
  });
  assert.equal(res.headers.get("location"), "/admin/projects/featured/page/2");
});

test("deleting from the Featured view returns to the Featured view", async () => {
  const res = await client.post("/admin/projects/delete/f5", {
    form: { _csrf: csrf, from: "/admin/projects/featured/page/3" },
  });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/admin/projects/featured/page/2");
  const mid = await client.post("/admin/projects/delete/f1", {
    form: { _csrf: csrf, from: "/admin/projects/featured" },
  });
  assert.equal(mid.headers.get("location"), "/admin/projects/featured");
});

test("an origin outside the Featured addresses is ignored", async () => {
  for (const from of [
    "https://evil.example",
    "//evil.example",
    "/admin/projects/featured/page/0",
    "/admin/projects/featured/page/1x",
    "/admin/settings",
  ]) {
    const edit = await client.post("/admin/projects/edit/a", {
      form: { _csrf: csrf, name: "Alpha", from },
    });
    assert.ok(edit.headers.get("location").startsWith("/admin/projects"), from);
    assert.ok(!edit.headers.get("location").includes("featured"), from);
    assert.ok(!edit.headers.get("location").includes("evil"), from);
  }
  const del = await client.post("/admin/projects/delete/a", {
    form: { _csrf: csrf, from: "https://evil.example" },
  });
  assert.ok(del.headers.get("location").startsWith("/admin/projects"));
  assert.ok(!del.headers.get("location").includes("evil"));
});

test("category forms take their length limits from the service constants", async () => {
  const {
    MAX_CATEGORY_NAME_LENGTH,
    MAX_DESCRIPTION_LENGTH,
  } = require("../services/categoryService");
  for (const url of ["/admin/categories/new"]) {
    const html = (await client.get(url)).text;
    assert.match(
      html,
      new RegExp(`name="name"[^>]*maxlength="${MAX_CATEGORY_NAME_LENGTH}"`),
    );
    assert.match(
      html,
      new RegExp(
        `name="description"[^>]*maxlength="${MAX_DESCRIPTION_LENGTH}"`,
      ),
    );
  }
});

test("settingsService no longer exports SETTINGS", () => {
  assert.equal(settingsService.SETTINGS, undefined);
});
