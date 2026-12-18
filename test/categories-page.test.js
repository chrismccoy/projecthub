const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { cssRule } = require("./support/css");
const { getPage } = require("./support/pages");
const { publicPaths } = require("../utils/publicPaths");

let app;
let base;

const PAGE = { redirect: "follow", expect: 200 };

const cards = (html) =>
  [
    ...html.matchAll(
      /<a href="\/category\/([^"]+)" class="project-card group">([\s\S]*?)<\/a>/g,
    ),
  ].map((m) => ({
    slug: m[1],
    html: m[2],
  }));

const published = (n, categoryId, prefix) => {
  const projects = [];
  const changelogs = [];
  for (let i = 1; i <= n; i++) {
    const id = `${prefix}${i}`;
    projects.push({ id, name: id, slug: id, categoryId });
    changelogs.push({
      id: `c-${id}`,
      projectId: id,
      version: "1.0.0",
      date: "2026-01-01",
    });
  }
  return { projects, changelogs };
};

const seed = () => {
  const sets = [
    published(3, "c-b", "b"),
    published(3, "c-a", "a"),
    published(1, "c-one", "o"),
    published(3, "c-z", "z"),
  ];
  h.seedDb({
    categories: [
      {
        id: "c-b",
        name: "Beta",
        slug: "beta",
        icon: "rocket",
        color: "rose",
        description: "Fast <b>things</b> & more",
      },
      { id: "c-a", name: "alpha", slug: "alpha", icon: "code", color: "amber" },
      {
        id: "c-one",
        name: "Solo <i>x</i>",
        slug: "solo",
        icon: 'x" onmouseover="alert(1)',
        color: "bad color",
      },
      { id: "c-z", name: "Zed", slug: "zed", icon: "bug", color: "sky" },
      { id: "c-empty", name: "Empty", slug: "empty" },
      { id: "c-draft", name: "Drafts", slug: "drafts" },
    ],
    projects: [
      ...sets.flatMap((s) => s.projects),
      { id: "draft1", name: "Draft", slug: "draft1", categoryId: "c-draft" },
      { id: "draft2", name: "Feature only", slug: "draft2", categoryId: "c-z" },
      { id: "draft3", name: "Draft3", slug: "draft3", categoryId: "c-z" },
    ],
    changelogs: sets.flatMap((s) => s.changelogs),
    features: [{ id: "f-z", projectId: "draft2", title: "F", content: "x" }],
  });
};

before(async () => {
  seed();
  app = await h.startApp();
  base = app.base;
});
after(() => app.close());

test("publicPaths builds the categories address", () => {
  assert.equal(publicPaths.categories(), "/categories");
});

test("categories are ordered by published project count, then name ignoring case", async () => {
  const html = (await getPage(base, "/categories", PAGE)).text;
  assert.deepEqual(
    cards(html).map((c) => c.slug),
    ["zed", "alpha", "beta", "solo"],
  );
});

test("unpublished projects are not counted and categories without published projects are hidden", async () => {
  const html = (await getPage(base, "/categories", PAGE)).text;
  assert.doesNotMatch(html, /href="\/category\/(empty|drafts)"/);
  const zed = cards(html).find((c) => c.slug === "zed");
  assert.match(
    zed.html,
    /<span class="category-card-count"><span class="category-card-number">4<\/span> <span class="category-card-unit">projects<\/span><\/span>/,
  );
});

test("counts use project for one and projects otherwise", async () => {
  const found = cards((await getPage(base, "/categories", PAGE)).text);
  assert.match(
    found.find((c) => c.slug === "solo").html,
    /category-card-number">1<\/span> <span class="category-card-unit">project<\/span>/,
  );
  assert.match(
    found.find((c) => c.slug === "alpha").html,
    /category-card-number">3<\/span> <span class="category-card-unit">projects<\/span>/,
  );
});

test("name and description are escaped and the description shows only when set", async () => {
  const found = cards((await getPage(base, "/categories", PAGE)).text);
  const beta = found.find((c) => c.slug === "beta");
  assert.match(beta.html, /Fast &lt;b&gt;things&lt;\/b&gt; &amp; more/);
  assert.doesNotMatch(beta.html, /<b>things<\/b>/);
  assert.match(
    found.find((c) => c.slug === "solo").html,
    /Solo &lt;i&gt;x&lt;\/i&gt;/,
  );
  assert.doesNotMatch(
    found.find((c) => c.slug === "alpha").html,
    /category-card-desc/,
  );
  assert.match(beta.html, /category-card-desc/);
});

test("icon and color classes only come from the lists and the icon is hidden from assistive tech", async () => {
  const html = (await getPage(base, "/categories", PAGE)).text;
  const found = cards(html);
  assert.match(
    found.find((c) => c.slug === "beta").html,
    /class="project-card-cover category-card-cover bg-rose-100 text-rose-700" aria-hidden="true"><i class="fa-solid fa-rocket" aria-hidden="true"><\/i>/,
  );
  assert.match(
    found.find((c) => c.slug === "alpha").html,
    /bg-amber-100 text-amber-800/,
  );
  const solo = found.find((c) => c.slug === "solo").html;
  assert.match(solo, /fa-solid fa-folder/);
  assert.match(solo, /bg-indigo-100 text-indigo-700/);
  assert.doesNotMatch(html, /onmouseover|bad color/);
});

