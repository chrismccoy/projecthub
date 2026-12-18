const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { statement } = require("../database/connection");
const settingsService = require("../services/settingsService");

const { CATEGORY_ICONS } = require("../utils/categoryIcons");
const { refreshSettings } = require("../config/runtimeSettings");

const SECRETS = [process.env.SESSION_SECRET, process.env.ADMIN_PASSWORD];
const FORM_KEYS = [
  "APP_NAME",
  "FOOTER_TEXT",
  "LOGO_ICON",
  "HOME_TITLE",
  "HOME_SUBTITLE",
  "CATEGORIES_SUBTITLE",
  "FEATURED_SUBTITLE",
  "MORE_PROJECTS",
  "PER_PAGE",
  "ADMIN_PER_PAGE",
  "CARD_CATEGORY_POSITION",
];

let app;
let serverApp;
let client;
let csrf;

const blank = () => Object.fromEntries(FORM_KEYS.map((key) => [key, ""]));
const save = (fields) =>
  client.post("/admin/settings", {
    form: { _csrf: csrf, ...blank(), ...fields },
  });
const cards = (html) =>
  (html.match(/class="project-card project-card-linked"/g) || []).length;
const rows = (html) => (html.match(/class="project-row"/g) || []).length;
const heading = (html) =>
  (html.match(/<h1 class="hero-title">([^<]*)<\/h1>/) || [])[1];
