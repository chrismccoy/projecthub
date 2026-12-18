const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const h = require("./helpers");
const { exitOf } = require("./support/server");

let app;
before(async () => {
  app = await h.startApp();
});
after(async () => {
  await app.close();
});

const PROJECT_A = { id: "pa", name: "Alpha", slug: "alpha" };
const PROJECT_B = { id: "pb", name: "Beta", slug: "beta" };

beforeEach(() => {
  h.seedDb({ projects: [PROJECT_A, PROJECT_B] });
  for (const dir of [h.paths.screenshots, h.paths.videos]) {
    for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
  }
});

const adminClient = async () => {
  const client = new h.Client(app.base);
  const token = await h.login(client);
  return { client, token };
};

test("#1 login is refused when the admin credentials are unset", async () => {
  const { credentialsMatch } = require("../services/authService");
  for (const expected of [
    undefined,
    {},
    { user: "admin" },
    { password: "x" },
    { user: "", password: "" },
  ]) {
    assert.equal(
      credentialsMatch("admin", "x", expected),
      false,
      JSON.stringify(expected),
    );
    assert.equal(
      credentialsMatch("", "", expected),
      false,
      JSON.stringify(expected),
    );
  }
  assert.equal(
    credentialsMatch("admin", "x", { user: "admin", password: "x" }),
    true,
  );

  for (const name of ["ADMIN_USER", "ADMIN_PASSWORD"]) {
    const { code, stderr } = await exitOf({ [name]: undefined });
    assert.equal(code, 1, name);
    assert.match(
      stderr,
      new RegExp(`Missing required environment variables: .*${name}`),
      name,
    );
  }
});

test("#2 stored Markdown is sanitized on the public and admin pages", async () => {
  const evil =
    'Hi <img src=x onerror="alert(1)"> <script>alert(2)</script> [x](javascript:alert(3))';
  h.seedDb({
    projects: [PROJECT_A],
    features: [
      {
        id: "fa",
        projectId: "pa",
        title: "T",
        content: evil,
        screenshots: [],
        videoUrl: null,
        projectLink: null,
        purchaseLink: null,
      },
    ],
    changelogs: [
      {
        id: "c1",
        projectId: "pa",
        version: "1",
        type: "New",
        date: "2024-01-01",
        title: "L",
        content: evil,
      },
    ],
  });
  const pub = await new h.Client(app.base).get("/project/alpha");
  assert.equal(pub.status, 200);
  for (const bad of ["onerror", "<script>alert(2)", "javascript:alert(3)"]) {
    assert.ok(!pub.text.includes(bad), `public page contains ${bad}`);
  }
  const { client } = await adminClient();
  for (const url of [
    "/admin/features/manage/pa",
    "/admin/changelogs/manage/pa",
  ]) {
    const page = await client.get(url);
    assert.ok(!page.text.includes("onerror"), `${url} contains onerror`);
    assert.ok(
      !page.text.includes("<script>alert(2)"),
      `${url} contains script`,
    );
  }
});

test("#3 uploads: SVG is refused, extension comes from the type, content is checked", async () => {
  const { client, token } = await adminClient();
  const send = (file) =>
    client.post("/admin/features/save/pa", {
      body: h.multipart([
        ["_csrf", token],
        ["title", "T"],
        ["newScreenshots", ...file],
      ]),
    });

  const svg = await send([
    Buffer.from('<svg onload="alert(1)"/>'),
    "x.svg",
    "image/svg+xml",
  ]);
  assert.equal(svg.status, 400);
  const fake = await send([
    Buffer.from("<html><script>alert(1)</script>"),
    "x.html",
    "image/png",
  ]);
  assert.equal(fake.status, 400);
  assert.deepEqual(
    fs.readdirSync(h.paths.screenshots),
    [],
    "rejected files must not stay",
  );
  assert.equal(h.readData().features.length, 0);

  const ok = await send([h.PNG, "evil.html", "image/png"]);
  assert.equal(ok.status, 302);
  const [stored] = fs.readdirSync(h.paths.screenshots);
  assert.match(stored, /^[0-9a-f-]{36}\.png$/);
  const served = await client.get(`/uploads/screenshots/${stored}`);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("x-content-type-options"), "nosniff");
});

