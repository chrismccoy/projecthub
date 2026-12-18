const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const h = require("./helpers");
const { readConfig } = require("../config");
const { createApp } = require("../server");
const { initSettings } = require("../config/runtimeSettings");
const viewHelpers = require("../utils/viewHelpers");
const { orNotFound } = require("../utils/httpError");
const { stringOrEmpty } = require("../utils/validate");
const { uniqueSlug } = require("../utils/slug");
const { unlinkIfPresent, deleteMediaQuietly } = require("../utils/fileUtils");
const { htmlToText } = require("../utils/markdown");
const { isoDate } = require("../utils/dates");
const { canonicalUrl } = require("../utils/publicPaths");
const projectService = require("../services/projectService");
const searchService = require("../services/searchService");
const settingsService = require("../services/settingsService");

const SERVER = path.join(__dirname, "..", "server.js");
const GOOD_SECRET = "x".repeat(32);

const exampleValue = (name) => {
  const line = fs
    .readFileSync(path.join(__dirname, "..", ".env.example"), "utf8")
    .split("\n")
    .find((entry) => entry.startsWith(`${name}=`));
  return line.slice(name.length + 1);
};

const baseEnv = (extra = {}) => ({
  SESSION_SECRET: GOOD_SECRET,
  ADMIN_USER: "a",
  ADMIN_PASSWORD: "b",
  ...extra,
});

const exitOf = (extraEnv) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [SERVER], {
      cwd: h.tmpDir,
      env: { ...process.env, PORT: "0", ...extraEnv },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: "still running", stderr });
    }, 10000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, stderr });
    });
  });

const listen = (app) =>
  new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
  });

const stop = (server) =>
  new Promise((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });

const jsonLdOf = (html) =>
  JSON.parse(
    (html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) ||
      [])[1],
  );

let app;
before(async () => {
  app = await h.startApp();
});
after(async () => {
  await app.close();
});

test("readConfig refuses the example SESSION_SECRET and ADMIN_PASSWORD from .env.example", () => {
  const config = readConfig(
    baseEnv({
      SESSION_SECRET: exampleValue("SESSION_SECRET"),
      ADMIN_PASSWORD: exampleValue("ADMIN_PASSWORD"),
    }),
  );
  assert.deepEqual(config.problems, [
    "Invalid configuration: SESSION_SECRET is still the example value from .env.example. Set a long random value.",
    "Invalid configuration: ADMIN_PASSWORD is still the example value from .env.example. Set a strong, unique password.",
  ]);
});

test("readConfig refuses a SESSION_SECRET shorter than 32 characters and accepts 32", () => {
  assert.deepEqual(
    readConfig(baseEnv({ SESSION_SECRET: "x".repeat(31) })).problems,
    ["Invalid configuration: SESSION_SECRET must be at least 32 characters."],
  );
  assert.deepEqual(readConfig(baseEnv()).problems, []);
});

test("readConfig collects missing, access, setting and credential problems in one list", () => {
  const config = readConfig({
    ADMIN_USER: "a",
    ADMIN_PASSWORD: "password",
    PER_PAGE: "0",
    ADMIN_ALLOWED_IPS: "203.0.113.1",
    PUBLIC_ORIGIN: "https://example.com/path",
  });
  assert.deepEqual(config.problems, [
    "Missing required environment variables: SESSION_SECRET. See .env.example.",
    "Invalid configuration: ADMIN_ALLOWED_IPS needs TRUST_PROXY set as well, or every request looks like it came from the proxy. Use TRUST_PROXY=1 behind one reverse proxy.",
    "Invalid configuration: PER_PAGE must be a whole number from 1 to 100.",
    "Invalid configuration: ADMIN_PASSWORD is still the example value from .env.example. Set a strong, unique password.",
    "Invalid configuration: PUBLIC_ORIGIN must be an http or https address with no path, for example https://example.com.",
  ]);
});

