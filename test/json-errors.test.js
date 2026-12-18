const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");

const JSON_ACCEPT = { accept: "application/json" };
const CSRF_MESSAGE =
  "Invalid or missing form token. Reload the page and try again.";

let app;
let client;
before(async () => {
  app = await h.startApp();
});
after(async () => {
  await app.close();
});
beforeEach(() => {
  h.seedDb({
    projects: [
      { id: "a", name: "Alpha", slug: "alpha", featured: true },
      { id: "b", name: "Beta", slug: "beta" },
    ],
  });
  client = new h.Client(app.base);
});

const ids = () => h.readData().projects.map((p) => p.id);

test("a signed-out JSON request gets 401 JSON instead of the login redirect", async () => {
  for (const urlPath of [
    "/admin/projects/order",
    "/admin/projects/featured/order",
  ]) {
    const res = await client.request("GET", urlPath, { headers: JSON_ACCEPT });
    assert.equal(res.status, 401, urlPath);
    assert.match(res.headers.get("content-type"), /application\/json/);
    assert.deepEqual(JSON.parse(res.text), { error: "Sign in again." });
  }
  const reorder = await client.request("POST", "/admin/projects/reorder", {
    headers: JSON_ACCEPT,
    form: { _csrf: "x", order: "b,a" },
  });
  assert.equal(reorder.status, 401);
  assert.deepEqual(JSON.parse(reorder.text), { error: "Sign in again." });
  const preview = await client.request("POST", "/admin/preview", {
    headers: JSON_ACCEPT,
    form: { content: "# Hi" },
  });
  assert.equal(preview.status, 401);
  assert.deepEqual(JSON.parse(preview.text), { error: "Sign in again." });
  assert.deepEqual(ids(), ["a", "b"]);
});

test("a signed-out browser request still redirects to the login page", async () => {
  const res = await client.get("/admin/projects/order");
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/admin/login");
  const html = await client.request("GET", "/admin/projects", {
    headers: { accept: "text/html,application/json;q=0.9" },
  });
  assert.equal(html.status, 302);
  assert.equal(html.headers.get("location"), "/admin/login");
});

test("a bad form token on a JSON request gets 403 JSON with the usual message", async () => {
  await h.login(client);
  for (const urlPath of [
    "/admin/projects/reorder",
    "/admin/projects/featured/reorder",
  ]) {
    const res = await client.request("POST", urlPath, {
      headers: JSON_ACCEPT,
      form: { _csrf: "wrong", order: "b,a" },
    });
    assert.equal(res.status, 403, urlPath);
    assert.match(res.headers.get("content-type"), /application\/json/);
    assert.deepEqual(JSON.parse(res.text), { error: CSRF_MESSAGE });
  }
  const preview = await client.request("POST", "/admin/preview", {
    headers: JSON_ACCEPT,
    form: { content: "x" },
  });
  assert.equal(preview.status, 403);
  assert.deepEqual(JSON.parse(preview.text), { error: CSRF_MESSAGE });
  assert.deepEqual(ids(), ["a", "b"]);
});

test("a bad form token on a browser request still renders the error page", async () => {
  await h.login(client);
  const res = await client.post("/admin/projects/reorder", {
    form: { _csrf: "wrong", order: "b,a" },
  });
  assert.equal(res.status, 403);
  assert.match(res.headers.get("content-type"), /text\/html/);
  assert.match(res.text, /Request Error/);
  assert.match(res.text, /Invalid or missing form token/);
  assert.deepEqual(ids(), ["a", "b"]);
});

test("a JSON request for a missing admin record gets 404 JSON", async () => {
  const csrf = await h.login(client);
  const res = await client.request("POST", "/admin/projects/delete/nope", {
    headers: JSON_ACCEPT,
    form: { _csrf: csrf },
  });
  assert.equal(res.status, 404);
  assert.deepEqual(JSON.parse(res.text), { error: "Project not found." });
});

test("the error handler logs only server errors and hides their message in JSON", () => {
  const server = require("../server").createApp(h.testConfig());
  const handler = server.router.stack.at(-1).handle;
  const logged = [];
  const quiet = console.error;
  console.error = (...args) => logged.push(args);
  const fakeRes = () => {
    const res = {
      headersSent: false,
      statusCode: 0,
      body: null,
      rendered: null,
    };
    res.status = (c) => ((res.statusCode = c), res);
    res.json = (body) => (res.body = body);
    res.render = (view, locals) => (res.rendered = { view, locals });
    return res;
  };
  const jsonReq = { accepts: () => "json" };
  const htmlReq = { accepts: () => "html" };
  try {
    const notFound = Object.assign(new Error("Project not found."), {
      statusCode: 404,
      expose: true,
    });
    const quietRes = fakeRes();
    handler(notFound, htmlReq, quietRes, () => {});
    assert.equal(quietRes.statusCode, 404);
    assert.equal(quietRes.rendered.locals.message, "Project not found.");
    assert.equal(logged.length, 0, "a 4xx error is not logged");

    const crash = fakeRes();
    handler(new Error("ENOENT: /srv/secret/path"), jsonReq, crash, () => {});
    assert.equal(crash.statusCode, 500);
    assert.deepEqual(crash.body, {
      error: "Something went wrong on the server.",
    });
    assert.equal(crash.rendered, null);
    assert.equal(logged.length, 1);
    assert.equal(logged[0][0], "Unhandled Server Error:");
  } finally {
    console.error = quiet;
  }
});
