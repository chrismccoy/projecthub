const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const projectService = require("../services/projectService");

let app;
let client;
before(async () => {
  app = await h.startApp();
});
after(async () => {
  await app.close();
});

const seed = (n) =>
  h.seedDb({
    categories: [{ id: "c1", name: "Tools", slug: "tools" }],
    projects: Array.from({ length: n }, (_, i) => ({
      id: `p${i + 1}`,
      name: `Project ${String(i + 1).padStart(2, "0")}`,
      slug: `project-${i + 1}`,
      categoryId: i === 0 ? "c1" : null,
    })),
  });

beforeEach(() => {
  client = new h.Client(app.base);
});

const rows = (html) => (html.match(/class="project-row"/g) || []).length;

test("dashboard pages list 25 projects each with a summary under the table", async () => {
  seed(30);
  await h.login(client);
  const first = await client.get("/admin/projects");
  assert.equal(first.status, 200);
  assert.equal(rows(first.text), 25);
  assert.match(first.text, /Showing 1 to 25 of 30/);
  assert.match(first.text, /href="\/admin\/projects\/page\/2"/);
  assert.match(first.text, /Tools/);
  const second = await client.get("/admin/projects/page/2");
  assert.equal(second.status, 200);
  assert.equal(rows(second.text), 5);
  assert.match(second.text, /Showing 26 to 30 of 30/);
  assert.match(second.text, /Project 30/);
  assert.doesNotMatch(second.text, /Project 01/);
  assert.match(second.text, /class="pager"/);
  assert.match(second.text, /href="\/admin\/projects"/);
});

test("page one, bad numbers and pages past the end redirect", async () => {
  seed(30);
  await h.login(client);
  for (const bad of ["1", "abc", "0", "01", "2.0"]) {
    const res = await client.get(`/admin/projects/page/${bad}`);
    assert.equal(res.status, 302, bad);
    assert.equal(res.headers.get("location"), "/admin/projects", bad);
  }
  const past = await client.get("/admin/projects/page/9");
  assert.equal(past.status, 302);
  assert.equal(past.headers.get("location"), "/admin/projects/page/2");
});

test("dashboard pages need a login", async () => {
  seed(3);
  const res = await client.get("/admin/projects/page/2");
  assert.equal(res.status, 302);
  assert.match(res.headers.get("location"), /\/admin\/login/);
});

test("adding a project redirects to the page it lands on", async () => {
  seed(30);
  const csrf = await h.login(client);
  const res = await client.post("/admin/projects/add", {
    form: { _csrf: csrf, name: "Extra", categoryId: "" },
  });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/admin/projects/page/2");
  seed(3);
  const small = await client.post("/admin/projects/add", {
    form: { _csrf: csrf, name: "Extra", categoryId: "" },
  });
  assert.equal(small.headers.get("location"), "/admin/projects");
});

test("renaming redirects to the project page", async () => {
  seed(30);
  const csrf = await h.login(client);
  const res = await client.post("/admin/projects/edit/p27", {
    form: { _csrf: csrf, name: "Renamed" },
  });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/admin/projects/page/2");
  const first = await client.post("/admin/projects/edit/p2", {
    form: { _csrf: csrf, name: "Renamed 2" },
  });
  assert.equal(first.headers.get("location"), "/admin/projects");
  const missing = await client.post("/admin/projects/edit/nope", {
    form: { _csrf: csrf, name: "X" },
  });
  assert.equal(missing.status, 404);
  assert.match(missing.text, /Project not found\./);
});

test("deleting redirects to the page it was on, clamped to the last page", async () => {
  seed(26);
  const csrf = await h.login(client);
  const only = await client.post("/admin/projects/delete/p26", {
    form: { _csrf: csrf },
  });
  assert.equal(only.status, 302);
  assert.equal(only.headers.get("location"), "/admin/projects");
  seed(30);
  const mid = await client.post("/admin/projects/delete/p28", {
    form: { _csrf: csrf },
  });
  assert.equal(mid.headers.get("location"), "/admin/projects/page/2");
  seed(30);
  const early = await client.post("/admin/projects/delete/p3", {
    form: { _csrf: csrf },
  });
  assert.equal(early.headers.get("location"), "/admin/projects");
});

test("service pages carry category and page lookups", () => {
  seed(30);
  const page = projectService.getProjectsPage({ limit: 25, offset: 0 });
  assert.equal(page.total, 30);
  assert.equal(page.items.length, 25);
  assert.deepEqual(page.items[0].category, { name: "Tools", slug: "tools" });
  assert.equal(page.items[1].category, null);
  assert.equal(projectService.pageOfProject("p25", 25), 1);
  assert.equal(projectService.pageOfProject("p26", 25), 2);
  assert.equal(projectService.pageOfProject("nope", 25), null);
});

test("phone rows show the category after the address, escaped, and only when there is one", async () => {
  h.seedDb({
    categories: [{ id: "c1", name: "Tools & <b>", slug: "tools" }],
    projects: [
      { id: "p1", name: "One", slug: "one", categoryId: "c1" },
      { id: "p2", name: "Two", slug: "two" },
    ],
  });
  await h.login(client);
  const page = await client.get("/admin/projects");
  assert.match(
    page.text,
    /md:hidden">\/project\/one · Tools &amp; &lt;b&gt;<\/span>/,
  );
  assert.match(page.text, /md:hidden">\/project\/two<\/span>/);
});

test("markdown fields carry the preview address and the script reads it", async () => {
  seed(1);
  await h.login(client);
  const page = await client.get("/admin/features/manage/p1");
  assert.match(
    page.text,
    /data-role="markdown-field" data-url="\/admin\/preview"/,
  );
  assert.doesNotMatch(
    require("fs").readFileSync(
      require("path").join(
        __dirname,
        "..",
        "public",
        "js",
        "admin",
        "preview.js",
      ),
      "utf8",
    ),
    /'\/admin\/preview'/,
  );
});
