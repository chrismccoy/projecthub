const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const h = require("./helpers");

const MAX_CLASSES = 4;

let app;
let client;
before(async () => {
  app = await h.startApp();
  client = new h.Client(app.base);
  h.seedDb({
    categories: [{ id: "c1", name: "Tools", slug: "tools" }],
    projects: [
      {
        id: "p1",
        name: "Rapid",
        slug: "rapid",
        categoryId: "c1",
        published: 1,
        featured: 1,
      },
      {
        id: "p2",
        name: "Second",
        slug: "second",
        categoryId: "c1",
        published: 1,
      },
      { id: "p3", name: "Third", slug: "third", published: 1 },
    ],
    features: [
      {
        id: "f1",
        projectId: "p1",
        title: "Core",
        content: "Hello [link](https://example.com)",
        videoUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ",
        screenshots: [],
      },
      {
        id: "f2",
        projectId: "p3",
        title: "Clip",
        content: "Body",
        videoUrl: "/uploads/videos/clip.mp4",
        screenshots: [],
      },
    ],
    changelogs: [
      {
        id: "l1",
        projectId: "p1",
        version: "1.2",
        type: "New",
        date: "2026-01-03",
        title: "Third",
        content: "Body",
      },
      {
        id: "l2",
        projectId: "p1",
        version: "1.1",
        type: "Improved",
        date: "2026-01-02",
        title: "Second",
        content: "Body",
      },
      {
        id: "l3",
        projectId: "p1",
        version: "1.0",
        type: "Fixed",
        date: "2026-01-01",
        title: "First",
        content: "Body",
      },
    ],
  });
});
after(async () => {
  await app.close();
});

const longChains = (html) =>
  [...html.matchAll(/class="([^"]*)"/g)]
    .map((m) => m[1].trim())
    .filter((value) => value.split(/\s+/).length > MAX_CLASSES);

const assertShortChains = async (urls) => {
  for (const url of urls) {
    const page = await client.get(url);
    assert.equal(page.status, url === "/no-such-page" ? 404 : 200, url);
    assert.deepEqual(longChains(page.text), [], url);
  }
};

test(`public pages have no class list longer than ${MAX_CLASSES} classes`, async () => {
  await assertShortChains([
    "/",
    "/categories",
    "/category/tools",
    "/featured",
    "/updates",
    "/search/rapid",
    "/search",
    "/search/zzzz",
    "/project/rapid",
    "/project/third",
    "/no-such-page",
    "/admin/login",
  ]);
});

test(`admin pages have no class list longer than ${MAX_CLASSES} classes`, async () => {
  await h.login(client);
  await assertShortChains([
    "/admin/projects",
    "/admin/projects/featured",
    "/admin/projects/new",
    "/admin/projects/edit/p1",
    "/admin/categories/manage",
    "/admin/categories/new",
    "/admin/categories/edit/c1",
    "/admin/features/manage/p1",
    "/admin/features/edit/f1",
    "/admin/features/edit/f2",
    "/admin/changelogs/manage/p1",
    "/admin/changelogs/edit/l1",
    "/admin/settings",
  ]);
});

test(`client scripts set no class list longer than ${MAX_CLASSES} classes`, () => {
  const jsDir = path.join(__dirname, "..", "public", "js");
  const files = fs
    .readdirSync(jsDir, { recursive: true })
    .filter((file) => file.endsWith(".js"));
  for (const file of files) {
    const source = fs.readFileSync(path.join(jsDir, file), "utf8");
    const assigned = [
      ...source.matchAll(/(?:className\s*=|class:|el\('\w+',)\s*'([^']*)'/g),
    ].map((m) => m[1]);
    assert.deepEqual(
      assigned.filter(
        (value) => value.trim().split(/\s+/).length > MAX_CLASSES,
      ),
      [],
      file,
    );
  }
});