const brand = (html) =>
  (html.match(/<a href="\/" class="brand-link[\s\S]*?<\/a>/) || [""])[0];

before(async () => {
  app = await h.startApp();
  serverApp = app.app;
});
after(async () => {
  await app.close();
});
beforeEach(async () => {
  statement("DELETE FROM settings").run();
  const projects = [1, 2, 3, 4, 5].map((n) => ({
    id: `p${n}`,
    name: `P${n}`,
    slug: `p${n}`,
  }));
  const changelogs = projects.map((p) => ({
    id: `l${p.id}`,
    projectId: p.id,
    version: "1.0.0",
    date: "2026-01-01",
  }));
  h.seedDb({ projects, changelogs });
  client = new h.Client(app.base);
  csrf = await h.login(client);
  await save({});
});

test("the settings page needs a signed in admin", async () => {
  const anon = new h.Client(app.base);
  const get = await anon.get("/admin/settings");
  assert.equal(get.status, 302);
  assert.equal(get.headers.get("location"), "/admin/login");
  const post = await anon.post("/admin/settings", {
    form: { APP_NAME: "Hacked" },
  });
  assert.equal(post.status, 302);
  assert.equal(post.headers.get("location"), "/admin/login");
  assert.equal(settingsService.getSettings().APP_NAME, undefined);
});

test("saving needs a valid form token", async () => {
  const res = await client.post("/admin/settings", {
    form: { ...blank(), APP_NAME: "No token" },
  });
  assert.equal(res.status, 403);
  const wrong = await client.post("/admin/settings", {
    form: { _csrf: "wrong", ...blank(), APP_NAME: "Bad token" },
  });
  assert.equal(wrong.status, 403);
  assert.equal(settingsService.getSettings().APP_NAME, undefined);
});

test("the page has three groups, a Settings link marked current and no secrets", async () => {
  const page = await client.get("/admin/settings");
  assert.equal(page.status, 200);
  assert.match(page.text, /action="\/admin\/settings"/);
  for (const title of ["Site", "Page text", "Lists"])
    assert.match(page.text, new RegExp(`>\\s*${title}\\s*<`));
  assert.match(page.text, /<a href="\/admin\/settings" aria-current="page"/);
  assert.match(page.text, /fa-gear/);
  assert.match(
    page.text,
    /type="number" [^>]*name="PER_PAGE"[^>]*min="1" max="100"|name="PER_PAGE"[^>]*type="number"[^>]*min="1" max="100"/,
  );
  assert.match(page.text, /Leave empty to use the default: 12/);
  assert.doesNotMatch(
    page.text,
    /SESSION_SECRET|ADMIN_PASSWORD|ADMIN_USER|ADMIN_ALLOWED_IPS|TRUST_PROXY|DB_PATH|UPLOADS_DIR/,
  );
  for (const secret of SECRETS) assert.ok(!page.text.includes(secret));
  const projects = await client.get("/admin/projects");
  const link = projects.text.match(/<a href="\/admin\/settings"[^>]*>/);
  assert.ok(link);
  assert.doesNotMatch(link[0], /aria-current/);
});

test("saving redirects back with a notice and shows the saved value", async () => {
  const res = await save({ APP_NAME: "Acme" });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/admin/settings?saved=1");
  const page = await client.get("/admin/settings?saved=1");
  assert.match(page.text, /Settings saved\./);
  assert.match(page.text, /name="APP_NAME"[^>]*value="Acme"/);
  const plain = await client.get("/admin/settings");
  assert.doesNotMatch(plain.text, /Settings saved\./);
});

test("saving APP_NAME changes the public title and header on the next request", async () => {
  const before = await client.get("/");
  assert.match(before.text, /<title>Project Hub<\/title>/);
  await save({ APP_NAME: "Acme Labs" });
  const home = await client.get("/");
  assert.match(home.text, /<title>Acme Labs<\/title>/);
  assert.match(brand(home.text), /Acme Labs/);
  assert.match(home.text, /Acme Labs/);
  const admin = await client.get("/admin/projects");
  assert.match(admin.text, /Acme Labs Admin/);
  await save({});
  assert.match((await client.get("/")).text, /<title>Project Hub<\/title>/);
});

test("saving PER_PAGE changes the home page size and ADMIN_PER_PAGE the dashboard size", async () => {
  assert.equal(cards((await client.get("/")).text), 5);
  await save({ PER_PAGE: "2", ADMIN_PER_PAGE: "3" });
  assert.equal(cards((await client.get("/")).text), 2);
  assert.equal((await client.get("/page/3")).status, 200);
  assert.equal(rows((await client.get("/admin/projects")).text), 3);
  await save({});
  assert.equal(cards((await client.get("/")).text), 5);
});

test("saving MORE_PROJECTS changes the section under a project", async () => {
  const more = async () =>
    (await client.get("/project/p1")).text.includes("More projects");
  await save({ MORE_PROJECTS: "0" });
  assert.equal(await more(), false);
  await save({ MORE_PROJECTS: "3" });
  assert.equal(await more(), true);
});

test("saved subtitles show on the public pages and clearing restores the default", async () => {
  await save({
    HOME_SUBTITLE: "Mine <b>",
    CATEGORIES_SUBTITLE: "Shelf & more",
    FEATURED_SUBTITLE: "Top <picks>",
  });
  const home = await client.get("/");
  assert.match(home.text, /Mine &lt;b&gt;/);
  assert.match((await client.get("/categories")).text, /Shelf &amp; more/);
  assert.match((await client.get("/featured")).text, /Top &lt;picks&gt;/);
  await save({});
  assert.match(
    (await client.get("/")).text,
    /Pick a project to see its features/,
  );
  assert.match(
    (await client.get("/categories")).text,
    /Browse projects by what they help you do\./,
  );
  assert.match(
    (await client.get("/featured")).text,
    /Hand-picked projects worth a look\./,
  );
});

test("FOOTER_TEXT tokens are still filled in", async () => {
  await save({ APP_NAME: "Acme", FOOTER_TEXT: "By {name} in {year}" });
  const home = await client.get("/");
  assert.match(home.text, new RegExp(`By Acme in ${new Date().getFullYear()}`));
});

test("saving a setting replaces app.locals.site, and the next page and admin header show it", async () => {
  const year = new Date().getFullYear();
  await save({
    APP_NAME: "Before Co",
    FOOTER_TEXT: "{name} {year}",
    CATEGORIES_SUBTITLE: "First words",
  });
  assert.equal(serverApp.locals.site.appName, "Before Co");
  assert.equal(serverApp.locals.site.footerLine, `Before Co ${year}`);
  assert.match(
    (await client.get("/categories")).text,
    /<footer class="pub-foot">\s*Before Co \d{4}\s*<\/footer>/,
  );
  await save({
    APP_NAME: "After Co",
    FOOTER_TEXT: "{name} {year}",
    CATEGORIES_SUBTITLE: "Second words",
  });
  assert.equal(serverApp.locals.site.appName, "After Co");
  const page = (await client.get("/categories")).text;
  assert.match(page, /<footer class="pub-foot">\s*After Co \d{4}\s*<\/footer>/);
  assert.match(page, /Second words/);
  assert.doesNotMatch(page, /Before Co|First words/);
  assert.match(
    (await client.get("/admin/projects")).text,
    /<title>Projects · After Co Admin<\/title>/,
  );
});

test("the home title defaults to the site name and follows a changed site name", async () => {
  assert.equal(heading((await client.get("/")).text), "Project Hub");
  await save({ APP_NAME: "Acme" });
  assert.equal(heading((await client.get("/")).text), "Acme");
});

test("a saved home title wins, and clearing it follows the site name again", async () => {
  await save({ APP_NAME: "Acme", HOME_TITLE: "My <Projects>" });
  const home = await client.get("/");
  assert.equal(heading(home.text), "My &lt;Projects&gt;");
  assert.match(home.text, /<title>Acme<\/title>/);
  assert.match(brand(home.text), /Acme/);
  assert.doesNotMatch(brand(home.text), /My /);
  assert.match(home.text, new RegExp(`© ${new Date().getFullYear()} Acme\\.`));
  await save({ APP_NAME: "Renamed" });
  assert.equal(heading((await client.get("/")).text), "Renamed");
});

test("the settings page shows which fallback each field would use", async () => {
  await save({ APP_NAME: "Acme" });
  const page = await client.get("/admin/settings");
  assert.match(page.text, /Leave empty to use the site name: Acme/);
  assert.match(page.text, /placeholder="Acme"/);
  assert.match(page.text, /Leave empty to use the default: Project Hub/);
});

test("an invalid value re-renders with 400, the error and the typed values kept", async () => {
  await save({ APP_NAME: "Saved name" });
  const res = await save({
    APP_NAME: "<i>typed</i>",
    HOME_SUBTITLE: 'Kept "text"',
    PER_PAGE: "500",
  });
  assert.equal(res.status, 400);
  assert.match(res.text, /notice notice-error/);
  assert.match(
    res.text,
    /Projects per page must be a whole number from 1 to 100\./,
  );
  assert.match(
    res.text,
    /name="APP_NAME"[^>]*value="&lt;i&gt;typed&lt;\/i&gt;"/,
  );
  assert.match(
    res.text,
    /name="HOME_SUBTITLE"[^>]*value="Kept &#34;text&#34;"/,
  );
  assert.match(res.text, /name="PER_PAGE"[^>]*value="500"/);
  assert.doesNotMatch(res.text, /<i>typed<\/i>/);
  assert.deepEqual(settingsService.getSettings(), { APP_NAME: "Saved name" });
  assert.match((await client.get("/")).text, /<title>Saved name<\/title>/);
});

test("posting secret names saves nothing and changes nothing", async () => {
  const before = await client.get("/");
  const res = await save({
    SESSION_SECRET: "new-secret",
    ADMIN_PASSWORD: "new-password",
    ADMIN_USER: "someone",
    PORT: "1",
  });
  assert.equal(res.status, 302);
  assert.deepEqual(settingsService.getSettings(), {});
  assert.equal(statement("SELECT COUNT(*) AS n FROM settings").get().n, 0);
  assert.equal((await client.get("/")).text, before.text);
  const again = new h.Client(app.base);
  assert.ok(await h.login(again));
});

test("the category page hero shows HOME_TITLE", async () => {
  h.seedDb({
    categories: [{ id: "c1", name: "Tools", slug: "tools" }],
    projects: [{ id: "p1", name: "P1", slug: "p1", categoryId: "c1" }],
    changelogs: [
      { id: "l1", projectId: "p1", version: "1.0.0", date: "2026-01-01" },
    ],
  });
  await save({ APP_NAME: "Acme", HOME_TITLE: "My Projects" });
  const page = await client.get("/category/tools");
  assert.equal(page.status, 200);
  assert.equal(heading(page.text), "My Projects");
  assert.match(page.text, /<title>[^<]*Acme<\/title>/);
});

const projectCard = async () => {
  const html = (await client.get("/")).text;
  return html.split('<article class="project-card ')[1].split("</article>")[0];
};

const seedCategorised = () => {
  const projects = [1, 2].map((n) => ({
    id: `p${n}`,
    name: `P${n}`,
    slug: `p${n}`,
    categoryId: "k",
  }));
  const changelogs = projects.map((p) => ({
    id: `l${p.id}`,
    projectId: p.id,
    version: "1.0.0",
    date: "2026-01-01",
  }));
  h.seedDb({
    categories: [{ id: "k", name: "Tools", slug: "tools" }],
    projects,
    changelogs,
  });
};

test("the card category sits under the title by default", async () => {
  seedCategorised();
  const card = await projectCard();
  assert.match(card, /class="project-card-category relative z-10 mt-1"/);
  assert.doesNotMatch(card, /project-card-category-corner/);
});

test("CARD_CATEGORY_POSITION top-left puts the category link in the corner, with the phone link kept", async () => {
  seedCategorised();
  const res = await save({ CARD_CATEGORY_POSITION: "top-left" });
  assert.equal(res.status, 302);
  const card = await projectCard();
  assert.match(
    card,
    /<a href="\/category\/tools" class="project-card-category-corner">[\s\S]*?fa-folder[\s\S]*?Tools[\s\S]*?<\/a>/,
  );
  assert.match(
    card,
    /class="project-card-category project-card-category-phone relative z-10 mt-1"/,
  );
  assert.doesNotMatch(card, /<a [^>]*class="project-card-category relative/);
});

test("the settings page shows CARD_CATEGORY_POSITION as button tiles, not a select", async () => {
  const page = await client.get("/admin/settings");
  assert.doesNotMatch(page.text, /<select/);
  assert.match(
    page.text,
    /<input type="radio" name="CARD_CATEGORY_POSITION" value="top-left"/,
  );
  assert.match(
    page.text,
    /<input type="radio" name="CARD_CATEGORY_POSITION" value="bottom-left"/,
  );
  assert.match(page.text, /choice-tile/);
  assert.match(page.text, /Below the title/);
  assert.match(page.text, /Top left of the card/);
  assert.match(
    page.text,
    /On phones the category always stays under the title\./,
  );
  assert.match(page.text, /to use the default: Below the title\./);
  assert.doesNotMatch(page.text, /default: bottom-left/);
  await save({ CARD_CATEGORY_POSITION: "top-left" });
  assert.match(
    (await client.get("/admin/settings")).text,
    /name="CARD_CATEGORY_POSITION" value="top-left" class="sr-only" checked/,
  );
});

test("an invalid CARD_CATEGORY_POSITION is refused and nothing is saved", async () => {
  const res = await save({ CARD_CATEGORY_POSITION: "middle" });
  assert.equal(res.status, 400);
  assert.match(
    res.text,
    /Card category position must be one of: bottom-left, top-left\./,
  );
  assert.equal(settingsService.getSettings().CARD_CATEGORY_POSITION, undefined);
});

test("clearing CARD_CATEGORY_POSITION falls back to the default", async () => {
  seedCategorised();
  await save({ CARD_CATEGORY_POSITION: "top-left" });
  assert.match(await projectCard(), /project-card-category-corner/);
  await save({ CARD_CATEGORY_POSITION: "" });
  assert.equal(settingsService.getSettings().CARD_CATEGORY_POSITION, undefined);
  assert.doesNotMatch(await projectCard(), /project-card-category-corner/);
});

const tagWalk = (html) => {
  const tokens = [
    ...html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g),
  ];
  const stack = [];
  const result = { nestedAnchor: false, coverInsideHit: false };
  const voids = new Set(["img", "input", "br", "meta", "link", "hr"]);
  for (const [raw, closing, name, selfClose] of tokens) {
    const tag = name.toLowerCase();
    if (closing) {
      const at = stack.map((e) => e.tag).lastIndexOf(tag);
      if (at >= 0) stack.length = at;
      continue;
    }
    if (tag === "a" && stack.some((e) => e.tag === "a"))
      result.nestedAnchor = true;
    const isCover = /class="[^"]*\bproject-card-cover\b/.test(raw);
    if (
      isCover &&
      stack.some((e) => e.tag === "a" && /\bproject-card-hit\b/.test(e.raw))
    )
      result.coverInsideHit = true;
    if (!voids.has(tag) && !selfClose) stack.push({ tag, raw });
  }
  return result;
};

test("top-left cards have no nested anchors and keep the cover inside its link", async () => {
  seedCategorised();
  await save({ CARD_CATEGORY_POSITION: "top-left" });
  for (const path of ["/", "/category/tools", "/featured", "/search/p"]) {
    const html = (await client.get(path)).text;
    const found = html
      .split('<article class="project-card ')
      .slice(1)
      .map((chunk) => chunk.split("</article>")[0]);
    for (const card of found) {
      const walked = tagWalk(`<article>${card}</article>`);
      assert.equal(walked.nestedAnchor, false, path);
      assert.equal(walked.coverInsideHit, true, path);
    }
  }
  const card = await projectCard();
  assert.ok(
    card.indexOf("project-card-hit block shrink-0") <
      card.indexOf("project-card-category-corner"),
  );
  assert.ok(
    card.indexOf("project-card-category-corner") <
      card.indexOf("project-card-link project-card-hit"),
  );
});

const logoMarks = (html) =>
  [
    ...html.matchAll(
      /<span class="(?:brand-mark|sidebar-mark)[^"]*">\s*<i class="([^"]*)"/g,
    ),
  ].map((m) => m[1]);
const logoPages = async () => {
  const anon = new h.Client(app.base);
  return {
    public: logoMarks((await client.get("/")).text),
    admin: logoMarks((await client.get("/admin/projects")).text),
    login: logoMarks((await anon.get("/admin/login")).text),
  };
};
const everywhere = (name) => {
  const mark = `fa-solid fa-${name}`;
  return { public: [mark], admin: [mark, mark], login: [mark] };
};
const withEnvSettings = async (extra, run) => {
  const original = serverApp.locals.runtime.envSettings;
  serverApp.locals.runtime.envSettings = { ...original, ...extra };
  refreshSettings(serverApp);
  try {
    await run();
  } finally {
    serverApp.locals.runtime.envSettings = original;
    refreshSettings(serverApp);
  }
};

test("the logo shows the cubes icon by default in the public header, admin sidebar and topbar and login page", async () => {
  const pages = await logoPages();
  assert.deepEqual(pages, everywhere("cubes"));
});

test("a saved LOGO_ICON changes the logo everywhere without a restart, and clearing it restores cubes", async () => {
  const res = await save({ LOGO_ICON: "rocket" });
  assert.equal(res.status, 302);
  assert.equal(settingsService.getSettings().LOGO_ICON, "rocket");
  assert.deepEqual(await logoPages(), everywhere("rocket"));
  await save({ LOGO_ICON: "" });
  assert.equal(settingsService.getSettings().LOGO_ICON, undefined);
  assert.deepEqual(await logoPages(), everywhere("cubes"));
});

test("the .env LOGO_ICON is used, a saved value beats it and clearing falls back to it", async () => {
  await withEnvSettings({ LOGO_ICON: "code" }, async () => {
    assert.deepEqual(logoMarks((await client.get("/")).text), [
      "fa-solid fa-code",
    ]);
    assert.match(
      (await client.get("/admin/settings")).text,
      /Choose &#34;Use default&#34; to use the \.env value: Code\./,
    );
    await save({ LOGO_ICON: "leaf" });
    assert.deepEqual(logoMarks((await client.get("/")).text), [
      "fa-solid fa-leaf",
    ]);
    await save({ LOGO_ICON: "" });
    assert.deepEqual(logoMarks((await client.get("/")).text), [
      "fa-solid fa-code",
    ]);
  });
});

test("an invalid LOGO_ICON post is refused with 400 and nothing is saved", async () => {
  await save({ LOGO_ICON: "rocket" });
  for (const value of [
    "not-an-icon",
    "Rocket",
    'cubes" onmouseover="x',
    "fa-cubes",
    "cubes fa-spin",
  ]) {
    const res = await save({ LOGO_ICON: value, APP_NAME: "Should not save" });
    assert.equal(res.status, 400, value);
    assert.match(res.text, /notice notice-error/);
    assert.match(res.text, /Logo icon must be one of the listed icons\./);
    assert.match(
      res.text,
      /<input type="radio" name="LOGO_ICON" value="" class="sr-only" checked>/,
    );
    assert.deepEqual(
      settingsService.getSettings(),
      { LOGO_ICON: "rocket" },
      value,
    );
  }
  assert.deepEqual(logoMarks((await client.get("/")).text), [
    "fa-solid fa-rocket",
  ]);
});

test("a refused post keeps an allowed typed LOGO_ICON checked", async () => {
  const res = await save({ LOGO_ICON: "leaf", PER_PAGE: "500" });
  assert.equal(res.status, 400);
  assert.match(
    res.text,
    /<input type="radio" name="LOGO_ICON" value="leaf" class="sr-only" checked>/,
  );
  assert.doesNotMatch(
    res.text,
    /name="LOGO_ICON" value="" class="sr-only" checked/,
  );
  assert.equal(settingsService.getSettings().LOGO_ICON, undefined);
});

test("an invalid saved LOGO_ICON in the database is ignored", async () => {
  for (const value of ["nope", 'cubes" onload="alert(1)', "cubes fa-spin"]) {
    statement(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run("LOGO_ICON", value);
    refreshSettings(serverApp);
    assert.deepEqual(await logoPages(), everywhere("cubes"), value);
    assert.match(
      (await client.get("/admin/settings")).text,
      /<input type="radio" name="LOGO_ICON" value="" class="sr-only" checked>/,
    );
  }
  statement("DELETE FROM settings").run();
  refreshSettings(serverApp);
});

test("the settings page shows LOGO_ICON as a searchable icon tile grid with a Use default tile and no select", async () => {
  const page = (await client.get("/admin/settings")).text;
  assert.doesNotMatch(page, /<select/);
  const start = page.indexOf('<legend class="field-label">Logo icon</legend>');
  assert.ok(start > 0);
  const picker = page.slice(start, page.indexOf("</fieldset>", start));
  assert.match(picker, /<div class="icon-grid" data-icon-picker>/);
  const tiles = [
    ...picker.matchAll(/<label class="icon-tile[^"]*"[\s\S]*?<\/label>/g),
  ].map((m) => m[0]);
  assert.equal(tiles.length, CATEGORY_ICONS.length + 1);
  assert.match(tiles[0], /class="icon-tile icon-tile-wide"/);
  assert.match(
    tiles[0],
    /<input type="radio" name="LOGO_ICON" value="" class="sr-only" checked>/,
  );
  assert.match(tiles[0], /Use default/);
  CATEGORY_ICONS.forEach((icon, i) => {
    assert.match(
      tiles[i + 1],
      new RegExp(`name="LOGO_ICON" value="${icon.name}"`),
    );
    assert.match(tiles[i + 1], new RegExp(`fa-solid fa-${icon.name}"`));
  });
  assert.match(
    picker,
    /id="LOGO_ICON-hint" class="help">Shown in the logo and on the home page project count button\. Choose &#34;Use default&#34; to use the default: Cubes\.</,
  );
  assert.match(page, /<fieldset aria-describedby="LOGO_ICON-hint">/);
  assert.ok(page.indexOf('name="FOOTER_TEXT"') < start);
  assert.ok(start < page.indexOf('name="HOME_TITLE"'));
  assert.match(page, /<script src="\/js\/admin\/icon-picker\.js"><\/script>/);
  await save({ LOGO_ICON: "rocket" });
  const saved = (await client.get("/admin/settings")).text;
  assert.match(
    saved,
    /<input type="radio" name="LOGO_ICON" value="rocket" class="sr-only" checked>/,
  );
  assert.doesNotMatch(
    saved,
    /name="LOGO_ICON" value="" class="sr-only" checked/,
  );
});

test("the logo class only ever comes from the icon list", async () => {
  const attempts = [
    'cubes"><script>alert(1)</script>',
    "cubes fa-spin",
    " rocket\n",
    "../cubes",
    "cubes<b>",
  ];
  for (const value of attempts) {
    await save({ LOGO_ICON: value });
    statement(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run("LOGO_ICON", value);
    refreshSettings(serverApp);
    for (const marks of Object.values(await logoPages())) {
      assert.ok(marks.length > 0, value);
      for (const mark of marks) {
        const name = mark.replace(/^fa-solid fa-/, "");
        assert.ok(
          CATEGORY_ICONS.some((icon) => icon.name === name),
          `${value} -> ${mark}`,
        );
      }
    }
  }
  const home = (await client.get("/")).text;
  assert.doesNotMatch(home, /<script>alert\(1\)<\/script>/);
  statement("DELETE FROM settings").run();
  refreshSettings(serverApp);
});

test("the home count button follows the logo icon and category pages keep their own icon", async () => {
  const jump = (html) =>
    (html.match(/data-action="jump">\s*<i class="([^"]*)"/) || [])[1];
  assert.equal(jump((await client.get("/")).text), "fa-solid fa-cubes");
  await save({ LOGO_ICON: "rocket" });
  assert.equal(jump((await client.get("/")).text), "fa-solid fa-rocket");
  await save({ LOGO_ICON: "" });
  assert.equal(jump((await client.get("/")).text), "fa-solid fa-cubes");
});

test("the Use default tile is kept out of the icon search", async () => {
  const page = (await client.get("/admin/settings")).text;
  const tile = page.match(/<label class="icon-tile icon-tile-wide"[^>]*>/)[0];
  assert.match(tile, /data-keep/);
  assert.doesNotMatch(tile, /data-search/);
});