test("#4 video embed URL must be a real YouTube/Vimeo link; script JSON is escaped", async () => {
  const { client, token } = await adminClient();
  for (const url of [
    "javascript:alert(1)",
    "https://evil.example/youtube.com/embed/abcdefghijk",
  ]) {
    const res = await client.post("/admin/features/save/pa", {
      body: h.multipart([
        ["_csrf", token],
        ["title", "T"],
        ["videoOption", "embed"],
        ["videoEmbedUrl", url],
      ]),
    });
    assert.equal(res.status, 400, `accepted ${url}`);
  }
  assert.equal(h.readData().features.length, 0);

  h.seedDb({
    projects: [PROJECT_A],
    features: [
      {
        id: "fa",
        projectId: "pa",
        title: "T",
        content: "",
        screenshots: [],
        videoUrl: "</script><script>alert(1)</script>",
        projectLink: null,
        purchaseLink: null,
      },
    ],
  });
  const edit = await client.get("/admin/features/edit/fa");
  assert.equal(edit.status, 200);
  assert.ok(
    !edit.text.includes("</script><script>alert(1)"),
    "edit page breaks out of script",
  );
  const manage = await client.get("/admin/features/manage/pa");
  assert.ok(
    !manage.text.includes("<script>alert(1)"),
    "manage page prints raw videoUrl",
  );
});

test("#5 project and purchase links must be http(s)", async () => {
  const { client, token } = await adminClient();
  const res = await client.post("/admin/features/save/pa", {
    body: h.multipart([
      ["_csrf", token],
      ["title", "T"],
      ["projectLink", "javascript:alert(1)"],
    ]),
  });
  assert.equal(res.status, 400);
  assert.equal(h.readData().features.length, 0);
});

test("#6 POST routes need a CSRF token; logout is POST-only; cookie is SameSite", async () => {
  const { client, token } = await adminClient();
  const noToken = await client.post("/admin/projects/add", {
    form: { name: "Gamma" },
  });
  assert.equal(noToken.status, 403);
  const badSave = await client.post("/admin/features/save/pa", {
    body: h.multipart([
      ["_csrf", "wrong"],
      ["title", "T"],
    ]),
  });
  assert.equal(badSave.status, 403);
  assert.equal(h.readData().projects.length, 2);
  assert.equal(h.readData().features.length, 0);

  const withToken = await client.post("/admin/projects/add", {
    form: { _csrf: token, name: "Gamma" },
  });
  assert.equal(withToken.status, 302);
  assert.equal(h.readData().projects.length, 3);

  await client.get("/admin/logout");
  assert.equal(
    (await client.get("/admin/projects")).status,
    200,
    "GET logout must not log out",
  );

  const fresh = new h.Client(app.base);
  const page = await fresh.get("/admin/login");
  assert.match(page.setCookies.join(";"), /SameSite=Lax/i);
});

test("#7 session ID changes at login", async () => {
  const client = new h.Client(app.base);
  const page = await client.get("/admin/login");
  const before = client.cookies.get("connect.sid");
  assert.ok(before, "login page should start a session for the CSRF token");
  await client.post("/admin/login", {
    form: {
      _csrf: h.csrfFrom(page.text),
      username: "admin",
      password: process.env.ADMIN_PASSWORD,
    },
  });
  assert.notEqual(
    client.cookies.get("connect.sid"),
    before,
    "session ID was not regenerated",
  );
});

