const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const projectService = require("../services/projectService");

let app;
let client;
before(async () => {
  process.env.ADMIN_PER_PAGE = "2";
  app = await h.startApp();
});
after(async () => {
  await app.close();
});
beforeEach(() => {
  client = new h.Client(app.base);
});

const seedMixed = () =>
  h.seedDb({
    categories: [{ id: "k", name: "Tools", slug: "tools" }],
    projects: [
      { id: "a", name: "Alpha", slug: "alpha" },
      { id: "f1", name: "Fone", slug: "fone", featured: true, categoryId: "k" },
      { id: "x", name: "Xray", slug: "xray" },
      { id: "b", name: "Beta", slug: "beta" },
      { id: "f2", name: "Ftwo", slug: "ftwo", featured: true },
      { id: "c", name: "Gamma", slug: "gamma" },
    ],
  });

const seedFeatured = (n) =>
  h.seedDb({
    projects: [
      ...Array.from({ length: n }, (_, i) => ({
        id: `f${i + 1}`,
        name: `Feat ${i + 1}`,
        slug: `feat-${i + 1}`,
        featured: true,
      })),
      { id: "o1", name: "Other", slug: "other" },
    ],
  });

const positions = () =>
  Object.fromEntries(h.readData().projects.map((p, i) => [p.id, i + 1]));
const rows = (html) => (html.match(/class="project-row"/g) || []).length;
const badge = (html) => (html.match(/badge-featured/g) || []).length;

test("the new project form has the Featured checkbox and hint, and it saves", async () => {
  seedMixed();
  const csrf = await h.login(client);
  const form = (await client.get("/admin/projects/new")).text;
  assert.match(form, /<input[^>]*type="checkbox"[^>]*name="featured"/);
  assert.match(
    form,
    /Pinned at the top of the project list and its category page\./,
  );
  assert.doesNotMatch(form, /name="featured"[^>]*checked/);
  await client.post("/admin/projects/add", {
    form: { _csrf: csrf, name: "Pinned one", featured: "1" },
  });
  await client.post("/admin/projects/add", {
    form: { _csrf: csrf, name: "Pinned two", featured: "on" },
  });
  await client.post("/admin/projects/add", {
    form: { _csrf: csrf, name: "Plain" },
  });
  const byName = Object.fromEntries(
    h.readData().projects.map((p) => [p.name, p.featured]),
  );
  assert.equal(byName["Pinned one"], true);
  assert.equal(byName["Pinned two"], true);
  assert.equal(byName.Plain, false);
});

test("the edit form shows the checkbox checked for a featured project and saves and clears it", async () => {
  seedMixed();
  const csrf = await h.login(client);
  const featuredForm = (await client.get("/admin/projects/edit/f1")).text;
  assert.match(featuredForm, /<input[^>]*name="featured"[^>]*checked/);
  assert.match(
    featuredForm,
    /Pinned at the top of the project list and its category page\./,
  );
  assert.doesNotMatch(
    (await client.get("/admin/projects/edit/a")).text,
    /name="featured"[^>]*checked/,
  );
  await client.post("/admin/projects/edit/a", {
    form: { _csrf: csrf, name: "Alpha", featured: "on" },
  });
  assert.equal(h.readData().projects.find((p) => p.id === "a").featured, true);
  await client.post("/admin/projects/edit/a", {
    form: { _csrf: csrf, name: "Alpha" },
  });
  assert.equal(h.readData().projects.find((p) => p.id === "a").featured, false);
});