test("title, heading, subtitle, canonical and nav on the categories page", async () => {
  const html = (await getPage(base, "/categories", PAGE)).text;
  assert.match(html, /<title>Categories · Project Hub<\/title>/);
  assert.match(html, /<h1[^>]*>Categories<\/h1>/);
  assert.match(html, /Browse projects by what they help you do\./);
  assert.match(
    html,
    new RegExp(`<link rel="canonical" href="${base}/categories">`),
  );
  assert.match(
    html,
    /<a href="\/categories" class="pub-nav-link" aria-current="page">Categories<\/a>/,
  );
  assert.match(html, /<a href="\/" class="pub-nav-link[^"]*">Projects<\/a>/);
  const nav = [
    ...html.matchAll(/class="pub-nav-link[^"]*"[^>]*>([^<]+)</g),
  ].map((m) => m[1]);
  assert.deepEqual(nav, ["Projects", "Categories", "Updates"]);
});

test("the page has one JSON-LD block with a website and an ordered list of categories", async () => {
  const html = (await getPage(base, "/categories", PAGE)).text;
  const found = [
    ...html.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ];
  assert.equal(found.length, 1);
  assert.doesNotMatch(found[0][1], /[<>&]/);
  const graph = JSON.parse(found[0][1])["@graph"];
  assert.deepEqual(
    graph.map((n) => n["@type"]),
    ["WebSite", "CollectionPage"],
  );
  const page = graph[1];
  assert.equal(page.url, `${base}/categories`);
  assert.equal(page.name, "Categories · Project Hub");
  assert.equal(page.description, "Browse projects by what they help you do.");
  const home = (await getPage(base, "/", PAGE)).text;
  const homeSite = JSON.parse(
    [
      ...home.matchAll(
        /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
      ),
    ][0][1],
  )["@graph"][0];
  assert.deepEqual(graph[0], homeSite);
  assert.equal(
    graph[0].description,
    "Pick a project to see its features and full version history.",
  );
  assert.equal(page.mainEntity["@type"], "ItemList");
  assert.deepEqual(
    page.mainEntity.itemListElement.map((i) => [i.position, i.name, i.url]),
    [
      [1, "Zed", `${base}/category/zed`],
      [2, "alpha", `${base}/category/alpha`],
      [3, "Beta", `${base}/category/beta`],
      [4, "Solo <i>x</i>", `${base}/category/solo`],
    ],
  );
});

test("each card is one link with no nested links", async () => {
  const html = (await getPage(base, "/categories", PAGE)).text;
  const grid = html.match(
    /<div[^>]*class="project-grid[^"]*"[\s\S]*?<\/main>/,
  )[0];
  assert.equal((grid.match(/<a /g) || []).length, 4);
  assert.match(grid, /View category/);
});

test("the header nav marks Categories current on category pages, Projects stays plain there", async () => {
  const links = (html) => ({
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
    ["/", ' aria-current="page"', "", ""],
    ["/categories", "", ' aria-current="page"', ""],
    ["/category/alpha", "", ' aria-current="true"', ""],
    ["/project/a1", ' aria-current="true"', "", ""],
    ["/updates", "", "", ' aria-current="page"'],
    ["/no-such-page", "", "", ""],
  ];
  for (const [url, projects, categories, updates] of cases) {
    const found = links(
      (
        await getPage(base, url, {
          ...PAGE,
          expect: url === "/no-such-page" ? 404 : 200,
        })
      ).text,
    );
    assert.equal(found.projects, projects, `${url} projects`);
    assert.equal(found.categories, categories, `${url} categories`);
    assert.equal(found.updates, updates, `${url} updates`);
  }
});

test("the brand name cannot wrap and the mark is hidden on phones", async () => {
  for (const p of ["/", "/categories", "/updates"]) {
    const html = (await getPage(base, p, PAGE)).text;
    assert.match(html, /<a href="\/" class="brand-link[^"]*"[^>]*>/, p);
  }
  assert.match(cssRule("brand-link"), /white-space:nowrap/);
});

test("the public header hides the logo mark below sm and the admin header keeps it", async () => {
  const html = (await getPage(base, "/categories", PAGE)).text;
  const header = html.match(/<header[\s\S]*?<\/header>/)[0];
  assert.match(header, /<span class="brand-mark hidden sm:grid">/);
  const login = (await getPage(base, "/admin/login", PAGE)).text;
  assert.doesNotMatch(login, /class="brand-mark hidden sm:grid"/);
});

test("with no published projects the page shows the empty message", async () => {
  h.seedDb({
    categories: [{ id: "c1", name: "Lonely", slug: "lonely" }],
    projects: [{ id: "p1", name: "P", slug: "p", categoryId: "c1" }],
  });
  const html = (await getPage(base, "/categories", PAGE)).text;
  assert.match(html, /No categories yet/);
  assert.equal(cards(html).length, 0);
  const found = [
    ...html.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ];
  assert.equal(found.length, 1);
  assert.deepEqual(
    JSON.parse(found[0][1])["@graph"][1].mainEntity.itemListElement,
    [],
  );
});

const jumpButton = (html) =>
  (html.match(
    /<a href="#projects" class="btn btn-inverse mt-6" data-action="jump">([\s\S]*?)<\/a>/,
  ) || [])[1];

test("the category page count button uses that category icon, the home page uses the logo icon", async () => {
  seed();
  assert.match(
    jumpButton((await getPage(base, "/category/beta", PAGE)).text),
    /class="fa-solid fa-rocket"/,
  );
  assert.match(
    jumpButton((await getPage(base, "/category/alpha", PAGE)).text),
    /class="fa-solid fa-code"/,
  );
  const bad = jumpButton((await getPage(base, "/category/solo", PAGE)).text);
  assert.match(bad, /class="fa-solid fa-folder"/);
  assert.doesNotMatch(bad, /onmouseover/);
  const home = jumpButton((await getPage(base, "/", PAGE)).text);
  assert.match(home, /class="fa-solid fa-cubes"/);
  assert.doesNotMatch(home, /fa-rocket/);
});
