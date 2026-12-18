const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { getPage } = require("./support/pages");
const projectService = require("../services/projectService");

let app;

before(async () => {
  process.env.PER_PAGE = "2";
  app = await h.startApp();
});
after(async () => {
  await app.close();
});

const seed = (featuredIds = ["p3", "p1", "p5"]) => {
  const ids = ["p1", "p2", "p3", "p4", "p5", "hid"];
  h.seedDb({
    categories: [{ id: "k", name: "Tools", slug: "tools" }],
    projects: ids.map((id) => ({
      id,
      name: `Project ${id}`,
      slug: id,
      categoryId: "k",
      featured: [...featuredIds, "hid"].includes(id),
    })),
    changelogs: ids
      .filter((id) => id !== "hid")
      .map((id) => ({
        id: `c-${id}`,
        projectId: id,
        version: "1.0.0",
        date: "2026-01-01",
      })),
  });
};

const slugs = (html) =>
  [
    ...html.matchAll(/<a href="\/project\/([^"]+)" class="project-card-link/g),
  ].map((m) => m[1]);

test("/featured lists only published featured projects in position order and pages like home", async () => {
  seed();
  projectService.reorderProjects(["p5", "hid", "p1", "p3"], {
    featuredOnly: true,
  });
  const first = await getPage(app.base, "/featured");
  assert.equal(first.status, 200);
  assert.deepEqual(slugs(first.text), ["p5", "p1"]);
  assert.deepEqual(slugs((await getPage(app.base, "/featured/page/2")).text), [
    "p3",
  ]);
  assert.doesNotMatch(first.text, /Project hid/);
  assert.match(first.text, /Featured projects/);
  assert.match(first.text, /Hand-picked projects worth a look\./);
  assert.match(first.text, /<title>Featured · /);
  assert.match(
    (await getPage(app.base, "/featured/page/2")).text,
    /<title>Featured · Page 2 · /,
  );
  assert.match(first.text, /"@type":"CollectionPage"/);
});

test("/featured/page/1 redirects and bad pages 404", async () => {
  seed();
  const res = await getPage(app.base, "/featured/page/1");
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "/featured");
  assert.equal((await getPage(app.base, "/featured/page/3")).status, 404);
  assert.equal((await getPage(app.base, "/featured/page/abc")).status, 404);
  assert.equal((await getPage(app.base, "/featured/page/0")).status, 404);
});

test("/featured has a clean canonical link and no nav entry", async () => {
  seed();
  const first = await getPage(app.base, "/featured");
  assert.match(
    first.text,
    new RegExp(`<link rel="canonical" href="${app.base}/featured">`),
  );
  assert.match(
    (await getPage(app.base, "/featured/page/2")).text,
    new RegExp(`<link rel="canonical" href="${app.base}/featured/page/2">`),
  );
  const nav = first.text.split('<nav class="pub-nav"')[1].split("</nav>")[0];
  assert.doesNotMatch(nav, /\/featured/);
});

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

test("JSON-LD positions on /featured continue across pages", async () => {
  seed(["p1", "p2", "p3", "p4"]);
  assert.deepEqual(listItems((await getPage(app.base, "/featured")).text), [
    [1, "Project p1"],
    [2, "Project p2"],
  ]);
  assert.deepEqual(
    listItems((await getPage(app.base, "/featured/page/2")).text),
    [
      [3, "Project p3"],
      [4, "Project p4"],
    ],
  );
});

test("card badges link to /featured", async () => {
  seed();
  const html = (await getPage(app.base, "/featured")).text;
  assert.match(
    html,
    /<a href="\/featured" class="badge-featured[^"]*" aria-label="Featured projects"/,
  );
  assert.match(
    (await getPage(app.base, "/")).text,
    /<a href="\/featured" class="badge-featured[^"]*"/,
  );
  assert.match(
    (await getPage(app.base, "/project/p3")).text,
    /<span class="badge-featured badge-featured-hero">/,
  );
});

test("/featured shows the empty state when nothing is featured", async () => {
  seed([]);
  const res = await getPage(app.base, "/featured");
  assert.equal(res.status, 200);
  assert.match(res.text, /No featured projects yet\./);
  assert.equal((await getPage(app.base, "/featured/page/2")).status, 404);
});

const countButton = (html) =>
  (html.match(
    /<a href="#projects" class="btn btn-inverse mt-6" data-action="jump">([\s\S]*?)<\/a>/,
  ) || [])[1];

test("/featured has a count button with a star that jumps to the list", async () => {
  seed();
  const button = countButton((await getPage(app.base, "/featured")).text);
  assert.ok(button);
  assert.match(button, /fa-solid fa-star/);
  assert.match(button, /fa-solid fa-arrow-down/);
  assert.match(button.replace(/\s+/g, " "), / 3 featured projects /);
  assert.match(
    countButton((await getPage(app.base, "/featured/page/2")).text).replace(
      /\s+/g,
      " ",
    ),
    / 3 featured projects /,
  );
  assert.match(
    (await getPage(app.base, "/featured")).text,
    /<script src="\/js\/jump\.js" defer><\/script>/,
  );
});

test("/featured count button says project for one and is hidden for none", async () => {
  seed(["p2"]);
  assert.match(
    countButton((await getPage(app.base, "/featured")).text).replace(
      /\s+/g,
      " ",
    ),
    / 1 featured project /,
  );
  seed([]);
  const empty = (await getPage(app.base, "/featured")).text;
  assert.equal(countButton(empty), undefined);
  assert.doesNotMatch(empty, /jump\.js/);
});
