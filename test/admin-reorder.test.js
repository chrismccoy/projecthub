const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { cssRule } = require("./support/css");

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
    projects: [
      { id: "a", name: "Alpha", slug: "alpha", categoryId: "c1" },
      { id: "b", name: "Beta", slug: "beta" },
      { id: "c", name: "Gamma <b>", slug: "gamma" },
    ],
  });
  client = new h.Client(app.base);
});

const ids = () => h.readData().projects.map((p) => p.id);

test("a signed-in request with every id reverses the order", async () => {
  const csrf = await h.login(client);
  const res = await client.post("/admin/projects/reorder", {
    form: { _csrf: csrf, order: "c,b,a" },
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  assert.deepEqual(JSON.parse(res.text), { ok: true });
  assert.deepEqual(ids(), ["c", "b", "a"]);
});

test("a missing, unknown, repeated or absent order is refused and changes nothing", async () => {
  const csrf = await h.login(client);
  for (const order of ["c,b", "c,b,a,zzz", "c,b,b", "a,b,a", "", undefined]) {
    const form = order === undefined ? { _csrf: csrf } : { _csrf: csrf, order };
    const res = await client.post("/admin/projects/reorder", { form });
    assert.equal(res.status, 400, `order ${order}`);
    assert.deepEqual(JSON.parse(res.text), {
      error: "The order must list every project exactly once.",
    });
    assert.deepEqual(ids(), ["a", "b", "c"]);
  }
});

test("anonymous and token-less requests are refused", async () => {
  const anon = await client.post("/admin/projects/reorder", {
    form: { order: "c,b,a" },
  });
  assert.equal(anon.status, 302);
  assert.equal(anon.headers.get("location"), "/admin/login");
  assert.deepEqual(ids(), ["a", "b", "c"]);
  const csrf = await h.login(client);
  const noToken = await client.post("/admin/projects/reorder", {
    form: { order: "c,b,a" },
  });
  assert.equal(noToken.status, 403);
  const badToken = await client.post("/admin/projects/reorder", {
    form: { _csrf: `${csrf}x`, order: "c,b,a" },
  });
  assert.equal(badToken.status, 403);
  assert.deepEqual(ids(), ["a", "b", "c"]);
});

test("the order address returns every project in position order with category names", async () => {
  const csrf = await h.login(client);
  const res = await client.get("/admin/projects/order");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  assert.deepEqual(JSON.parse(res.text), {
    projects: [
      { id: "a", name: "Alpha", category: "Tools", featured: false },
      { id: "b", name: "Beta", category: null, featured: false },
      { id: "c", name: "Gamma <b>", category: null, featured: false },
    ],
  });
  await client.post("/admin/projects/reorder", {
    form: { _csrf: csrf, order: "c,a,b" },
  });
  const after = JSON.parse((await client.get("/admin/projects/order")).text);
  assert.deepEqual(
    after.projects.map((p) => p.id),
    ["c", "a", "b"],
  );
});

test("the order address sends anonymous visitors to the login page", async () => {
  const res = await client.get("/admin/projects/order");
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/admin/login");
});

test("the old reorder page is gone and no admin page links to it", async () => {
  await h.login(client);
  const old = await client.get("/admin/projects/reorder");
  assert.equal(old.status, 404);
  for (const path of [
    "/admin/projects",
    "/admin/categories/manage",
    "/admin/features/manage/a",
  ]) {
    const page = await client.get(path);
    assert.doesNotMatch(page.text, /href="\/admin\/projects\/reorder"/);
  }
  const { adminNav } = require("../utils/adminPaths");
  assert.equal(
    adminNav({ id: "a", name: "Alpha" }).some(
      (entry) => entry.key === "reorder",
    ),
    false,
  );
});

test("the dashboard offers a hidden Reorder button wired to the order and save addresses", async () => {
  await h.login(client);
  const page = await client.get("/admin/projects");
  assert.match(page.text, /data-order-url="\/admin\/projects\/order"/);
  assert.match(page.text, /data-save-url="\/admin\/projects\/reorder"/);
  assert.match(
    page.text,
    /<button[^>]*data-action="toggle-reorder"[^>]*hidden/,
  );
  assert.match(page.text, /data-role="reorder-status" aria-live="polite"/);
  assert.match(page.text, />Reorder</);
  assert.match(page.text, /data-csrf="[^"]+"/);
  const statusTag = page.text.match(
    /<p[^>]*data-role="reorder-status"[^>]*>/,
  )[0];
  assert.doesNotMatch(statusTag, /empty:hidden/);
  assert.match(statusTag, /class="reorder-status"/);
  assert.match(cssRule("reorder-status"), /min-height:1\.25rem/);
});
