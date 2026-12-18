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
    categories: [{ id: "k1", name: "Tools", slug: "tools" }],
    projects: [
      { id: "p1", name: "Alpha", slug: "alpha" },
      { id: "p2", name: "Beta", slug: "beta" },
    ],
    features: [
      { id: "f1", projectId: "p1", title: "Features", screenshots: [] },
    ],
    changelogs: [
      {
        id: "c1",
        projectId: "p1",
        version: "1.0",
        type: "New",
        date: "2025-01-02",
        title: "First",
      },
    ],
  });
  client = new h.Client(app.base);
});

const entry = (fields) => ({
  version: "2.0",
  type: "Fixed",
  date: "2025-02-03",
  title: "Second",
  content: "",
  ...fields,
});

test("a page that loads without a problem shows no error notice", async () => {
  await h.login(client);
  const manager = await client.get("/admin/changelogs/manage/p1");
  assert.equal(manager.status, 200);
  assert.doesNotMatch(manager.text, /notice-error/);
  const edit = await client.get("/admin/changelogs/edit/c1");
  assert.equal(edit.status, 200);
  assert.doesNotMatch(edit.text, /notice-error/);
});

test("an invalid new entry shows the changelog page again with the error", async () => {
  const csrf = await h.login(client);
  const cases = [
    [{ title: "   " }, "Changelog field &#34;title&#34; is required."],
    [{ type: "Nope" }, "Changelog type must be "],
    [{ date: "2025-02-30" }, "Changelog date must be a valid YYYY-MM-DD date."],
  ];
  for (const [fields, message] of cases) {
    const res = await client.post("/admin/changelogs/add/p1", {
      form: { _csrf: csrf, ...entry(fields) },
    });
    assert.equal(res.status, 400);
    assert.match(res.text, /notice notice-error/);
    assert.ok(res.text.includes(message), message);
    assert.match(res.text, /Add a new entry/);
    assert.match(res.text, /First/);
  }
  assert.deepEqual(
    h.readData().changelogs.map((c) => c.id),
    ["c1"],
  );
});

test("a failed new entry keeps the typed values in the add form", async () => {
  const csrf = await h.login(client);
  const res = await client.post("/admin/changelogs/add/p1", {
    form: {
      _csrf: csrf,
      ...entry({
        version: "3.1.4",
        type: "Fixed",
        date: "2025-02-30",
        title: "Typed <title>",
        content: "Typed *body*",
      }),
    },
  });
  assert.equal(res.status, 400);
  const form = res.text.match(
    /<form action="\/admin\/changelogs\/add\/p1"[\s\S]*?<\/form>/,
  )[0];
  assert.match(
    form,
    /id="version" name="version" class="input" value="3\.1\.4"/,
  );
  assert.match(form, /<option selected>Fixed<\/option>/);
  assert.equal((form.match(/<option selected>/g) || []).length, 1);
  assert.match(form, /id="date" name="date" class="input" value="2025-02-30"/);
  assert.match(
    form,
    /id="title" name="title" class="input" value="Typed &lt;title&gt;"/,
  );
  assert.match(
    form,
    /<textarea id="content" name="content"[^>]*>Typed \*body\*<\/textarea>/,
  );
  assert.doesNotMatch(form, /name="projectId"/);
});

test("a fresh add form starts empty with today as the date", async () => {
  await h.login(client);
  const page = await client.get("/admin/changelogs/manage/p1");
  const form = page.text.match(
    /<form action="\/admin\/changelogs\/add\/p1"[\s\S]*?<\/form>/,
  )[0];
  assert.match(
    form,
    new RegExp(
      `id="date" name="date" class="input" value="${new Date().toISOString().slice(0, 10)}"`,
    ),
  );
  assert.match(form, /id="version" name="version" class="input" value=""/);
  assert.doesNotMatch(form, /<option selected>/);
});

test("a valid new entry still goes back to the changelog page", async () => {
  const csrf = await h.login(client);
  const res = await client.post("/admin/changelogs/add/p1", {
    form: { _csrf: csrf, ...entry() },
  });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/admin/changelogs/manage/p1");
  assert.equal(h.readData().changelogs.length, 2);
});

