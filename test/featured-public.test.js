const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { getPage } = require("./support/pages");
const projectService = require("../services/projectService");

const PER_PAGE = 2;
let app;

before(async () => {
  process.env.PER_PAGE = String(PER_PAGE);
  app = await h.startApp();
});
after(async () => {
  await app.close();
});

const seed = () => {
  const ids = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"];
  h.seedDb({
    categories: [{ id: "k", name: "Tools", slug: "tools" }],
    projects: [
      ...ids.map((id) => ({
        id,
        name: `Project ${id}`,
        slug: id,
        categoryId: ["p3", "p4", "p5", "p6"].includes(id) ? "k" : null,
        featured: ["p3", "p5", "p7"].includes(id),
      })),
      {
        id: "hid",
        name: "Hidden pinned",
        slug: "hid",
        categoryId: "k",
        featured: true,
      },
    ],
    changelogs: ids.map((id) => ({
      id: `c-${id}`,
      projectId: id,
      version: "1.0.0",
      date: "2026-01-01",
    })),
  });
};

const cards = (html) =>
  [
    ...html.matchAll(
      /<article class="project-card [^"]*">[\s\S]*?<a href="\/project\/([^"]+)"/g,
    ),
  ].map((m) => m[1]);

const listItems = (html) => {
  const found = [
    ...html.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ];
  const page = JSON.parse(found[0][1])["@graph"].find(
    (node) => node["@type"] === "CollectionPage",
  );
  return page.mainEntity.itemListElement.map((item) => [
    item.position,
    item.name,
  ]);
};

test("pinned projects lead page 1 and page 2, then only the other projects are paged", async () => {
  seed();
  assert.deepEqual(cards((await getPage(app.base, "/")).text), [
    "p3",
    "p5",
    "p7",
    "p1",
    "p2",
  ]);
  assert.deepEqual(cards((await getPage(app.base, "/page/2")).text), [
    "p3",
    "p5",
    "p7",
    "p4",
    "p6",
  ]);
  assert.deepEqual(cards((await getPage(app.base, "/page/3")).text), [
    "p3",
    "p5",
    "p7",
    "p8",
  ]);
});

test("paging counts only the non-featured projects and 404s past the end", async () => {
  seed();
  const first = (await getPage(app.base, "/")).text;
  assert.match(first, /href="\/page\/3"/);
  assert.doesNotMatch(first, /href="\/page\/4"/);
  assert.equal((await getPage(app.base, "/page/4")).status, 404);
  assert.equal((await getPage(app.base, "/page/1")).status, 301);
  assert.equal(
    (await getPage(app.base, "/page/1")).headers.get("location"),
    "/",
  );
});

test("pinned order follows the dashboard order", async () => {
  seed();
  projectService.reorderProjects(["p7", "hid", "p3", "p5"], {
    featuredOnly: true,
  });
  assert.deepEqual(cards((await getPage(app.base, "/")).text).slice(0, 3), [
    "p7",
    "p3",
    "p5",
  ]);
  assert.deepEqual(
    cards((await getPage(app.base, "/page/2")).text).slice(0, 3),
    ["p7", "p3", "p5"],
  );
});

test("a category page pins only that category's featured projects", async () => {
  seed();
  assert.deepEqual(cards((await getPage(app.base, "/category/tools")).text), [
    "p3",
    "p5",
    "p4",
    "p6",
  ]);
  assert.equal((await getPage(app.base, "/category/tools/page/2")).status, 404);
});

test("an unpublished featured project is not shown anywhere on the list", async () => {
  seed();
  for (const p of ["/", "/page/2", "/page/3", "/category/tools"]) {
    assert.ok(!cards((await getPage(app.base, p)).text).includes("hid"), p);
  }
});

test("pinned cards carry the Featured badge and the other cards do not", async () => {
  seed();
  const html = (await getPage(app.base, "/")).text;
  assert.equal((html.match(/class="badge-featured/g) || []).length, 3);
  assert.match(html, /fa-solid fa-thumbtack/);
  const pinned = html.split('<article class="project-card ').slice(1);
  assert.deepEqual(
    pinned.map((chunk) => chunk.includes("badge-featured")),
    [true, true, true, false, false],
  );
});

test("the banner count includes featured projects", async () => {
  seed();
  assert.match((await getPage(app.base, "/")).text, /8 projects/);
  assert.match((await getPage(app.base, "/page/2")).text, /8 projects/);
  assert.match(
    (await getPage(app.base, "/category/tools")).text,
    /4 projects in Tools/,
  );
});

test("a first page with only featured projects shows the pinned block and no pager or empty message", async () => {
  h.seedDb({
    projects: [
      { id: "a", name: "Alpha", slug: "a", featured: true },
      { id: "b", name: "Beta", slug: "b", featured: true },
      { id: "c", name: "Gamma", slug: "c", featured: true },
    ],
    changelogs: ["a", "b", "c"].map((id) => ({
      id: `c-${id}`,
      projectId: id,
      date: "2026-01-01",
    })),
  });
  const html = (await getPage(app.base, "/")).text;
  assert.deepEqual(cards(html), ["a", "b", "c"]);
  assert.doesNotMatch(html, /class="pager"/);
  assert.doesNotMatch(html, /No projects published/);
  assert.match(html, /3 projects/);
  assert.equal((await getPage(app.base, "/page/2")).status, 404);
});

test("the empty message shows only when nothing is published", async () => {
  h.seedDb({
    projects: [{ id: "a", name: "Alpha", slug: "a", featured: true }],
  });
  assert.match((await getPage(app.base, "/")).text, /No projects published/);
  seed();
  assert.doesNotMatch(
    (await getPage(app.base, "/")).text,
    /No projects published/,
  );
});

test("list items put the pinned projects first and continue after them on page 2", async () => {
  seed();
  assert.deepEqual(listItems((await getPage(app.base, "/")).text), [
    [1, "Project p3"],
    [2, "Project p5"],
    [3, "Project p7"],
    [4, "Project p1"],
    [5, "Project p2"],
  ]);
  assert.deepEqual(listItems((await getPage(app.base, "/page/2")).text), [
    [1, "Project p3"],
    [2, "Project p5"],
    [3, "Project p7"],
    [6, "Project p4"],
    [7, "Project p6"],
  ]);
});

test("the project page banner shows the badge only for a featured project", async () => {
  seed();
  assert.match((await getPage(app.base, "/project/p3")).text, /badge-featured/);
  assert.doesNotMatch(
    (await getPage(app.base, "/project/p1")).text,
    /badge-featured/,
  );
});

test("the More projects suggestions do not show the badge", async () => {
  seed();
  const html = (await getPage(app.base, "/project/p1")).text;
  const more = html.slice(html.indexOf("More projects"));
  assert.match(more, /project-card/);
  assert.doesNotMatch(more, /badge-featured/);
});

const articles = (html) =>
  html
    .split('<article class="project-card ')
    .slice(1)
    .map((chunk) => chunk.split("</article>")[0]);

test("card category is a link to its category page with a folder icon", async () => {
  seed();
  const card = articles((await getPage(app.base, "/")).text).find((chunk) =>
    chunk.includes('href="/project/p3"'),
  );
  assert.match(
    card,
    /<a href="\/category\/tools"[^>]*>[\s\S]*?fa-folder[\s\S]*?Tools[\s\S]*?<\/a>/,
  );
});

test("cards contain no nested anchors", async () => {
  seed();
  for (const path of ["/", "/category/tools", "/search/project"]) {
    const found = articles((await getPage(app.base, path)).text);
    assert.ok(found.length > 0, path);
    for (const card of found) {
      assert.ok(!/<a\b(?:(?!<\/a>)[\s\S])*<a\b/.test(card), path);
    }
  }
});

test("each card has three project links, two hidden from keyboard and screen readers", async () => {
  seed();
  for (const card of articles((await getPage(app.base, "/")).text)) {
    const links = [...card.matchAll(/<a href="\/project\/[^"]+"([^>]*)>/g)].map(
      (m) => m[1],
    );
    assert.equal(links.length, 3);
    assert.equal(
      links.filter(
        (attrs) =>
          /tabindex="-1"/.test(attrs) && /aria-hidden="true"/.test(attrs),
      ).length,
      2,
    );
  }
});

test("the version and date line is not inside any link", async () => {
  seed();
  const withMeta = articles((await getPage(app.base, "/")).text).filter(
    (card) => card.includes("project-card-meta"),
  );
  assert.ok(withMeta.length > 0);
  for (const card of withMeta) {
    const outside = card.replace(/<a\b[\s\S]*?<\/a>/g, "");
    assert.match(outside, /project-card-meta/);
  }
});

test("a pinned card puts the badge in a top-right positioned element and others have none", async () => {
  seed();
  const found = articles((await getPage(app.base, "/")).text);
  const pinned = found.find((chunk) => chunk.includes('href="/project/p3"'));
  const plain = found.find((chunk) => chunk.includes('href="/project/p1"'));
  assert.match(
    pinned,
    /<span class="project-card-badge"><a href="\/featured" class="badge-featured/,
  );
  assert.doesNotMatch(plain, /badge-featured/);
  assert.doesNotMatch(plain, /project-card-badge/);
  const css = require("fs").readFileSync(
    require("path").join(
      __dirname,
      "..",
      "src",
      "css",
      "components",
      "public.css",
    ),
    "utf8",
  );
  assert.match(
    css,
    /\.project-card-badge \{\s*@apply[^;]*\babsolute\b[^;]*\bright-2\b[^;]*\btop-2\b/,
  );
});
