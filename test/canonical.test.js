const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const h = require("./helpers");
const { startServer } = require("./support/server");
const { publicPaths, canonicalUrl } = require("../utils/publicPaths");

const getHtml = (port, urlPath, headers) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: urlPath, method: "GET", headers },
      (res) => {
        let text = "";
        res.on("data", (d) => (text += d));
        res.on("end", () => resolve({ status: res.statusCode, text }));
      },
    );
    req.on("error", reject);
    req.end();
  });

const canonicalOf = (html) =>
  (html.match(/<link rel="canonical" href="([^"]*)">/) || [])[1];

let proxied;
let direct;
before(async () => {
  h.seedDb({
    categories: [{ id: "c1", name: "Tools", slug: "tools" }],
    projects: [{ id: "p1", name: "One", slug: "one", categoryId: "c1" }],
    changelogs: [
      { id: "l1", projectId: "p1", version: "1.0.0", date: "2026-01-01" },
    ],
  });
  proxied = await startServer({ TRUST_PROXY: "1" });
  direct = await startServer({ TRUST_PROXY: "" });
});
after(async () => {
  await proxied.close();
  await direct.close();
});

const forwarded = {
  "x-forwarded-host": "example.com",
  "x-forwarded-proto": "https",
};

test("canonicalUrl joins protocol, host and path", () => {
  assert.equal(
    canonicalUrl(
      { protocol: "https", host: "example.com:8443" },
      publicPaths.home(),
    ),
    "https://example.com:8443/",
  );
});

test("with TRUST_PROXY the canonical uses the forwarded host and protocol", async () => {
  const home = await getHtml(proxied.port, "/category/tools", forwarded);
  assert.equal(canonicalOf(home.text), "https://example.com/category/tools");
  const updates = await getHtml(proxied.port, "/updates", forwarded);
  assert.equal(canonicalOf(updates.text), "https://example.com/updates");
});

test("without TRUST_PROXY the forwarded headers are ignored", async () => {
  const home = await getHtml(direct.port, "/", forwarded);
  assert.equal(canonicalOf(home.text), `http://127.0.0.1:${direct.port}/`);
  const updates = await getHtml(direct.port, "/updates", forwarded);
  assert.equal(
    canonicalOf(updates.text),
    `http://127.0.0.1:${direct.port}/updates`,
  );
});

test("a hostile Host header is entity-escaped in the canonical href", async () => {
  for (const port of [direct.port, proxied.port]) {
    for (const p of ["/", "/updates"]) {
      const res = await getHtml(port, p, {
        host: '"><script>alert(1)</script>',
      });
      assert.doesNotMatch(res.text, /<script>alert\(1\)/);
      assert.equal(res.status, 200);
      assert.match(
        res.text,
        /<link rel="canonical" href="[^"]*&#34;&gt;&lt;script&gt;/,
      );
    }
  }
});