test("readConfig reads PUBLIC_ORIGIN as an http(s) origin and refuses anything else", () => {
  const originOf = (value) => readConfig(baseEnv({ PUBLIC_ORIGIN: value }));
  assert.equal(readConfig(baseEnv()).publicOrigin, null);
  assert.equal(originOf("").publicOrigin, null);
  assert.equal(
    originOf("https://node.fris.dev").publicOrigin,
    "https://node.fris.dev",
  );
  assert.equal(
    originOf(" https://Node.Fris.dev/ ").publicOrigin,
    "https://node.fris.dev",
  );
  assert.equal(
    originOf("http://example.com:8080").publicOrigin,
    "http://example.com:8080",
  );
  for (const bad of [
    "example.com",
    "ftp://example.com",
    "https://example.com/hub",
    "https://example.com?x=1",
    "https://example.com#top",
    "https://user:pw@example.com",
    "https://",
  ]) {
    const config = originOf(bad);
    assert.equal(config.publicOrigin, null, bad);
    assert.deepEqual(
      config.problems,
      [
        "Invalid configuration: PUBLIC_ORIGIN must be an http or https address with no path, for example https://example.com.",
      ],
      bad,
    );
  }
});

test("the server refuses to start with the example secret and prints every problem on its own line", async () => {
  const { code, stderr } = await exitOf({
    SESSION_SECRET: exampleValue("SESSION_SECRET"),
    ADMIN_PASSWORD: exampleValue("ADMIN_PASSWORD"),
    PER_PAGE: "0",
    LOGO_ICON: "nope",
  });
  assert.equal(code, 1);
  assert.deepEqual(
    stderr
      .split("\n")
      .filter((line) => /^(Invalid configuration|Missing required)/.test(line)),
    [
      "Invalid configuration: PER_PAGE must be a whole number from 1 to 100.",
      "Invalid configuration: LOGO_ICON must be one of the listed icons.",
      "Invalid configuration: SESSION_SECRET is still the example value from .env.example. Set a long random value.",
      "Invalid configuration: ADMIN_PASSWORD is still the example value from .env.example. Set a strong, unique password.",
    ],
  );
});

test("the server refuses to start with a short SESSION_SECRET or a bad PUBLIC_ORIGIN", async () => {
  const short = await exitOf({ SESSION_SECRET: "too-short" });
  assert.equal(short.code, 1);
  assert.match(
    short.stderr,
    /^Invalid configuration: SESSION_SECRET must be at least 32 characters\.$/m,
  );
  const origin = await exitOf({ PUBLIC_ORIGIN: "https://example.com/hub" });
  assert.equal(origin.code, 1);
  assert.match(
    origin.stderr,
    /^Invalid configuration: PUBLIC_ORIGIN must be an http or https address with no path/m,
  );
});

test("PUBLIC_ORIGIN replaces the Host header in the canonical link and every JSON-LD origin", async () => {
  h.seedDb({
    categories: [{ id: "k1", name: "Tools", slug: "tools" }],
    projects: [
      { id: "p1", name: "One", slug: "one", categoryId: "k1" },
      { id: "p2", name: "Two", slug: "two", featured: true },
    ],
    features: [
      {
        id: "f1",
        projectId: "p1",
        title: "T",
        content: "Hello",
        screenshots: ["/uploads/screenshots/a.png"],
      },
    ],
    changelogs: [
      { id: "c1", projectId: "p1", version: "1.0.0", date: "2026-01-01" },
      { id: "c2", projectId: "p2", version: "1.0.0", date: "2026-01-01" },
    ],
  });
  const config = readConfig({
    ...process.env,
    PUBLIC_ORIGIN: "https://hub.example.org/",
  });
  const server = await listen(createApp(config));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const urlPath of [
      "/",
      "/category/tools",
      "/categories",
      "/featured",
      "/project/one",
      "/updates",
    ]) {
      const text = await (
        await fetch(base + urlPath, { headers: { host: "evil.test" } })
      ).text();
      assert.match(
        text,
        new RegExp(
          `<link rel="canonical" href="https://hub\\.example\\.org${urlPath === "/" ? "/" : urlPath}">`,
        ),
        urlPath,
      );
      assert.doesNotMatch(text, /evil\.test|127\.0\.0\.1/, urlPath);
      if (urlPath !== "/updates") {
        const ld = JSON.stringify(jsonLdOf(text));
        assert.match(ld, /https:\/\/hub\.example\.org\//, urlPath);
      }
    }
    const project = jsonLdOf(await (await fetch(`${base}/project/one`)).text());
    assert.deepEqual(project["@graph"][0].image, [
      "https://hub.example.org/uploads/screenshots/a.png",
    ]);
  } finally {
    await stop(server);
  }
});

