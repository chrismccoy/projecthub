const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");

let app;

before(async () => {
  process.env.PER_PAGE = "2";
  const projects = [];
  const changelogs = [];
  for (let i = 1; i <= 5; i++) {
    projects.push({
      id: `p${i}`,
      name: `P${i}`,
      slug: `p${i}`,
      categoryId: "c1",
    });
    changelogs.push({
      id: `l${i}`,
      projectId: `p${i}`,
      version: "1.0.0",
      date: "2026-01-01",
    });
  }
  h.seedDb({
    categories: [{ id: "c1", name: "Tools", slug: "tools" }],
    projects,
    changelogs,
  });
  app = await h.startApp();
});
after(() => app.close());

const nav = async (p) => {
  const res = await fetch(app.base + p);
  assert.equal(res.status, 200, p);
  const html = await res.text();
  return {
    projects: (html.match(
      /<a href="\/" class="pub-nav-link[^"]*"([^>]*)>Projects<\/a>/,
    ) || [])[1],
    categories: (html.match(
      /<a href="\/categories" class="pub-nav-link"([^>]*)>Categories<\/a>/,
    ) || [])[1],
  };
};

test("paged home pages keep Projects current and paged category pages mark Categories", async () => {
  assert.deepEqual(await nav("/page/2"), {
    projects: ' aria-current="true"',
    categories: "",
  });
  assert.deepEqual(await nav("/category/tools/page/2"), {
    projects: "",
    categories: ' aria-current="true"',
  });
});
