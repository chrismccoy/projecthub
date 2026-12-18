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
    categories: [
      { id: "c1", name: "Tools", slug: "tools" },
      { id: "c2", name: "Empty", slug: "empty" },
      { id: "c3", name: "Games", slug: "games" },
    ],
    projects: [
      { id: "p1", name: "One", slug: "one", categoryId: "c1" },
      { id: "p2", name: "Two", slug: "two", categoryId: "c3" },
      { id: "p3", name: "Three", slug: "three", categoryId: "c3" },
    ],
  });
  client = new h.Client(app.base);
});

test("new project and new category pages need a login", async () => {
  for (const url of ["/admin/projects/new", "/admin/categories/new"]) {
    const res = await client.get(url);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "/admin/login");
  }
});

test("new project page has the form, the categories and a cancel link", async () => {
  await h.login(client);
  const res = await client.get("/admin/projects/new");
  assert.equal(res.status, 200);
  assert.match(res.text, /<form action="\/admin\/projects\/add" method="POST"/);
  assert.match(res.text, /name="_csrf" value="[^"]+"/);
  assert.match(res.text, /<h1[^>]*>New project<\/h1>/);
  assert.match(res.text, /Add a new project/);
  assert.match(res.text, /<option value="">No category<\/option>/);
  assert.match(res.text, /<option value="c1">Tools<\/option>/);
  assert.match(
    res.text,
    /<a href="\/admin\/projects" class="btn btn-quiet">Cancel<\/a>/,
  );
  assert.match(res.text, />\s*Projects\s*<\/a>/);
  assert.match(res.text, /Add project/);
});

test("new category page has the form and a cancel link", async () => {
  await h.login(client);
  const res = await client.get("/admin/categories/new");
  assert.equal(res.status, 200);
  assert.match(
    res.text,
    /<form action="\/admin\/categories\/add" method="POST"/,
  );
  assert.match(res.text, /name="_csrf" value="[^"]+"/);
  assert.match(res.text, /Add a new category/);
  assert.match(
    res.text,
    /<a href="\/admin\/categories\/manage" class="btn btn-quiet">Cancel<\/a>/,
  );
  assert.match(res.text, /Add category/);
});

test("the dashboard and the categories page no longer hold the add forms", async () => {
  await h.login(client);
  const dash = await client.get("/admin/projects");
  assert.doesNotMatch(dash.text, /id="add-project"/);
  assert.doesNotMatch(dash.text, /action="\/admin\/projects\/add"/);
  assert.match(dash.text, /href="\/admin\/projects\/new"/);
  assert.match(dash.text, /data-role="reorder-root"/);
  assert.match(dash.text, /data-csrf="[^"]+"/);
  const cats = await client.get("/admin/categories/manage");
  assert.doesNotMatch(cats.text, /id="add-category"/);
  assert.doesNotMatch(cats.text, /action="\/admin\/categories\/add"/);
  assert.match(cats.text, /href="\/admin\/categories\/new"/);
});

