const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const {
  serializeJsonLd,
  listGraph,
  projectGraph,
  describe,
} = require("../utils/structuredData");

const ORIGIN = "https://example.com";
const byType = (graph, type) =>
  graph["@graph"].find((node) => node["@type"] === type);

test("serializeJsonLd escapes markup and line separators", () => {
  const out = serializeJsonLd({
    a: "</script><script>alert(1)</script> & \u2028\u2029",
  });
  assert.doesNotMatch(out, /[<>&\u2028\u2029]/);
  assert.equal(
    JSON.parse(out).a,
    "</script><script>alert(1)</script> & \u2028\u2029",
  );
});

test("list graph has WebSite and CollectionPage with absolute positions", () => {
  const graph = listGraph({
    origin: ORIGIN,
    appName: "Hub",
    subtitle: "Things",
    pageName: "Page 2 · Hub",
    canonicalPath: "/page/2",
    projects: [
      { name: "A", slug: "a" },
      { name: "B", slug: "b" },
    ],
    offset: 12,
    category: null,
  });
  assert.equal(graph["@context"], "https://schema.org");
  assert.deepEqual(
    graph["@graph"].map((n) => n["@type"]),
    ["WebSite", "CollectionPage"],
  );
  assert.deepEqual(byType(graph, "WebSite"), {
    "@type": "WebSite",
    "@id": "https://example.com/#website",
    name: "Hub",
    url: "https://example.com/",
    description: "Things",
  });
  assert.deepEqual(byType(graph, "CollectionPage"), {
    "@type": "CollectionPage",
    "@id": "https://example.com/page/2",
    url: "https://example.com/page/2",
    name: "Page 2 · Hub",
    isPartOf: { "@id": "https://example.com/#website" },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 13,
          url: "https://example.com/project/a",
          name: "A",
        },
        {
          "@type": "ListItem",
          position: 14,
          url: "https://example.com/project/b",
          name: "B",
        },
      ],
    },
  });
});

test("category list graph adds a breadcrumb to the category page", () => {
  const graph = listGraph({
    origin: ORIGIN,
    appName: "Hub",
    subtitle: "",
    pageName: "Tools · Hub",
    canonicalPath: "/category/tools",
    projects: [],
    category: { name: "Tools", slug: "tools" },
  });
  assert.equal(byType(graph, "WebSite").description, undefined);
  assert.deepEqual(byType(graph, "BreadcrumbList"), {
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Hub",
        item: "https://example.com/",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Tools",
        item: "https://example.com/category/tools",
      },
    ],
  });
});

test("project graph holds every available property", () => {
  const graph = projectGraph({
    origin: ORIGIN,
    appName: "Hub",
    project: { name: "Alpha", slug: "alpha" },
    category: { name: "Tools", slug: "tools" },
    feature: {
      content: "First **bold** paragraph.\n\nSecond one.",
      screenshots: ["/uploads/screenshots/a.png", "/uploads/screenshots/b.png"],
      projectLink: "https://alpha.dev",
    },
    changelogs: [{ version: "2.1.0", date: "2026-03-04" }],
  });
  assert.deepEqual(byType(graph, "SoftwareApplication"), {
    "@type": "SoftwareApplication",
    "@id": "https://example.com/project/alpha#software",
    name: "Alpha",
    url: "https://example.com/project/alpha",
    softwareVersion: "2.1.0",
    dateModified: "2026-03-04",
    applicationCategory: "Tools",
    image: [
      "https://example.com/uploads/screenshots/a.png",
      "https://example.com/uploads/screenshots/b.png",
    ],
    sameAs: "https://alpha.dev",
    description: "First bold paragraph.",
  });
  assert.deepEqual(
    byType(graph, "BreadcrumbList").itemListElement.map((i) => [
      i.position,
      i.name,
      i.item,
    ]),
    [
      [1, "Hub", "https://example.com/"],
      [2, "Tools", "https://example.com/category/tools"],
      [3, "Alpha", "https://example.com/project/alpha"],
    ],
  );
});

test("project graph omits properties without values", () => {
  const graph = projectGraph({
    origin: ORIGIN,
    appName: "Hub",
    project: { name: "Bare", slug: "bare" },
    category: null,
    feature: { content: "", screenshots: [], projectLink: "" },
    changelogs: [{ version: "1.0.0", date: "not a date" }],
  });
  assert.deepEqual(byType(graph, "SoftwareApplication"), {
    "@type": "SoftwareApplication",
    "@id": "https://example.com/project/bare#software",
    name: "Bare",
    url: "https://example.com/project/bare",
    softwareVersion: "1.0.0",
  });
  assert.equal(byType(graph, "BreadcrumbList").itemListElement.length, 2);
  const bare = projectGraph({
    origin: ORIGIN,
    appName: "Hub",
    project: { name: "Bare", slug: "bare" },
    category: null,
    feature: null,
    changelogs: [],
  });
  assert.deepEqual(Object.keys(byType(bare, "SoftwareApplication")), [
    "@type",
    "@id",
    "name",
    "url",
  ]);
  assert.doesNotMatch(JSON.stringify(graph), /null|""/);
});