test("#8 session cookie is HttpOnly and no session is created for anonymous pages", async () => {
  const anon = await new h.Client(app.base).get("/");
  assert.equal(anon.setCookies.length, 0, "saveUninitialized should be false");
  const page = await new h.Client(app.base).get("/admin/login");
  assert.match(page.setCookies.join(";"), /HttpOnly/i);
});

test("#8 server refuses to start without SESSION_SECRET", async () => {
  const { code, stderr } = await exitOf({ SESSION_SECRET: undefined });
  assert.equal(code, 1);
  assert.match(stderr, /SESSION_SECRET/);
});

test("#9 existingScreenshots only keeps paths already on the feature", async () => {
  h.seedDb({
    projects: [PROJECT_A, PROJECT_B],
    features: [
      {
        id: "fa",
        projectId: "pa",
        title: "A",
        content: "",
        screenshots: ["/uploads/screenshots/a.png"],
        videoUrl: null,
        projectLink: null,
        purchaseLink: null,
      },
      {
        id: "fb",
        projectId: "pb",
        title: "B",
        content: "",
        screenshots: ["/uploads/screenshots/b.png"],
        videoUrl: null,
        projectLink: null,
        purchaseLink: null,
      },
    ],
  });
  const { client, token } = await adminClient();
  const res = await client.post("/admin/features/save/pb", {
    body: h.multipart([
      ["_csrf", token],
      ["featureId", "fb"],
      ["title", "B"],
      ["existingScreenshots", "/uploads/screenshots/b.png"],
      ["existingScreenshots", "/uploads/screenshots/a.png"],
      ["existingScreenshots", "/etc/passwd"],
      ["videoOption", "upload"],
      ["existingVideoPath", "/uploads/videos/other.mp4"],
    ]),
  });
  assert.equal(res.status, 302);
  const fb = h.readData().features.find((f) => f.id === "fb");
  assert.deepEqual(fb.screenshots, ["/uploads/screenshots/b.png"]);
  assert.equal(fb.videoUrl, null);
});

test("#10 saving a feature checks the project exists and the feature belongs to it", async () => {
  h.seedDb({
    projects: [PROJECT_A, PROJECT_B],
    features: [
      {
        id: "fa",
        projectId: "pa",
        title: "A",
        content: "",
        screenshots: [],
        videoUrl: null,
        projectLink: null,
        purchaseLink: null,
      },
    ],
  });
  const { client, token } = await adminClient();
  const cross = await client.post("/admin/features/save/pb", {
    body: h.multipart([
      ["_csrf", token],
      ["featureId", "fa"],
      ["title", "Hijacked"],
    ]),
  });
  assert.equal(cross.status, 404);
  assert.equal(h.readData().features[0].title, "A");

  const ghost = await client.post("/admin/features/save/nope", {
    body: h.multipart([
      ["_csrf", token],
      ["title", "Orphan"],
    ]),
  });
  assert.equal(ghost.status, 404);
  assert.equal(h.readData().features.length, 1);
});

test("#11 changelog forms cannot set id or extra fields, or point at unknown projects", async () => {
  const { client, token } = await adminClient();
  const add = await client.post("/admin/changelogs/add/pa", {
    form: {
      _csrf: token,
      id: "evil",
      isAdmin: "true",
      version: "1.0",
      type: "New",
      date: "2024-05-01",
      title: "First",
      content: "x",
    },
  });
  assert.equal(add.status, 302);
  const [log] = h.readData().changelogs;
  assert.notEqual(log.id, "evil");
  assert.equal(log.isAdmin, undefined);
  assert.equal(log.projectId, "pa");

  const move = await client.post(`/admin/changelogs/edit/${log.id}`, {
    form: {
      _csrf: token,
      projectId: "nope",
      version: "1.0",
      type: "New",
      date: "2024-05-01",
      title: "First",
    },
  });
  assert.equal(move.status, 404);
  assert.equal(h.readData().changelogs[0].projectId, "pa");

  const ghost = await client.post("/admin/changelogs/add/nope", {
    form: {
      _csrf: token,
      version: "1",
      type: "New",
      date: "2024-05-01",
      title: "t",
    },
  });
  assert.equal(ghost.status, 404);
  assert.equal(h.readData().changelogs.length, 1);
});

