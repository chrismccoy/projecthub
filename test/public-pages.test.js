const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { getPage } = require("./support/pages");

let app;
let base;

const PAGE = { redirect: "follow", expect: 200 };

const countCards = (html) => (html.match(/class="project-card /g) || []).length;

const seed = (extra = {}) => {
  const categories = [
    { id: "cat-tools", name: "Tools", slug: "tools" },
    { id: "cat-empty", name: "Empty", slug: "empty" },
    ...(extra.categories || []),
  ];
  const projects = [];
  const changelogs = [];
  for (let i = 1; i <= 14; i++) {
    const id = `p${String(i).padStart(2, "0")}`;
    projects.push({
      id,
      name: `Project ${id}`,
      slug: id,
      categoryId: i <= 8 ? "cat-tools" : null,
    });
    changelogs.push({
      id: `c-${id}`,
      projectId: id,
      version: "1.0.0",
      date: "2026-01-01",
    });
  }
  projects.push({
    id: "hidden",
    name: "Hidden",
    slug: "hidden",
    categoryId: "cat-empty",
  });
  h.seedDb({
    categories,
    projects: [...projects, ...(extra.projects || [])],
    changelogs: [
      ...(extra.onlyChangelogs ? [] : changelogs),
      ...(extra.changelogs || []),
    ],
  });
};

before(async () => {
  seed();
  app = await h.startApp();
  base = app.base;
});

after(() => app.close());

test("home pages, category pages and their canonical links", async () => {
  seed();
  const home = (await getPage(base, "/", PAGE)).text;
  assert.equal(countCards(home), 12);
  assert.match(
    home,
    /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/">/,
  );
  assert.match(home, /14 projects/);
  assert.doesNotMatch(home, /href="\/category\/empty"/);
  assert.match(home, /href="\/category\/tools"/);
  const page2 = (await getPage(base, "/page/2", PAGE)).text;
  assert.equal(countCards(page2), 2);
  assert.match(page2, /href="http:\/\/127\.0\.0\.1:\d+\/page\/2"/);
  assert.match(page2, /<title>Page 2 · Project Hub<\/title>/);
  const tools = (await getPage(base, "/category/tools", PAGE)).text;
  assert.equal(countCards(tools), 8);
  assert.match(tools, /8 projects in Tools/);
  assert.match(tools, /<title>Tools · Project Hub<\/title>/);
  assert.match(
    tools,
    /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/category\/tools">/,
  );
});

test("page 1 addresses redirect and bad addresses are not found", async () => {
  seed();
  for (const [from, to] of [
    ["/page/1", "/"],
    ["/category/tools/page/1", "/category/tools"],
  ]) {
    const res = await fetch(base + from, { redirect: "manual" });
    assert.equal(res.status, 301);
    assert.equal(res.headers.get("location"), to);
  }
  for (const bad of [
    "/page/0",
    "/page/01",
    "/page/3",
    "/page/abc",
    "/category/nope",
    "/category/tools/page/2",
    "/category/nope/page/1",
  ]) {
    assert.equal(
      (await fetch(base + bad, { redirect: "manual" })).status,
      404,
      bad,
    );
  }
});

test("an existing category with no published projects shows the empty message", async () => {
  seed();
  const res = await fetch(base + "/category/empty");
  assert.equal(res.status, 200);
  assert.match(await res.text(), /No projects published/);
});

test("project cards and the project banner show the category", async () => {
  seed();
  const tools = (await getPage(base, "/category/tools", PAGE)).text;
  assert.match(
    tools,
    /<a href="\/category\/tools" class="project-card-category[^"]*"><i class="fa-regular fa-folder[^"]*" aria-hidden="true"><\/i>\s*<span class="truncate">Tools<\/span><\/a>/,
  );
  const project = (await getPage(base, "/project/p01", PAGE)).text;
  assert.match(
    project,
    /<a href="\/category\/tools" class="chip chip-hero[^"]*">[\s\S]*?Tools\s*<\/a>/,
  );
  const loose = (await getPage(base, "/project/p10", PAGE)).text;
  assert.doesNotMatch(loose, /href="\/category\/[^"]*" class="chip chip-hero/);
});

test("names with HTML show as text in chips, cards, titles and the hero", async () => {
  const name = "<b>Bold</b> & Co";
  seed({
    categories: [{ id: "cat-bold", name, slug: "bold-co" }],
    projects: [
      { id: "pb", name: "<i>Odd</i>", slug: "pb", categoryId: "cat-bold" },
    ],
    changelogs: [
      { id: "c-pb", projectId: "pb", version: "1.0.0", date: "2026-01-01" },
    ],
  });
  for (const p of ["/", "/category/bold-co"]) {
    const html = (await getPage(base, p, PAGE)).text;
    assert.match(html, /&lt;b&gt;Bold&lt;\/b&gt; &amp; Co/, p);
    assert.doesNotMatch(html, /<b>Bold/, p);
    assert.doesNotMatch(html, /<i>Odd/, p);
  }
  const html = (await getPage(base, "/category/bold-co", PAGE)).text;
  assert.match(
    html,
    /<title>&lt;b&gt;Bold&lt;\/b&gt; &amp; Co · Project Hub<\/title>/,
  );
  assert.match(html, /1 project in &lt;b&gt;Bold/);
});

const countEntries = (html) =>
  (html.match(/class="update-entry"/g) || []).length;

