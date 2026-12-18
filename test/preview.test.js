const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");

let app;
before(async () => {
  app = await h.startApp();
});
after(async () => {
  await app.close();
});

test("signed-in preview returns sanitized HTML", async () => {
  const client = new h.Client(app.base);
  const token = await h.login(client);
  const res = await client.post("/admin/preview", {
    form: { _csrf: token, content: "# Hi\n<script>alert(1)</script>" },
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  const { html } = JSON.parse(res.text);
  assert.match(html, /<h1>Hi<\/h1>/);
  assert.doesNotMatch(html, /<script/);
});

test("preview rejects content that is not text", async () => {
  const client = new h.Client(app.base);
  const token = await h.login(client);
  const res = await client.post("/admin/preview", {
    body: `_csrf=${token}&content[a]=b`,
    headers: { "content-type": "application/x-www-form-urlencoded" },
  });
  assert.equal(res.status, 400);
  assert.deepEqual(JSON.parse(res.text), { error: "Content must be text." });
  const missing = await client.post("/admin/preview", {
    form: { _csrf: token },
  });
  assert.equal(missing.status, 400);
});

test("anonymous preview redirects to login", async () => {
  const client = new h.Client(app.base);
  const res = await client.post("/admin/preview", { form: { content: "x" } });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/admin/login");
});

test("preview without a CSRF token is refused", async () => {
  const client = new h.Client(app.base);
  await h.login(client);
  const res = await client.post("/admin/preview", { form: { content: "x" } });
  assert.equal(res.status, 403);
});