test("#14 a rejected upload with an unknown featureId responds once with the form", async () => {
  const { client, token } = await adminClient();
  const res = await client.post("/admin/features/save/pa", {
    body: h.multipart([
      ["_csrf", token],
      ["featureId", "does-not-exist"],
      ["title", "T"],
      ["newScreenshots", Buffer.from("x"), "a.txt", "text/plain"],
    ]),
  });
  assert.equal(res.status, 400);
  assert.match(res.text, /PNG, JPEG, GIF or WebP/);
});

test("#15 an uploaded video that ends up unused is deleted", async () => {
  const { client, token } = await adminClient();
  const res = await client.post("/admin/features/save/pa", {
    body: h.multipart([
      ["_csrf", token],
      ["title", "T"],
      ["videoOption", "none"],
      ["newVideo", h.MP4, "clip.mp4", "video/mp4"],
    ]),
  });
  assert.equal(res.status, 302);
  assert.equal(h.readData().features[0].videoUrl, null);
  assert.deepEqual(fs.readdirSync(h.paths.videos), []);
});

test("#16 missing body or array name gives 4xx, never 500; slugs are unique and URL-safe", async () => {
  const anon = new h.Client(app.base);
  await anon.get("/admin/login");
  const empty = await anon.request("POST", "/admin/login");
  assert.ok(empty.status >= 400 && empty.status < 500, `got ${empty.status}`);

  const { client, token } = await adminClient();
  const arr = await client.post("/admin/projects/add", {
    form: [
      ["_csrf", token],
      ["name[]", "x"],
    ],
  });
  assert.equal(arr.status, 400);

  for (const name of ["My App", "My App", "Héllo / Wörld?"]) {
    await client.post("/admin/projects/add", { form: { _csrf: token, name } });
  }
  const slugs = h.readData().projects.map((p) => p.slug);
  assert.ok(
    slugs.includes("my-app") && slugs.includes("my-app-2"),
    slugs.join(","),
  );
  assert.ok(slugs.includes("hello-world"), slugs.join(","));
});

test("#19 the upload form limits the number of text fields", async () => {
  const { client, token } = await adminClient();
  const parts = [
    ["_csrf", token],
    ["title", "T"],
  ];
  for (let i = 0; i < 60; i++) parts.push([`junk${i}`, "x"]);
  const res = await client.post("/admin/features/save/pa", {
    body: h.multipart(parts),
  });
  assert.equal(res.status, 400);
  assert.equal(h.readData().features.length, 0);
});

test("#25 uploads are served only from the uploads folder, not twice from public/", async () => {
  const express = require("express");
  const publicDir = path.join(__dirname, "..", "public");
  const fakePublic = fs.mkdtempSync(path.join(h.tmpDir, "public-"));
  const probe = `probe-${process.pid}.png`;
  fs.mkdirSync(path.join(fakePublic, "uploads", "screenshots"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(fakePublic, "uploads", "screenshots", probe),
    h.PNG,
  );
  fs.writeFileSync(path.join(fakePublic, probe), h.PNG);
  const realStatic = express.static;
  express.static = (root, options) =>
    realStatic(root === publicDir ? fakePublic : root, options);
  let probeApp;
  try {
    probeApp = await h.startApp();
  } finally {
    express.static = realStatic;
  }
  try {
    const client = new h.Client(probeApp.base);
    assert.equal(
      (await client.get(`/${probe}`)).status,
      200,
      "the stand-in public folder is served",
    );
    const res = await client.get(`/uploads/screenshots/${probe}`);
    assert.equal(res.status, 404);
  } finally {
    await probeApp.close();
    fs.rmSync(fakePublic, { recursive: true, force: true });
  }
});
