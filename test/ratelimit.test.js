const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");

let app;
before(async () => {
  h.seedDb();
  app = await h.startApp();
});
after(async () => {
  await app.close();
});

test("#7 failed logins are limited to 10 per window", async () => {
  const attacker = new h.Client(app.base);
  const page = await attacker.get("/admin/login");
  const token = h.csrfFrom(page.text) || "";
  const statuses = [];
  for (let i = 0; i < 12; i++) {
    const res = await attacker.post("/admin/login", {
      form: { _csrf: token, username: "admin", password: `guess-${i}` },
    });
    statuses.push(res.status);
  }
  assert.equal(statuses.at(-1), 429, statuses.join(","));
});