test("an invalid edit shows the edit form again with the error and the typed values", async () => {
  const csrf = await h.login(client);
  const res = await client.post("/admin/changelogs/edit/c1", {
    form: {
      _csrf: csrf,
      projectId: "p2",
      ...entry({ version: "9.9 <b>", date: "soon" }),
    },
  });
  assert.equal(res.status, 400);
  assert.match(res.text, /notice notice-error/);
  assert.match(res.text, /Changelog date must be a valid YYYY-MM-DD date\./);
  assert.match(res.text, /value="9\.9 &lt;b&gt;"/);
  assert.match(res.text, /value="soon"/);
  assert.match(res.text, /<option value="p2" selected>/);
  assert.match(res.text, /<option selected>Fixed<\/option>/);
  const [stored] = h.readData().changelogs;
  assert.equal(stored.version, "1.0");
  assert.equal(stored.projectId, "p1");
});

test("an invalid edit with an unknown project keeps the stored project in the form", async () => {
  const csrf = await h.login(client);
  const res = await client.post("/admin/changelogs/edit/c1", {
    form: { _csrf: csrf, projectId: "nope", ...entry({ title: "" }) },
  });
  assert.equal(res.status, 400);
  assert.match(res.text, /<option value="p1" selected>/);
  assert.match(res.text, /href="\/admin\/changelogs\/manage\/p1"/);
});

test("missing records give 404 on admin pages and changes", async () => {
  const csrf = await h.login(client);
  const pages = [
    "/admin/projects/edit/nope",
    "/admin/categories/edit/nope",
    "/admin/changelogs/manage/nope",
    "/admin/changelogs/edit/nope",
    "/admin/features/manage/nope",
    "/admin/features/edit/nope",
  ];
  for (const urlPath of pages) {
    const res = await client.get(urlPath);
    assert.equal(res.status, 404, urlPath);
    assert.match(res.text, /not found\./, urlPath);
  }
  const changes = [
    ["/admin/projects/edit/nope", { name: "X" }, "Project not found."],
    ["/admin/projects/delete/nope", {}, "Project not found."],
    ["/admin/categories/edit/nope", { name: "X" }, "Category not found."],
    ["/admin/categories/edit/nope", { name: "" }, "Category not found."],
    ["/admin/categories/delete/nope", {}, "Category not found."],
    ["/admin/changelogs/add/nope", entry(), "Project not found."],
    ["/admin/changelogs/add/nope", entry({ title: "" }), "Project not found."],
    ["/admin/changelogs/edit/nope", entry(), "Changelog entry not found."],
    [
      "/admin/changelogs/edit/nope",
      entry({ title: "" }),
      "Changelog entry not found.",
    ],
    ["/admin/changelogs/delete/nope", {}, "Changelog entry not found."],
    ["/admin/features/delete/nope", {}, "Feature not found."],
  ];
  for (const [urlPath, form, message] of changes) {
    const res = await client.post(urlPath, { form: { _csrf: csrf, ...form } });
    assert.equal(res.status, 404, urlPath);
    assert.ok(res.text.includes(message), `${urlPath}: ${message}`);
  }
  assert.equal(h.readData().changelogs.length, 1);
  assert.equal(h.readData().features.length, 1);
});

test("deleting existing records still redirects back", async () => {
  const csrf = await h.login(client);
  const log = await client.post("/admin/changelogs/delete/c1", {
    form: { _csrf: csrf },
  });
  assert.equal(log.headers.get("location"), "/admin/changelogs/manage/p1");
  const feature = await client.post("/admin/features/delete/f1", {
    form: { _csrf: csrf },
  });
  assert.equal(feature.headers.get("location"), "/admin/features/manage/p1");
  const category = await client.post("/admin/categories/delete/k1", {
    form: { _csrf: csrf },
  });
  assert.equal(category.headers.get("location"), "/admin/categories/manage");
});
