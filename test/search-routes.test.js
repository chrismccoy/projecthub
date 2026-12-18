const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { getPage } = require("./support/pages");
const { publicPaths } = require("../utils/publicPaths");
const { categoryColorClasses } = require("../utils/categoryIcons");
const { statement } = require("../database/connection");

let app;
let base;

before(async () => {
  app = await h.startApp();
  base = app.base;
});
after(() => app.close());
beforeEach(() => h.seedDb());

const published = (n, prefix, extra = {}) => {
  const projects = [];
  const changelogs = [];
  for (let i = 1; i <= n; i++) {
    const id = `${prefix}${i}`;
    projects.push({ id, name: `${prefix} ${i}`, slug: id, ...extra });
    changelogs.push({
      id: `c-${id}`,
      projectId: id,
      version: "1.0.0",
      date: "2026-01-01",
    });
  }
  return { projects, changelogs };
};

test("search.json shape and caps", async () => {
  const data = published(10, "widget", { categoryId: "k" });
  h.seedDb({
    categories: [{ id: "k", name: "Widgets", slug: "widgets" }],
    ...data,
  });
  const res = await getPage(base, "/search.json?q=widget", { raw: true });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.match(res.headers.get("x-robots-tag"), /noindex/);
  const body = await res.json();
  assert.equal(body.projects.length, 8);
  for (const p of body.projects) assert.match(p.url, /^\/project\//);
  assert.equal(body.categories.length, 1);
  assert.equal(body.categories[0].url, "/category/widgets");
  assert.equal(body.categories[0].count, 10);
  assert.equal(body.projects[0].category.url, "/category/widgets");
});

test("search.json empty query", async () => {
  h.seedDb(published(3, "a"));
  assert.deepEqual(
    await (await getPage(base, "/search.json?q=", { raw: true })).json(),
    { projects: [], categories: [] },
  );
  assert.deepEqual(
    await (await getPage(base, "/search.json?q=a&q=b", { raw: true })).json(),
    { projects: [], categories: [] },
  );
});

test("search.json classes come from the allow-lists", async () => {
  h.seedDb({
    categories: [{ id: "k", name: "Evil", slug: "evil" }],
    ...published(1, "evil", { categoryId: "k" }),
  });
  statement("UPDATE categories SET icon = ?, color = ?").run(
    'x" onmouseover',
    "evil",
  );
  const body = await (
    await getPage(base, "/search.json?q=evil", { raw: true })
  ).json();
  for (const c of [body.categories[0], body.projects[0].category]) {
    assert.equal(c.iconClass, "fa-solid fa-folder");
    assert.equal(c.colorClass, categoryColorClasses("indigo"));
  }
});

test("search.json escapes nothing it should not", async () => {
  h.seedDb({
    projects: [{ id: "x", name: "<b>x</b>", slug: "x" }],
    changelogs: [
      { id: "c", projectId: "x", version: "1.0.0", date: "2026-01-01" },
    ],
  });
  const body = await (
    await getPage(base, "/search.json?q=" + encodeURIComponent("<b>"), {
      raw: true,
    })
  ).json();
  assert.equal(body.projects[0].name, "<b>x</b>");
});

test("random redirects to a published project", async () => {
  h.seedDb({
    ...published(3, "pub"),
    projects: [
      ...published(3, "pub").projects,
      { id: "draft", name: "Draft", slug: "draft" },
    ],
  });
  for (let i = 0; i < 30; i++) {
    const res = await getPage(base, "/random", { raw: true });
    assert.equal(res.status, 302);
    assert.match(res.headers.get("location"), /^\/project\//);
    assert.notEqual(res.headers.get("location"), "/project/draft");
    assert.match(res.headers.get("cache-control"), /no-store/);
    assert.match(res.headers.get("x-robots-tag"), /noindex/);
  }
  h.seedDb();
  const empty = await getPage(base, "/random", { raw: true });
  assert.equal(empty.status, 302);
  assert.equal(empty.headers.get("location"), "/");
});

test("random term", async () => {
  h.seedDb(published(3, "quokka"));
  const res = await getPage(base, "/random/term", { raw: true });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.match(res.headers.get("x-robots-tag"), /noindex/);
  assert.equal((await res.json()).term, "quokka");
  h.seedDb();
  assert.deepEqual(
    await (await getPage(base, "/random/term", { raw: true })).json(),
    { term: null },
  );
});

test("search page", async () => {
  h.seedDb(published(3, "invoice"));
  const res = await getPage(base, "/search/inv", { raw: true });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(html, /rel="canonical"/);
  assert.match(html, /<title>Search: inv · /);
  assert.match(html, /name="q" value="inv"/);
  assert.equal(
    (html.match(/<a href="\/project\/[^"]*" class="project-card-link/g) || [])
      .length,
    3,
  );
  assert.equal(
    (html.match(/class="project-card project-card-linked"/g) || []).length,
    3,
  );
  assert.doesNotMatch(html, /<ul class="mt-2 grid/);

  const xss = await (
    await getPage(base, "/search/%3Cscript%3E", { raw: true })
  ).text();
  assert.doesNotMatch(xss, /<script>/);
  assert.match(xss, /value="&lt;script&gt;"/);
  assert.match(xss, /No projects or categories match '&lt;script&gt;'/);

  for (const path of ["/search", "/search/"]) {
    const empty = await getPage(base, path, { raw: true });
    assert.equal(empty.status, 200);
    const text = await empty.text();
    assert.match(text, /Search projects and categories/);
    assert.doesNotMatch(text, /id="search-projects"/);
    assert.match(text, /<title>Search · /);
  }

  const long = await (
    await getPage(base, "/search/" + "z".repeat(150), { raw: true })
  ).text();
  assert.match(long, new RegExp(`value="${"z".repeat(100)}"`));
  assert.doesNotMatch(long, /z{101}/);
});

test("search page shows project cards and category cards", async () => {
  h.seedDb({
    categories: [{ id: "k", name: "Invoicing", slug: "invoicing" }],
    ...published(2, "invoice", { categoryId: "k" }),
  });
  const html = await (await getPage(base, "/search/inv", { raw: true })).text();
  assert.equal(
    (html.match(/class="project-card project-card-linked"/g) || []).length,
    2,
  );
  assert.match(html, /href="\/category\/invoicing" class="project-card group"/);
  assert.match(html, /View category/);
  assert.match(html, /View project/);
  assert.match(html, /v1\.0\.0/);
  assert.ok(
    html.indexOf('id="search-projects"') <
      html.indexOf('id="search-categories"'),
  );
});

test("search page keeps rank order", async () => {
  h.seedDb({
    projects: [
      { id: "a", name: "My zed", slug: "a" },
      { id: "b", name: "Zed one", slug: "b" },
    ],
    changelogs: [
      { id: "ca", projectId: "a", version: "1.0.0", date: "2026-01-01" },
      { id: "cb", projectId: "b", version: "1.0.0", date: "2026-01-01" },
    ],
  });
  const html = await (await getPage(base, "/search/zed", { raw: true })).text();
  assert.ok(
    html.indexOf('href="/project/b"') < html.indexOf('href="/project/a"'),
  );
});

test("search cards show the Featured label only for featured projects", async () => {
  const data = published(2, "gizmo");
  data.projects[0].featured = true;
  h.seedDb(data);
  const html = await (
    await getPage(base, "/search/gizmo", { raw: true })
  ).text();
  const cards = html.split('class="project-card project-card-linked"').slice(1);
  assert.equal(cards.length, 2);
  const featured = cards.find(
    (card) =>
      card.includes('href="/project/gizmo1"') || card.includes("gizmo 1"),
  );
  const plain = cards.find((card) => card.includes("gizmo 2"));
  assert.match(featured, /Featured/);
  assert.doesNotMatch(plain, /Featured/);
});

test("search redirect is safe", async () => {
  const crlf = await getPage(base, "/search?q=%0d%0aX", { raw: true });
  assert.equal(crlf.status, 301);
  const location = crlf.headers.get("location");
  assert.match(location, /^\/search\//);
  assert.doesNotMatch(location, /[\r\n]/);
  const evil = await getPage(base, "/search?q=//evil.com", { raw: true });
  assert.equal(evil.status, 301);
  assert.equal(evil.headers.get("location"), "/search/%2F%2Fevil.com");
});

test("search page decodes an encoded slash", async () => {
  h.seedDb({
    projects: [{ id: "x", name: "a/b tool", slug: "x" }],
    changelogs: [
      { id: "c", projectId: "x", version: "1.0.0", date: "2026-01-01" },
    ],
  });
  const res = await getPage(base, "/search/a%2Fb", { raw: true });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<title>Search: a\/b · /);
  assert.match(html, /href="\/project\/x"/);
});

test("search with a query string redirects to the clean address", async () => {
  const res = await getPage(base, "/search?q=dark%20mode", { raw: true });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "/search/dark%20mode");
  for (const path of ["/search?q=", "/search?q=%20%20", "/search?q=a&q=b"]) {
    const empty = await getPage(base, path, { raw: true });
    assert.equal(empty.status, 301, path);
    assert.equal(empty.headers.get("location"), "/search", path);
  }
  const long = await getPage(base, "/search?q=" + "z".repeat(150), {
    raw: true,
  });
  assert.equal(long.headers.get("location"), "/search/" + "z".repeat(100));
});

test("search for the word random-term is a normal search page", async () => {
  h.seedDb(published(1, "random-term"));
  const res = await getPage(base, "/search/random-term", { raw: true });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /html/);
  const html = await res.text();
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /href="\/project\/random-term1"/);
});

test("search page caps projects at 50", async () => {
  h.seedDb(published(51, "item"));
  const html = await (
    await getPage(base, "/search/item", { raw: true })
  ).text();
  assert.equal(
    (html.match(/<a href="\/project\/[^"]*" class="project-card-link/g) || [])
      .length,
    50,
  );
  assert.match(
    html,
    /Showing the first 50 matches\. Try more words to narrow it down\./,
  );
  const few = await (
    await getPage(base, "/search/item%201", { raw: true })
  ).text();
  assert.doesNotMatch(few, /Showing the first 50/);
});

test("publicPaths.search", () => {
  assert.equal(publicPaths.search("a b"), "/search/a%20b");
  assert.equal(publicPaths.search("a/b"), "/search/a%2Fb");
  assert.equal(publicPaths.search(), "/search");
  assert.equal(publicPaths.search(""), "/search");
  assert.equal(publicPaths.randomTerm(), "/random/term");
});