test("without PUBLIC_ORIGIN the canonical link still follows the request host", async () => {
  h.seedDb({
    projects: [{ id: "p1", name: "One", slug: "one" }],
    changelogs: [
      { id: "c1", projectId: "p1", version: "1", date: "2026-01-01" },
    ],
  });
  const text = await (await fetch(`${app.base}/project/one`)).text();
  assert.match(
    text,
    new RegExp(`<link rel="canonical" href="${app.base}/project/one">`),
  );
  assert.equal(
    canonicalUrl(
      {
        protocol: "http",
        host: "a.test",
        app: { locals: { runtime: { publicOrigin: null } } },
      },
      "/x",
    ),
    "http://a.test/x",
  );
  assert.equal(
    canonicalUrl(
      {
        protocol: "http",
        host: "a.test",
        app: { locals: { runtime: { publicOrigin: "https://b.test" } } },
      },
      "/x",
    ),
    "https://b.test/x",
  );
});

test("the edit changelog page shows the project nav with the changelog item active", async () => {
  h.seedDb({
    projects: [{ id: "p1", name: "Nav Project", slug: "nav-project" }],
    changelogs: [
      {
        id: "c1",
        projectId: "p1",
        version: "1.0.0",
        date: "2026-01-01",
        title: "First",
      },
    ],
  });
  const client = new h.Client(app.base);
  await h.login(client);
  const res = await client.get("/admin/changelogs/edit/c1");
  assert.equal(res.status, 200);
  assert.match(res.text, /<p class="nav-group truncate">Nav Project<\/p>/);
  assert.match(
    res.text,
    /<a href="\/admin\/changelogs\/manage\/p1" aria-current="page"/,
  );
  assert.match(res.text, /href="\/admin\/features\/manage\/p1"/);
  assert.match(res.text, /href="\/project\/nav-project" target="_blank"/);
});

test("a 404 inside the admin panel renders the not-found page, and JSON stays JSON", async () => {
  h.seedDb({});
  const client = new h.Client(app.base);
  const csrf = await h.login(client);
  const page = await client.get("/admin/projects/edit/nope");
  assert.equal(page.status, 404);
  assert.match(page.text, /<h1[^>]*>Page not found<\/h1>/);
  assert.match(page.text, /Project not found\./);
  assert.match(page.text, /<title>404 - Page Not Found · /);
  assert.doesNotMatch(page.text, /Request Error/);
  const json = await client.request("POST", "/admin/projects/delete/nope", {
    headers: { accept: "application/json" },
    form: { _csrf: csrf },
  });
  assert.equal(json.status, 404);
  assert.deepEqual(JSON.parse(json.text), { error: "Project not found." });
});

test("createApp registers every view helper from utils/viewHelpers", () => {
  const created = createApp(h.testConfig());
  for (const [name, value] of Object.entries(viewHelpers))
    assert.equal(created.locals[name], value, name);
  for (const name of [
    "icon",
    "plural",
    "markdown",
    "formatDate",
    "changelogTypes",
    "adminNav",
    "publicPaths",
    "pageNumbers",
  ]) {
    assert.ok(name in viewHelpers, name);
  }
});