test("the dashboard rows and the order JSON show featured", async () => {
  seedMixed();
  await h.login(client);
  const html = (await client.get("/admin/projects")).text;
  assert.equal(badge(html), 1);
  assert.match(html, /Fone\s*<span class="badge-featured/);
  const order = JSON.parse((await client.get("/admin/projects/order")).text);
  assert.deepEqual(
    order.projects.map((p) => [p.id, p.featured]),
    [
      ["a", false],
      ["f1", true],
      ["x", false],
      ["b", false],
      ["f2", true],
      ["c", false],
    ],
  );
});

test("the dashboard has All and Featured chips as plain links with the active one marked", async () => {
  seedMixed();
  await h.login(client);
  const all = (await client.get("/admin/projects")).text;
  assert.match(
    all,
    /<a href="\/admin\/projects" class="filter-chip filter-chip-active" aria-current="true">All<\/a>/,
  );
  assert.match(
    all,
    /<a href="\/admin\/projects\/featured" class="filter-chip">Featured<\/a>/,
  );
  const featured = (await client.get("/admin/projects/featured")).text;
  assert.match(
    featured,
    /<a href="\/admin\/projects\/featured" class="filter-chip filter-chip-active" aria-current="true">Featured<\/a>/,
  );
  assert.match(
    featured,
    /<a href="\/admin\/projects" class="filter-chip">All<\/a>/,
  );
  assert.equal((featured.match(/aria-current="true"/g) || []).length, 1);
});

test("the featured view lists only featured projects with its own count line and the total pill", async () => {
  seedMixed();
  await h.login(client);
  const html = (await client.get("/admin/projects/featured")).text;
  assert.equal(rows(html), 2);
  assert.match(html, /Fone/);
  assert.doesNotMatch(html, /Alpha|Xray/);
  assert.match(html, /Showing 1 to 2 of 2/);
  assert.match(html, /6 projects/);
  assert.match(html, /data-order-url="\/admin\/projects\/featured\/order"/);
  assert.match(html, /data-save-url="\/admin\/projects\/featured\/reorder"/);
  const all = (await client.get("/admin/projects")).text;
  assert.match(all, /data-order-url="\/admin\/projects\/order"/);
  assert.match(all, /data-save-url="\/admin\/projects\/reorder"/);
});

test("the featured view pages with the same redirect rules as the dashboard", async () => {
  seedFeatured(5);
  await h.login(client);
  const first = await client.get("/admin/projects/featured");
  assert.equal(rows(first.text), 2);
  assert.match(first.text, /Showing 1 to 2 of 5/);
  assert.match(first.text, /href="\/admin\/projects\/featured\/page\/2"/);
  const last = await client.get("/admin/projects/featured/page/3");
  assert.equal(last.status, 200);
  assert.equal(rows(last.text), 1);
  assert.match(last.text, /Showing 5 to 5 of 5/);
  const one = await client.get("/admin/projects/featured/page/1");
  assert.equal(one.status, 302);
  assert.equal(one.headers.get("location"), "/admin/projects/featured");
  const past = await client.get("/admin/projects/featured/page/9");
  assert.equal(past.status, 302);
  assert.equal(past.headers.get("location"), "/admin/projects/featured/page/3");
  for (const bad of ["0", "abc", "01", "2.0"]) {
    const res = await client.get(`/admin/projects/featured/page/${bad}`);
    assert.equal(res.status, 302, bad);
    assert.equal(res.headers.get("location"), "/admin/projects/featured", bad);
  }
});

test("the featured view with nothing featured shows the message and no table", async () => {
  h.seedDb({ projects: [{ id: "a", name: "Alpha", slug: "alpha" }] });
  await h.login(client);
  const res = await client.get("/admin/projects/featured");
  assert.equal(res.status, 200);
  assert.match(
    res.text,
    /No featured projects yet\. Tick Featured on a project to pin it\./,
  );
  assert.doesNotMatch(res.text, /<table/);
  assert.doesNotMatch(res.text, /data-action="toggle-reorder"/);
  assert.match(res.text, /1 project/);
  const past = await client.get("/admin/projects/featured/page/3");
  assert.equal(past.headers.get("location"), "/admin/projects/featured");
});

test("the featured routes are not taken by the page or edit routes", async () => {
  seedMixed();
  await h.login(client);
  assert.equal((await client.get("/admin/projects/featured")).status, 200);
  assert.equal(
    (await client.get("/admin/projects/featured/order")).status,
    200,
  );
  assert.equal((await client.get("/admin/projects/page/2")).status, 200);
});

test("the featured order JSON holds only featured projects and needs a session", async () => {
  seedMixed();
  const anon = await client.get("/admin/projects/featured/order");
  assert.equal(anon.status, 302);
  assert.equal(anon.headers.get("location"), "/admin/login");
  await h.login(client);
  const res = await client.get("/admin/projects/featured/order");
  assert.match(res.headers.get("content-type"), /application\/json/);
  assert.deepEqual(JSON.parse(res.text), {
    projects: [
      { id: "f1", name: "Fone", category: "Tools", featured: true },
      { id: "f2", name: "Ftwo", category: null, featured: true },
    ],
  });
});

test("a featured reorder swaps only the featured slots", async () => {
  seedMixed();
  const csrf = await h.login(client);
  assert.deepEqual(positions(), { a: 1, f1: 2, x: 3, b: 4, f2: 5, c: 6 });
  const res = await client.post("/admin/projects/featured/reorder", {
    form: { _csrf: csrf, order: "f2,f1" },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(res.text), { ok: true });
  assert.deepEqual(positions(), { a: 1, f2: 2, x: 3, b: 4, f1: 5, c: 6 });
  const order = JSON.parse(
    (await client.get("/admin/projects/featured/order")).text,
  );
  assert.deepEqual(
    order.projects.map((p) => p.id),
    ["f2", "f1"],
  );
});

test("a featured reorder refuses a missing, extra, repeated or non-featured id", async () => {
  seedMixed();
  const csrf = await h.login(client);
  const before = positions();
  for (const order of [
    "f1",
    "f1,f2,x",
    "f1,f1",
    "f1,x",
    "f1,f2,zzz",
    "",
    undefined,
  ]) {
    const form = order === undefined ? { _csrf: csrf } : { _csrf: csrf, order };
    const res = await client.post("/admin/projects/featured/reorder", { form });
    assert.equal(res.status, 400, `order ${order}`);
    assert.deepEqual(JSON.parse(res.text), {
      error: "The order must list every featured project exactly once.",
    });
    assert.deepEqual(positions(), before);
  }
});

test("the featured reorder needs a session and a CSRF token", async () => {
  seedMixed();
  const before = positions();
  const anon = await client.post("/admin/projects/featured/reorder", {
    form: { order: "f2,f1" },
  });
  assert.equal(anon.status, 302);
  assert.equal(anon.headers.get("location"), "/admin/login");
  const csrf = await h.login(client);
  const noToken = await client.post("/admin/projects/featured/reorder", {
    form: { order: "f2,f1" },
  });
  assert.equal(noToken.status, 403);
  const badToken = await client.post("/admin/projects/featured/reorder", {
    form: { _csrf: `${csrf}x`, order: "f2,f1" },
  });
  assert.equal(badToken.status, 403);
  assert.deepEqual(positions(), before);
});

test("the full reorder keeps featured flags", async () => {
  seedMixed();
  const csrf = await h.login(client);
  await client.post("/admin/projects/reorder", {
    form: { _csrf: csrf, order: "c,b,x,f2,f1,a" },
  });
  assert.deepEqual(
    h
      .readData()
      .projects.filter((p) => p.featured)
      .map((p) => p.id),
    ["f2", "f1"],
  );
});

test("the public pinned order follows a featured reorder", async () => {
  seedMixed();
  h.readData();
  const { statement } = require("../database/connection");
  ["a", "f1", "x", "b", "f2", "c"].forEach((id) =>
    statement(
      "INSERT INTO changelogs (id, project_id, version, type, date, title, content) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(`c-${id}`, id, "1.0.0", "New", "2026-01-01", "t", ""),
  );
  const csrf = await h.login(client);
  const slugs = async () =>
    [
      ...(await client.get("/")).text.matchAll(
        /<article class="project-card [^"]*">[\s\S]*?<a href="\/project\/([^"]+)"/g,
      ),
    ].map((m) => m[1]);
  assert.deepEqual((await slugs()).slice(0, 2), ["fone", "ftwo"]);
  await client.post("/admin/projects/featured/reorder", {
    form: { _csrf: csrf, order: "f2,f1" },
  });
  assert.deepEqual((await slugs()).slice(0, 2), ["ftwo", "fone"]);
  assert.ok(projectService.getProjectById("f1").featured);
});

test("anonymous visitors are sent to the login page from the featured dashboard", async () => {
  seedMixed();
  for (const p of [
    "/admin/projects/featured",
    "/admin/projects/featured/page/2",
  ]) {
    const res = await client.get(p);
    assert.equal(res.status, 302, p);
    assert.equal(res.headers.get("location"), "/admin/login", p);
  }
});

test("a featured reorder with nothing featured accepts an empty order and changes nothing", async () => {
  h.seedDb({
    projects: [
      { id: "a", name: "Alpha", slug: "alpha" },
      { id: "b", name: "Beta", slug: "beta" },
    ],
  });
  const csrf = await h.login(client);
  const res = await client.post("/admin/projects/featured/reorder", {
    form: { _csrf: csrf, order: "" },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(res.text), { ok: true });
  assert.deepEqual(positions(), { a: 1, b: 2 });
});
