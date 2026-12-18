const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const h = require("./helpers");
const { resolvePaths } = require("../utils/paths");
const { readConfig } = require("../config");
const { createApp } = require("../server");

const ROOT = path.join(__dirname, "..");

const listen = (app) =>
  new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
  });

const stop = (server) =>
  new Promise((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });

const watchEnv = (run) => {
  const real = process.env;
  const read = new Set();
  process.env = new Proxy(real, {
    get: (target, key) => {
      if (typeof key === "string") read.add(key);
      return target[key];
    },
  });
  try {
    return { result: run(), read };
  } finally {
    process.env = real;
  }
};

const OWN_KEYS = [
  "PORT",
  "APP_NAME",
  "PER_PAGE",
  "ADMIN_PER_PAGE",
  "MORE_PROJECTS",
  "DB_PATH",
  "UPLOADS_DIR",
  "SESSION_SECRET",
  "ADMIN_USER",
  "ADMIN_PASSWORD",
  "ADMIN_ALLOWED_IPS",
  "TRUST_PROXY",
  "LOGO_ICON",
];

test("resolvePaths uses the defaults under the project folder when nothing is set", () => {
  const paths = resolvePaths({});
  assert.deepEqual(paths, {
    dbPath: path.join(ROOT, "db", "projecthub.sqlite"),
    uploadsDir: path.join(ROOT, "public", "uploads"),
    screenshotsDir: path.join(ROOT, "public", "uploads", "screenshots"),
    videosDir: path.join(ROOT, "public", "uploads", "videos"),
  });
});

test("resolvePaths resolves relative paths from the project folder and keeps absolute ones", () => {
  const relative = resolvePaths({
    DB_PATH: "data/site.sqlite",
    UPLOADS_DIR: "files",
  });
  assert.equal(relative.dbPath, path.join(ROOT, "data", "site.sqlite"));
  assert.equal(relative.uploadsDir, path.join(ROOT, "files"));
  assert.equal(
    relative.screenshotsDir,
    path.join(ROOT, "files", "screenshots"),
  );
  assert.equal(relative.videosDir, path.join(ROOT, "files", "videos"));
  const absolute = resolvePaths({
    DB_PATH: "/srv/hub/site.sqlite",
    UPLOADS_DIR: "/srv/hub/uploads",
  });
  assert.equal(absolute.dbPath, "/srv/hub/site.sqlite");
  assert.equal(absolute.videosDir, "/srv/hub/uploads/videos");
});

test("resolvePaths reads only the object it is given, never process.env", () => {
  const { result, read } = watchEnv(() => resolvePaths({}));
  assert.equal(result.dbPath, path.join(ROOT, "db", "projecthub.sqlite"));
  assert.notEqual(result.dbPath, process.env.DB_PATH);
  assert.deepEqual([...read], []);
});

test("readConfig builds a plain object with resolved paths from the given env only", () => {
  const env = {
    DB_PATH: "/tmp/x/hub.sqlite",
    UPLOADS_DIR: "/tmp/x/uploads",
    PER_PAGE: "7",
    SESSION_SECRET: "s",
  };
  const { result: config, read } = watchEnv(() => readConfig(env));
  assert.deepEqual([...read], []);
  assert.equal(config.dbPath, "/tmp/x/hub.sqlite");
  assert.equal(config.uploadsDir, "/tmp/x/uploads");
  assert.equal(config.screenshotsDir, "/tmp/x/uploads/screenshots");
  assert.equal(config.envSettings.PER_PAGE, 7);
  assert.deepEqual(config.problems, [
    "Missing required environment variables: ADMIN_USER, ADMIN_PASSWORD. See .env.example.",
    "Invalid configuration: SESSION_SECRET must be at least 32 characters.",
  ]);
  assert.deepEqual(config.adminCredentials, {
    user: undefined,
    password: undefined,
  });
  assert.equal(config.port, 3000);
});

test("createApp builds a working app from a plain config object without reading process.env", async () => {
  const projects = [1, 2, 3].map((n) => ({
    id: `p${n}`,
    name: `Project ${n}`,
    slug: `p${n}`,
  }));
  h.seedDb({
    projects,
    changelogs: projects.map((p) => ({
      id: `c${p.id}`,
      projectId: p.id,
      version: "1.0.0",
      date: "2026-01-01",
    })),
  });
  const uploadsDir = path.join(h.tmpDir, "plain-config-uploads");
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.writeFileSync(
    path.join(uploadsDir, "hello.txt"),
    "from the configured folder",
  );
  const config = readConfig({
    APP_NAME: "Plain Config Hub",
    PER_PAGE: "2",
    SESSION_SECRET: "plain-config-secret",
    ADMIN_USER: "boss",
    ADMIN_PASSWORD: "plain-config-password",
    DB_PATH: h.paths.db,
    UPLOADS_DIR: uploadsDir,
  });

  const { result: app, read } = watchEnv(() => createApp(config));
  assert.deepEqual(
    [...read].filter((key) => OWN_KEYS.includes(key)),
    [],
  );
  assert.equal(app.locals.site.appName, "Plain Config Hub");
  assert.equal(app.locals.runtime.perPage, 2);
  assert.equal(app.get("admin credentials"), undefined);
  assert.equal(app.get("env settings"), undefined);

  const server = await listen(app);
  try {
    const client = new h.Client(`http://127.0.0.1:${server.address().port}`);
    const home = await client.get("/");
    assert.equal(home.status, 200);
    assert.match(home.text, /<title>Plain Config Hub<\/title>/);
    assert.equal((home.text.match(/class="project-card /g) || []).length, 2);

    const upload = await client.get("/uploads/hello.txt");
    assert.equal(upload.status, 200);
    assert.equal(upload.text, "from the configured folder");

    const login = await client.get("/admin/login");
    const wrong = await client.post("/admin/login", {
      form: {
        _csrf: h.csrfFrom(login.text),
        username: process.env.ADMIN_USER,
        password: process.env.ADMIN_PASSWORD,
      },
    });
    assert.equal(wrong.status, 401);
    const again = await client.get("/admin/login");
    const right = await client.post("/admin/login", {
      form: {
        _csrf: h.csrfFrom(again.text),
        username: "boss",
        password: "plain-config-password",
      },
    });
    assert.equal(right.status, 302);
  } finally {
    await stop(server);
  }
});

test("createApp refuses the admin panel when the config has an admin access problem", async () => {
  const config = readConfig({
    SESSION_SECRET: "s",
    ADMIN_USER: "a",
    ADMIN_PASSWORD: "b",
    DB_PATH: h.paths.db,
    UPLOADS_DIR: h.paths.uploads,
    ADMIN_ALLOWED_IPS: "203.0.113.10",
  });
  assert.match(config.adminAccess.problem, /needs TRUST_PROXY/);
  const server = await listen(createApp(config));
  try {
    const res = await fetch(
      `http://127.0.0.1:${server.address().port}/admin/login`,
    );
    assert.equal(res.status, 403);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(
      (await fetch(`http://127.0.0.1:${server.address().port}/`)).status,
      200,
    );
  } finally {
    await stop(server);
  }
});