test("the top bar New project link points to the new page", async () => {
  await h.login(client);
  const res = await client.get("/admin/settings");
  assert.match(
    res.text,
    /<a href="\/admin\/projects\/new" class="btn btn-primary shrink-0" aria-label="New project">/,
  );
  assert.doesNotMatch(res.text, /#add-project/);
});

test("the dashboard has only the top bar New project button, not a second one in the page heading", async () => {
  await h.login(client);
  const dash = (await client.get("/admin/projects")).text;
  assert.equal(
    (
      dash.match(/<a href="\/admin\/projects\/new" class="btn btn-primary/g) ||
      []
    ).length,
    1,
  );
  assert.match(
    dash,
    /<a href="\/admin\/projects\/new" class="btn btn-primary shrink-0" aria-label="New project">/,
  );
  assert.doesNotMatch(
    dash,
    /<a href="\/admin\/projects\/new" class="btn btn-primary min-h-\[40px\] shrink-0">/,
  );
});

test("empty lists link their message to the new pages", async () => {
  h.seedDb({});
  await h.login(client);
  const dash = await client.get("/admin/projects");
  assert.match(
    dash.text,
    /No projects yet\. <a [^>]*href="\/admin\/projects\/new"/,
  );
  const cats = await client.get("/admin/categories/manage");
  assert.match(
    cats.text,
    /No categories yet\. <a [^>]*href="\/admin\/categories\/new"/,
  );
});

test("a project add failure re-renders the new page with the message and typed values", async () => {
  const csrf = await h.login(client);
  const blank = await client.post("/admin/projects/add", {
    form: { _csrf: csrf, name: "  ", categoryId: "c1" },
  });
  assert.equal(blank.status, 400);
  assert.match(blank.text, /notice notice-error/);
  assert.match(blank.text, /Add a new project/);
  assert.match(blank.text, /<option value="c1" selected>Tools<\/option>/);

  const unknown = await client.post("/admin/projects/add", {
    form: { _csrf: csrf, name: "Typed <b>", categoryId: "nope" },
  });
  assert.equal(unknown.status, 400);
  assert.match(unknown.text, /notice notice-error/);
  assert.match(unknown.text, /Unknown category\./);
  assert.match(unknown.text, /value="Typed &lt;b&gt;"/);
  assert.equal(h.readData().projects.length, 3);
});

test("a successful project add redirects to the dashboard page", async () => {
  const csrf = await h.login(client);
  const res = await client.post("/admin/projects/add", {
    form: { _csrf: csrf, name: "Fresh", categoryId: "c1" },
  });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/admin/projects");
  assert.equal(h.readData().projects.length, 4);
});

test("a category add failure re-renders the new page and success redirects", async () => {
  const csrf = await h.login(client);
  const dup = await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "tools" },
  });
  assert.equal(dup.status, 409);
  assert.match(dup.text, /notice notice-error/);
  assert.match(dup.text, /A category with this name already exists\./);
  assert.match(dup.text, /value="tools"/);
  assert.match(dup.text, /Add a new category/);
  const ok = await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Fresh" },
  });
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.get("location"), "/admin/categories/manage");
});

test("the categories table shows project counts", async () => {
  await h.login(client);
  const res = await client.get("/admin/categories/manage");
  assert.match(res.text, /1 project</);
  assert.match(res.text, /2 projects</);
  assert.match(res.text, /0 projects</);
});

test("a category with projects has no delete button and an in use note", async () => {
  await h.login(client);
  const res = await client.get("/admin/categories/manage");
  const rows = res.text.split('<tr class="category-row">').slice(1);
  const tools = rows.find((r) => r.includes("Tools"));
  const empty = rows.find((r) => r.includes("Empty"));
  assert.doesNotMatch(tools, /ask-delete/);
  assert.match(tools, /In use/);
  assert.match(tools, /Category has 1 project/);
  assert.match(tools, /Category has 1 project[^s]/);
  assert.match(tools, /Edit/);
  assert.match(empty, /ask-delete/);
  assert.match(empty, /Yes, delete/);
  assert.doesNotMatch(empty, /In use/);
});

test("deleting a category with projects is refused and changes nothing", async () => {
  const csrf = await h.login(client);
  const res = await client.post("/admin/categories/delete/c1", {
    form: { _csrf: csrf },
  });
  assert.equal(res.status, 409);
  assert.match(res.text, /notice notice-error/);
  assert.match(
    res.text,
    /Move its projects to another category before deleting it\./,
  );
  const data = h.readData();
  assert.equal(data.categories.length, 3);
  assert.equal(data.projects.find((p) => p.id === "p1").categoryId, "c1");
});

test("deleting an empty category still works", async () => {
  const csrf = await h.login(client);
  const res = await client.post("/admin/categories/delete/c2", {
    form: { _csrf: csrf },
  });
  assert.equal(res.status, 302);
  assert.deepEqual(
    h
      .readData()
      .categories.map((c) => c.id)
      .sort(),
    ["c1", "c3"],
  );
});