test("initSettings applies the .env values, then the saved ones, and falls back when they cannot be read", () => {
  h.seedDb({});
  settingsService.saveSettings({ APP_NAME: "Saved Name" });
  const fake = { locals: {} };
  initSettings(fake, { APP_NAME: "Env Name", PER_PAGE: 7 });
  assert.equal(fake.locals.site.appName, "Saved Name");
  assert.equal(fake.locals.runtime.perPage, 7);
  assert.deepEqual(fake.locals.runtime.envSettings, {
    APP_NAME: "Env Name",
    PER_PAGE: 7,
  });

  const { statement } = require("../database/connection");
  statement("ALTER TABLE settings RENAME TO settings_away").run();
  const logged = [];
  const quiet = console.error;
  console.error = (...args) => logged.push(args);
  try {
    const broken = { locals: {} };
    initSettings(broken, { APP_NAME: "Env Name" });
    assert.equal(broken.locals.site.appName, "Env Name");
    assert.equal(logged.length, 1);
    assert.equal(
      logged[0][0],
      "Could not read the saved settings, using the .env values:",
    );
  } finally {
    console.error = quiet;
    statement("ALTER TABLE settings_away RENAME TO settings").run();
  }
});

test("orNotFound returns the value or throws a 404 with the message", () => {
  assert.equal(orNotFound("x", "Gone."), "x");
  assert.throws(() => orNotFound(null, "Gone."), {
    statusCode: 404,
    message: "Gone.",
    expose: true,
  });
  assert.throws(() => orNotFound(undefined, "Gone."), { statusCode: 404 });
});

test("stringOrEmpty keeps strings and turns anything else into an empty string", () => {
  assert.equal(stringOrEmpty("a"), "a");
  assert.equal(stringOrEmpty(""), "");
  for (const value of [undefined, null, 1, ["a"], {}])
    assert.equal(stringOrEmpty(value), "");
});

test("uniqueSlug skips taken slugs, ignores the own row and uses the table fallback", () => {
  h.seedDb({
    categories: [{ id: "k1", name: "Tools", slug: "tools" }],
    projects: [
      { id: "p1", name: "Alpha", slug: "alpha" },
      { id: "p2", name: "Alpha", slug: "alpha-2" },
    ],
  });
  assert.equal(uniqueSlug("projects", "Alpha"), "alpha-3");
  assert.equal(uniqueSlug("projects", "Alpha", "p1"), "alpha");
  assert.equal(uniqueSlug("projects", "!!!"), "project");
  assert.equal(uniqueSlug("categories", "Tools"), "tools-2");
  assert.equal(uniqueSlug("categories", "Tools", "k1"), "tools");
  assert.equal(uniqueSlug("categories", "***"), "category");
  assert.throws(
    () => uniqueSlug("settings", "x"),
    /not kept for the settings table/,
  );
});

test("pageOfProject finds the page in the full or the featured list, and null when the project is not in it", () => {
  h.seedDb({
    projects: [1, 2, 3, 4, 5].map((n) => ({
      id: `p${n}`,
      name: `P${n}`,
      slug: `p${n}`,
      featured: n % 2 === 1,
    })),
  });
  assert.equal(projectService.pageOfProject("p4", 2), 2);
  assert.equal(projectService.pageOfProject("p5", 2), 3);
  assert.equal(
    projectService.pageOfProject("p5", 2, { featuredOnly: true }),
    2,
  );
  assert.equal(
    projectService.pageOfProject("p1", 2, { featuredOnly: true }),
    1,
  );
  assert.equal(
    projectService.pageOfProject("p2", 2, { featuredOnly: true }),
    null,
  );
  assert.equal(projectService.pageOfProject("nope", 2), null);
});

test("getPublishedProjectsPage with featuredOnly lists only published featured projects", () => {
  h.seedDb({
    projects: [
      { id: "f1", name: "F1", slug: "f1", featured: true },
      { id: "n1", name: "N1", slug: "n1" },
      { id: "f2", name: "F2", slug: "f2", featured: true },
      { id: "hid", name: "Hidden", slug: "hid", featured: true },
    ],
    changelogs: ["f1", "n1", "f2"].map((id) => ({
      id: `c${id}`,
      projectId: id,
      version: "1",
      date: "2026-01-01",
    })),
  });
  const featured = projectService.getPublishedProjectsPage({
    limit: 1,
    offset: 1,
    featuredOnly: true,
  });
  assert.deepEqual(Object.keys(featured), ["items", "total"]);
  assert.equal(featured.total, 2);
  assert.deepEqual(
    featured.items.map((p) => p.id),
    ["f2"],
  );
  const all = projectService.getPublishedProjectsPage({ limit: 10, offset: 0 });
  assert.deepEqual(
    all.items.map((p) => p.id),
    ["n1"],
  );
  assert.deepEqual(
    all.featured.map((p) => p.id),
    ["f1", "f2"],
  );
});