const seedUpdates = () => {
  const changelogs = [];
  for (let i = 1; i <= 14; i++) {
    const id = `p${String(i).padStart(2, "0")}`;
    changelogs.push({
      id: `u-${id}`,
      projectId: id,
      version: `2.${i}.0`,
      type: i % 2 ? "Fixed" : "New",
      date: `2026-02-${String(i).padStart(2, "0")}`,
      title: `Release ${i}`,
      content: i === 14 ? "**bold** <script>x</script>" : "",
    });
  }
  seed({ changelogs, onlyChangelogs: true });
};

test("updates pages list entries newest first with filters and canonical links", async () => {
  seedUpdates();
  const all = (await getPage(base, "/updates", PAGE)).text;
  assert.equal(countEntries(all), 12);
  assert.match(
    all,
    /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/updates">/,
  );
  assert.match(all, /<title>Latest updates · Project Hub<\/title>/);
  assert.ok(all.indexOf("Release 14") < all.indexOf("Release 13"));
  assert.match(all, /<strong>bold<\/strong>/);
  assert.doesNotMatch(all, /<script>x/);
  assert.match(all, /href="\/project\/p14"/);
  const page2 = (await getPage(base, "/updates/page/2", PAGE)).text;
  assert.equal(countEntries(page2), 2);
  assert.match(page2, /href="http:\/\/127\.0\.0\.1:\d+\/updates\/page\/2"/);
  const fixed = (await getPage(base, "/updates/type/fixed", PAGE)).text;
  assert.equal(countEntries(fixed), 7);
  assert.match(fixed, /href="http:\/\/127\.0\.0\.1:\d+\/updates\/type\/fixed"/);
  assert.match(fixed, /href="\/updates\/category\/tools\/type\/fixed"/);
  const tools = (await getPage(base, "/updates/category/tools", PAGE)).text;
  assert.equal(countEntries(tools), 8);
  assert.match(tools, /href="\/updates\/category\/tools\/type\/new"/);
  const both = (await getPage(base, "/updates/category/tools/type/fixed", PAGE))
    .text;
  assert.equal(countEntries(both), 4);
  assert.match(
    both,
    /href="http:\/\/127\.0\.0\.1:\d+\/updates\/category\/tools\/type\/fixed"/,
  );
  assert.match(
    both,
    /<title>Latest updates · Tools · Fixed · Project Hub<\/title>/,
  );
});

test("updates addresses ending in page 1 redirect and bad ones are not found", async () => {
  seedUpdates();
  for (const [from, to] of [
    ["/updates/page/1", "/updates"],
    ["/updates/type/fixed/page/1", "/updates/type/fixed"],
    [
      "/updates/category/tools/type/new/page/1",
      "/updates/category/tools/type/new",
    ],
  ]) {
    const res = await fetch(base + from, { redirect: "manual" });
    assert.equal(res.status, 301, from);
    assert.equal(res.headers.get("location"), to);
  }
  for (const bad of [
    "/updates/type/Fixed",
    "/updates/type/nope",
    "/updates/category/nope",
    "/updates/page/3",
    "/updates/page/0",
    "/updates/page/01",
    "/updates/category/nope/page/1",
    "/updates/type/nope/page/1",
    "/updates/type/fixed/page/2",
  ]) {
    assert.equal(
      (await fetch(base + bad, { redirect: "manual" })).status,
      404,
      bad,
    );
  }
});

test("updates with no matches shows the empty message and the header marks the current page", async () => {
  seedUpdates();
  const res = await fetch(base + "/updates/category/empty");
  assert.equal(res.status, 200);
  assert.match(await res.text(), /No updates match these filters\./);
  const updates = (await getPage(base, "/updates", PAGE)).text;
  assert.match(
    updates,
    /<a href="\/updates" class="pub-nav-link" aria-current="page">Updates<\/a>/,
  );
  assert.doesNotMatch(
    updates,
    /<a href="\/" class="pub-nav-link[^"]*" aria-current/,
  );
  const home = (await getPage(base, "/", PAGE)).text;
  assert.match(
    home,
    /<a href="\/" class="pub-nav-link[^"]*" aria-current="page">Projects<\/a>/,
  );
});

test('the header uses aria-current="page" only on the exact page and "true" elsewhere in a section', async () => {
  seed();
  const navLinks = (html) => ({
    projects: (html.match(
      /<a href="\/" class="pub-nav-link[^"]*"([^>]*)>Projects<\/a>/,
    ) || [])[1],
    categories: (html.match(
      /<a href="\/categories" class="pub-nav-link"([^>]*)>Categories<\/a>/,
    ) || [])[1],
    updates: (html.match(
      /<a href="\/updates" class="pub-nav-link"([^>]*)>Updates<\/a>/,
    ) || [])[1],
  });
  const cases = [
    ["/", ' aria-current="page"', ""],
    ["/page/2", ' aria-current="true"', ""],
    ["/category/tools", "", ""],
    ["/project/p01", ' aria-current="true"', ""],
    ["/updates", "", ' aria-current="page"'],
    ["/updates/category/tools", "", ' aria-current="true"'],
    ["/updates/type/new", "", ' aria-current="true"'],
  ];
  for (const [url, projects, updates] of cases) {
    const links = navLinks((await getPage(base, url, PAGE)).text);
    assert.equal(links.projects, projects, `${url} projects`);
    assert.equal(
      links.categories,
      url === "/category/tools" ? ' aria-current="true"' : "",
      `${url} categories`,
    );
    assert.equal(links.updates, updates, `${url} updates`);
  }
});
