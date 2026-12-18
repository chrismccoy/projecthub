const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { getPage } = require("./support/pages");

let app;
let base;

before(async () => {
  app = await h.startApp();
  base = app.base;
});
after(() => app.close());
beforeEach(() =>
  h.seedDb({
    projects: [{ id: "p1", name: "Alpha", slug: "alpha" }],
    changelogs: [
      { id: "c1", projectId: "p1", version: "1.0.0", date: "2026-01-01" },
    ],
  }),
);

test("every public page has the trigger and the dialog", async () => {
  for (const p of [
    "/",
    "/categories",
    "/updates",
    "/project/alpha",
    "/search/x",
    "/no-such-page",
  ]) {
    const body = (await getPage(base, p)).text;
    assert.match(body, /data-search-open/, p);
    assert.match(body, /id="search-palette"/, p);
    assert.match(body, /src="\/js\/search-palette\.js"/, p);
  }
});

test("admin pages do not", async () => {
  const body = (await getPage(base, "/admin/login")).text;
  assert.match(body, /<form/);
  assert.doesNotMatch(body, /data-search-open/);
  assert.doesNotMatch(body, /id="search-palette"/);
  assert.doesNotMatch(body, /search-palette\.js/);
});

test("trigger works without JavaScript", async () => {
  const body = (await getPage(base, "/")).text;
  const trigger = body.match(
    /<a href="\/search"[^>]*data-search-open[^>]*>/,
  )[0];
  assert.match(trigger, /class="search-trigger"/);
  assert.match(trigger, /aria-label="Search"/);
  assert.match(trigger, /aria-keyshortcuts="Control\+K Meta\+K"/);
  assert.match(body, /<form method="get" action="\/search" role="search"/);
  assert.match(body, /<input id="search-input" name="q" type="search"/);
});

test("dialog carries the endpoint urls", async () => {
  const body = (await getPage(base, "/")).text;
  assert.match(body, /data-json-url="\/search\.json"/);
  assert.match(body, /data-term-url="\/random\/term"/);
  assert.match(body, /data-search-url="\/search"/);
});

test("dice is a link to /random", async () => {
  const body = (await getPage(base, "/")).text;
  assert.match(body, /<a href="\/random" data-search-dice /);
  assert.match(body, /fa-dice/);
});

test("projects nav link is hidden below sm, the others are not", async () => {
  const body = (await getPage(base, "/")).text;
  assert.match(
    body,
    /<a href="\/" class="pub-nav-link hidden sm:inline-flex"[^>]*>Projects<\/a>/,
  );
  assert.match(
    body,
    /<a href="\/categories" class="pub-nav-link"[^>]*>Categories<\/a>/,
  );
  assert.match(
    body,
    /<a href="\/updates" class="pub-nav-link"[^>]*>Updates<\/a>/,
  );
});

test("accessibility attributes on the trigger and dialog", async () => {
  const body = (await getPage(base, "/")).text;
  assert.match(
    body,
    /<form method="get" action="\/search" role="search" aria-label="Search"/,
  );
  assert.match(
    body,
    /data-search-close aria-label="Close search \(Esc\)"[^>]*>Esc<\/button>/,
  );
  assert.match(body, /<ul role="list" aria-label="Recent searches"/);
});

test("combobox controls the listbox and dialog buttons are type=button", async () => {
  const body = (await getPage(base, "/")).text;
  const controls = body.match(
    /id="search-input"[^>]*aria-controls="([^"]+)"/,
  )[1];
  assert.match(body, new RegExp(`id="${controls}" role="listbox"`));
  const dialog = body.match(/<dialog id="search-palette"[\s\S]*?<\/dialog>/)[0];
  const buttons = dialog.match(/<button\b[^>]*>/g);
  assert.ok(buttons.length >= 3);
  for (const b of buttons) assert.match(b, /type="button"/);
});