test("description is the first paragraph as plain text cut at a word", () => {
  assert.equal(
    describe("# Title\n\nHello <b>x</b> &amp; y\nz\n\nNext"),
    "Hello x & y z",
  );
  const words = Array.from({ length: 60 }, () => "word").join(" ");
  const out = describe(words);
  assert.ok(out.length <= 200);
  assert.equal(out, words.slice(0, 199));
  assert.match(out, /word$/);
  assert.equal(describe("a".repeat(250)).length, 200);
  assert.equal(describe(`${"a".repeat(199)} b`), "a".repeat(199));
  assert.equal(describe(`${"a".repeat(199)}\n\nb`), "a".repeat(199));
});

let app;
let base;
const BAD = "</script><script>alert(1)</script>";

before(async () => {
  h.seedDb({
    categories: [
      { id: "c1", name: "Tools", slug: "tools" },
      { id: "c2", name: BAD, slug: "bad" },
    ],
    projects: [
      { id: "p1", name: "One", slug: "one", categoryId: "c1" },
      { id: "p2", name: BAD, slug: "bad-project", categoryId: "c2" },
    ],
    features: [
      {
        id: "f1",
        projectId: "p1",
        title: "F",
        content: "Does things.",
        screenshots: ["/uploads/screenshots/s.png"],
      },
    ],
    changelogs: [
      { id: "l1", projectId: "p1", version: "1.0.0", date: "2026-01-01" },
      { id: "l2", projectId: "p2", version: "1.0.0", date: "2026-01-01" },
    ],
  });
  app = await h.startApp();
  base = app.base;
});
after(async () => {
  await app.close();
});

const fetchHtml = async (p, status = 200) => {
  const res = await fetch(base + p);
  assert.equal(res.status, status, p);
  return res.text();
};
const blocks = (html) => [
  ...html.matchAll(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
  ),
];
const parsed = (html) => {
  const found = blocks(html);
  assert.equal(found.length, 1);
  return JSON.parse(found[0][1]);
};
const types = (data) => data["@graph"].map((n) => n["@type"]);

test("home page has one parseable JSON-LD block", async () => {
  const data = parsed(await fetchHtml("/"));
  assert.deepEqual(types(data), ["WebSite", "CollectionPage"]);
  assert.equal(data["@graph"][1]["@id"], `${base}/`);
});

test("category page adds a breadcrumb", async () => {
  const data = parsed(await fetchHtml("/category/tools"));
  assert.deepEqual(types(data), [
    "WebSite",
    "CollectionPage",
    "BreadcrumbList",
  ]);
  assert.equal(data["@graph"][1].url, `${base}/category/tools`);
});

test("project page has software and breadcrumb nodes and a canonical link", async () => {
  const html = await fetchHtml("/project/one");
  const data = parsed(html);
  assert.deepEqual(types(data), ["SoftwareApplication", "BreadcrumbList"]);
  assert.equal(data["@graph"][0].image[0], `${base}/uploads/screenshots/s.png`);
  assert.match(
    html,
    new RegExp(`<link rel="canonical" href="${base}/project/one">`),
  );
});

test("hostile names cannot close the script block", async () => {
  for (const p of ["/", "/category/bad", "/project/bad-project"]) {
    const html = await fetchHtml(p);
    const [block] = blocks(html);
    assert.doesNotMatch(block[1], /<\/script/i);
    assert.doesNotMatch(block[1], /[<>&]/);
    assert.equal(blocks(html).length, 1);
    assert.match(
      JSON.stringify(JSON.parse(block[1])),
      /<\/script><script>alert\(1\)<\/script>/,
    );
  }
});

test("updates, admin login and 404 pages have no JSON-LD", async () => {
  assert.equal(blocks(await fetchHtml("/updates")).length, 0);
  assert.equal(blocks(await fetchHtml("/admin/login")).length, 0);
  assert.equal(blocks(await fetchHtml("/project/missing", 404)).length, 0);
  assert.equal(blocks(await fetchHtml("/nope", 404)).length, 0);
});

test("description skips leading paragraphs with no text", () => {
  assert.equal(
    describe("![shot](/uploads/screenshots/a.png)\n\nReal text here."),
    "Real text here.",
  );
  assert.equal(describe("![a](/a.png)\n\n![b](/b.png)"), "");
  assert.equal(describe("<p> </p>\n\nAfter"), "After");
});

test("dates must be real calendar days", () => {
  const dated = (date) =>
    projectGraph({
      origin: ORIGIN,
      appName: "Hub",
      project: { name: "P", slug: "p" },
      category: null,
      feature: null,
      changelogs: [{ version: "1.0.0", date }],
    })["@graph"][0];
  assert.equal(dated("2026-02-28").dateModified, "2026-02-28");
  assert.equal(dated("2024-02-29").dateModified, "2024-02-29");
  assert.equal(dated("2026-03-05T10:00:00Z").dateModified, "2026-03-05");
  for (const bad of [
    "2026-02-30",
    "2026-13-01",
    "2026-00-10",
    "2026-04-31",
    "not a date",
    "2026-1-01",
  ]) {
    assert.equal("dateModified" in dated(bad), false, bad);
  }
});
