const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");

const PER_PAGE = 2;
let app;

before(async () => {
  process.env.PER_PAGE = String(PER_PAGE);
  const projects = [];
  const changelogs = [];
  for (let i = 1; i <= 5; i++) {
    projects.push({ id: `p${i}`, name: `Project ${i}`, slug: `p${i}` });
    changelogs.push({
      id: `c${i}`,
      projectId: `p${i}`,
      version: "1.0.0",
      date: "2026-01-01",
    });
  }
  h.seedDb({ projects, changelogs });
  app = await h.startApp();
});
after(async () => {
  await app.close();
});

const graphOf = async (p) => {
  const res = await fetch(app.base + p);
  assert.equal(res.status, 200, p);
  const html = await res.text();
  const found = [
    ...html.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ];
  assert.equal(found.length, 1);
  return JSON.parse(found[0][1])["@graph"].find(
    (node) => node["@type"] === "CollectionPage",
  );
};

test("page 2 numbers its list items after the first page and names the page", async () => {
  const first = await graphOf("/");
  assert.deepEqual(
    first.mainEntity.itemListElement.map((item) => item.position),
    [1, 2],
  );
  const second = await graphOf("/page/2");
  assert.equal(second.mainEntity.itemListElement[0].position, PER_PAGE + 1);
  assert.deepEqual(
    second.mainEntity.itemListElement.map((item) => item.position),
    [3, 4],
  );
  assert.equal(second.name, "Page 2 · Project Hub");
  assert.equal(second.url, `${app.base}/page/2`);
  const third = await graphOf("/page/3");
  assert.equal(third.mainEntity.itemListElement.length, 1);
  assert.equal(third.mainEntity.itemListElement[0].position, 5);
});
