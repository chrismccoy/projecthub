const fs = require("fs");
const os = require("os");
const path = require("path");

for (const line of fs
  .readFileSync(path.join(__dirname, "..", ".env.example"), "utf8")
  .split("\n")) {
  const match = line.match(/^(?:# )?([A-Z][A-Z0-9_]*)=/);
  if (match && !(match[1] in process.env)) process.env[match[1]] = "";
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "projecthub-test-"));
process.env.DB_PATH = path.join(tmpDir, "projecthub.sqlite");
process.env.UPLOADS_DIR = path.join(tmpDir, "uploads");
process.env.ADMIN_USER = "admin";
process.env.ADMIN_PASSWORD = "correct horse battery staple";
process.env.SESSION_SECRET = "test-session-secret-0123456789abcdef";
process.env.ADMIN_ALLOWED_IPS = "";
delete process.env.NODE_ENV;

const paths = {
  db: process.env.DB_PATH,
  uploads: process.env.UPLOADS_DIR,
  screenshots: path.join(process.env.UPLOADS_DIR, "screenshots"),
  videos: path.join(process.env.UPLOADS_DIR, "videos"),
};
fs.mkdirSync(paths.screenshots, { recursive: true });
fs.mkdirSync(paths.videos, { recursive: true });

const { readConfig } = require("../config");
const { createApp } = require("../server");
const { connect, closeDb } = require("../database/connection");
const { configureUploads, resolvePaths } = require("../utils/paths");
const { PNG_SIGNATURE } = require("../utils/fileUtils");

connect(paths.db);
configureUploads(resolvePaths(process.env));

process.on("exit", () => {
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const PNG = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(32)]);
const MP4 = Buffer.concat([
  Buffer.from([0, 0, 0, 0x18]),
  Buffer.from("ftypisom", "ascii"),
  Buffer.alloc(32),
]);

const seedDb = (data = {}) => {
  const db = {
    categories: [],
    projects: [],
    features: [],
    changelogs: [],
    ...data,
  };
  const { transaction, statement } = require("../database/connection");
  const {
    projectParams,
    categoryParams,
    featureParams,
    changelogParams,
    INSERT_PROJECT,
    INSERT_CATEGORY,
    INSERT_FEATURE,
    INSERT_CHANGELOG,
  } = require("../database/mappers");
  transaction(() => {
    statement("DELETE FROM projects").run();
    statement("DELETE FROM categories").run();
    statement("DELETE FROM settings").run();
    db.categories.forEach((c) =>
      statement(INSERT_CATEGORY).run(
        categoryParams({ name: "", slug: c.id, ...c }),
      ),
    );
    db.projects.forEach((p, i) =>
      statement(INSERT_PROJECT).run(
        projectParams({ name: "", slug: p.id, ...p }, i + 1),
      ),
    );
    db.features.forEach((f) =>
      statement(INSERT_FEATURE).run(featureParams({ title: "", ...f })),
    );
    db.changelogs.forEach((c) =>
      statement(INSERT_CHANGELOG).run(
        changelogParams({
          version: "",
          type: "New",
          date: "",
          title: "",
          ...c,
        }),
      ),
    );
  });
  return db;
};

const readData = () => {
  const { statement } = require("../database/connection");
  const {
    toProject,
    toCategory,
    toFeature,
    toChangelog,
  } = require("../database/mappers");
  return {
    categories: statement("SELECT * FROM categories ORDER BY rowid")
      .all()
      .map(toCategory),
    projects: statement("SELECT * FROM projects ORDER BY position")
      .all()
      .map(toProject),
    features: statement("SELECT * FROM features ORDER BY rowid")
      .all()
      .map(toFeature),
    changelogs: statement("SELECT * FROM changelogs ORDER BY rowid")
      .all()
      .map(toChangelog),
  };
};

const testConfig = () => readConfig(process.env);

const startApp = async () => {
  const app = createApp(testConfig());
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return {
    app,
    base: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
};

class Client {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
  }

  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  async request(method, urlPath, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (this.cookies.size) headers.cookie = this.cookieHeader();
    let body = opts.body;
    if (opts.form) {
      body = new URLSearchParams(opts.form).toString();
      headers["content-type"] = "application/x-www-form-urlencoded";
    }
    const res = await fetch(this.base + urlPath, {
      method,
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    const setCookies = res.headers.getSetCookie();
    for (const c of setCookies) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    return {
      status: res.status,
      headers: res.headers,
      text: await res.text(),
      setCookies,
    };
  }

  get(p) {
    return this.request("GET", p);
  }

  post(p, opts) {
    return this.request("POST", p, opts);
  }
}

const csrfFrom = (html) =>
  (html.match(/name="_csrf" value="([^"]+)"/) || [])[1];

const login = async (client) => {
  const page = await client.get("/admin/login");
  const res = await client.post("/admin/login", {
    form: {
      _csrf: csrfFrom(page.text) || "",
      username: process.env.ADMIN_USER,
      password: process.env.ADMIN_PASSWORD,
    },
  });
  if (res.status !== 302) throw new Error(`login failed: ${res.status}`);
  const projects = await client.get("/admin/projects");
  return csrfFrom(projects.text);
};

const multipart = (parts) => {
  const fd = new FormData();
  for (const part of parts) {
    if (part.length === 2) fd.append(part[0], part[1]);
    else fd.append(part[0], new Blob([part[1]], { type: part[3] }), part[2]);
  }
  return fd;
};

module.exports = {
  tmpDir,
  paths,
  seedDb,
  readData,
  testConfig,
  startApp,
  Client,
  login,
  csrfFrom,
  multipart,
  PNG,
  MP4,
};