test("getSearchPageData returns full project summaries and the matched categories with counts", () => {
  h.seedDb({
    categories: [
      { id: "k1", name: "Tools", slug: "tools" },
      { id: "k2", name: "Toolbox", slug: "toolbox" },
      { id: "k3", name: "Games", slug: "games" },
    ],
    projects: [
      { id: "p1", name: "Hammer", slug: "hammer", categoryId: "k1" },
      { id: "p2", name: "Saw", slug: "saw", categoryId: "k1" },
      { id: "p3", name: "Tool Kit", slug: "tool-kit", categoryId: "k2" },
      { id: "p4", name: "Chess", slug: "chess", categoryId: "k3" },
    ],
    changelogs: ["p1", "p2", "p3", "p4"].map((id) => ({
      id: `c${id}`,
      projectId: id,
      version: "1",
      date: "2026-01-01",
    })),
  });
  const data = searchService.getSearchPageData("tool", { projectLimit: 50 });
  assert.equal(data.hasQuery, true);
  assert.equal(data.total, 3);
  assert.deepEqual(
    data.projects.map((p) => [p.id, p.category.slug, p.latestVersion]),
    [
      ["p3", "toolbox", "1"],
      ["p1", "tools", "1"],
      ["p2", "tools", "1"],
    ],
  );
  assert.equal(
    searchService.getSearchPageData("tool", { projectLimit: 1 }).projects
      .length,
    1,
  );
  assert.deepEqual(
    data.categories.map((c) => [c.slug, c.projectCount, c.icon]),
    [
      ["tools", 2, "folder"],
      ["toolbox", 1, "folder"],
    ],
  );
  assert.deepEqual(
    searchService.getSearchPageData("  ", { projectLimit: 50 }),
    { hasQuery: false, total: 0, projects: [], categories: [] },
  );
});

test("unlinkIfPresent ignores a missing file and passes on other errors", async () => {
  const file = path.join(h.tmpDir, "unlink-me.txt");
  fs.writeFileSync(file, "x");
  await unlinkIfPresent(file);
  assert.equal(fs.existsSync(file), false);
  await unlinkIfPresent(file);
  await assert.rejects(
    () => unlinkIfPresent(h.tmpDir),
    (error) => error.code !== "ENOENT",
  );
});

test("deleteMediaQuietly logs a failed delete once", async () => {
  const blocker = path.join(h.paths.screenshots, "a-folder.png");
  fs.mkdirSync(blocker, { recursive: true });
  const logged = [];
  const quiet = console.error;
  console.error = (...args) => logged.push(args);
  try {
    await deleteMediaQuietly({
      screenshots: [
        "/uploads/screenshots/a-folder.png",
        "/uploads/screenshots/missing.png",
      ],
    });
  } finally {
    console.error = quiet;
    fs.rmSync(blocker, { recursive: true, force: true });
  }
  assert.equal(logged.length, 1);
  assert.equal(logged[0][0], "Leftover media file could not be deleted:");
});

test("htmlToText and isoDate keep their old behaviour in their new homes", () => {
  assert.equal(
    htmlToText("<b>A &amp; B</b>\n &lt;c&gt; &quot;d&quot; &#39;e&#39;&nbsp;f"),
    `A & B <c> "d" 'e' f`,
  );
  assert.equal(isoDate("2026-03-04T10:00:00Z"), "2026-03-04");
  assert.equal(isoDate("2026-02-30"), "");
  assert.equal(isoDate(undefined), "");
});
