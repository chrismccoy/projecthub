const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { startServer, exitOf } = require("./support/server");

const LISTED = "203.0.113.4";
const UNLISTED = "198.51.100.9";

const fetchFrom = (base, urlPath, ip, headers = {}) =>
  fetch(`${base}${urlPath}`, {
    redirect: "manual",
    headers: { "x-forwarded-for": ip, ...headers },
  });

let gated;
let open;
before(async () => {
  h.seedDb({ projects: [{ id: "pa", name: "Alpha", slug: "alpha" }] });
  gated = await startServer({
    TRUST_PROXY: "1",
    ADMIN_ALLOWED_IPS: `${LISTED}, 10.0.0.0/8`,
  });
  open = await h.startApp();
});
after(async () => {
  await gated.close();
  await open.close();
});

test("an unlisted address is refused every admin page with 403, no-store and noindex", async () => {
  for (const urlPath of [
    "/admin/login",
    "/admin/projects",
    "/ADMIN/login",
    "/admin/nope",
  ]) {
    const res = await fetchFrom(gated.base, urlPath, UNLISTED);
    assert.equal(res.status, 403, urlPath);
    assert.equal(res.headers.get("cache-control"), "no-store", urlPath);
    assert.equal(res.headers.get("x-robots-tag"), "noindex", urlPath);
    const html = await res.text();
    assert.match(html, /Access Denied/, urlPath);
    assert.match(html, /<meta name="robots" content="noindex"/, urlPath);
    assert.doesNotMatch(html, /name="password"/, urlPath);
  }
  const post = await fetch(`${gated.base}/admin/login`, {
    method: "POST",
    headers: {
      "x-forwarded-for": UNLISTED,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "username=admin&password=x",
  });
  assert.equal(post.status, 403);
});

test("a refused JSON request gets a JSON error", async () => {
  const res = await fetchFrom(gated.base, "/admin/projects", UNLISTED, {
    accept: "application/json",
  });
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: "Forbidden" });
});

test("the admin script is refused to an unlisted address, however it is spelled", async () => {
  const refused = [
    "/js/admin/confirm.js",
    "/js/admin/dropzone.js",
    "/js/admin/feature-form.js",
    "/js/admin/icon-picker.js",
    "/js/admin/",
    "/JS/Admin/Confirm.js",
    "/js/./admin/confirm.js",
    "/js/other/../admin/confirm.js",
    "/js/%61dmin/confirm.js",
    "/js/admin%2Fconfirm.js",
  ];
  for (const urlPath of refused) {
    assert.equal(
      (await fetchFrom(gated.base, urlPath, UNLISTED)).status,
      403,
      urlPath,
    );
  }
  for (const file of [
    "confirm.js",
    "dropzone.js",
    "feature-form.js",
    "icon-picker.js",
  ]) {
    assert.equal(
      (await fetchFrom(gated.base, `/js/admin/${file}`, LISTED)).status,
      200,
      file,
    );
  }
});

test("a listed address or range reaches the login page", async () => {
  for (const ip of [LISTED, "10.1.2.3"]) {
    const res = await fetchFrom(gated.base, "/admin/login", ip);
    assert.equal(res.status, 200, ip);
    assert.match(await res.text(), /name="password"/, ip);
  }
});

test("public pages stay open and indexable to an unlisted address", async () => {
  for (const urlPath of ["/", "/project/alpha", "/js/lightbox.js"]) {
    const res = await fetchFrom(gated.base, urlPath, UNLISTED);
    assert.equal(res.status, 200, urlPath);
    assert.equal(res.headers.get("x-robots-tag"), null, urlPath);
    if (!urlPath.endsWith(".js"))
      assert.doesNotMatch(await res.text(), /name="robots"/, urlPath);
  }
});

test("with no list, admin pages are open, no-store and noindex", async () => {
  const login = await fetch(`${open.base}/admin/login`);
  assert.equal(login.status, 200);
  assert.equal(login.headers.get("cache-control"), "no-store");
  assert.equal(login.headers.get("x-robots-tag"), "noindex");
  assert.match(await login.text(), /<meta name="robots" content="noindex"/);
  const redirect = await fetch(`${open.base}/admin/projects`, {
    redirect: "manual",
  });
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("x-robots-tag"), "noindex");
  assert.equal((await fetch(`${open.base}/js/admin/confirm.js`)).status, 200);
});

test("signed in admin pages carry the noindex meta tag", async () => {
  const client = new h.Client(open.base);
  await h.login(client);
  const page = await client.get("/admin/projects");
  assert.match(page.text, /<meta name="robots" content="noindex"/);
});

test("not found and error pages are noindex, the home page is not", async () => {
  const missing = await fetch(`${open.base}/project/no-such-project`);
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /<meta name="robots" content="noindex">/);
  const unknown = await fetch(`${open.base}/no-such-page`);
  assert.match(await unknown.text(), /<meta name="robots" content="noindex">/);
  const home = await fetch(`${open.base}/`);
  assert.doesNotMatch(await home.text(), /name="robots"/);
});

test("APP_NAME, HOME_SUBTITLE and FOOTER_TEXT change the site name, home subtitle and footer", async () => {
  const server = await startServer({
    APP_NAME: "Acme Labs",
    HOME_SUBTITLE: "Tools <for> makers",
    CATEGORIES_SUBTITLE: "Pick <a> shelf",
    FEATURED_SUBTITLE: "Our <best> picks",
    FOOTER_TEXT: "Made by {name} since 2020, updated {year} & on",
    TRUST_PROXY: "",
    ADMIN_ALLOWED_IPS: "",
  });
  try {
    const home = await (await fetch(`${server.base}/`)).text();
    assert.match(home, /<title>Acme Labs<\/title>/);
    assert.match(
      home,
      new RegExp(
        `Made by Acme Labs since 2020, updated ${new Date().getFullYear()} &amp; on`,
      ),
    );
    assert.doesNotMatch(home, /All rights reserved/);
    assert.doesNotMatch(home, /Project Hub/);
    assert.match(home, /Tools &lt;for&gt; makers/);
    assert.doesNotMatch(home, /Pick a project to see/);
    const categories = await (await fetch(`${server.base}/categories`)).text();
    assert.match(categories, /Pick &lt;a&gt; shelf/);
    assert.doesNotMatch(categories, /Browse projects by what they help you do/);
    const featured = await (await fetch(`${server.base}/featured`)).text();
    assert.match(featured, /Our &lt;best&gt; picks/);
    assert.doesNotMatch(featured, /Hand-picked projects worth a look/);
    const login = await (await fetch(`${server.base}/admin/login`)).text();
    assert.match(login, /<title>Sign in · Acme Labs Admin<\/title>/);
  } finally {
    await server.close();
  }
  const defaultHome = await (await fetch(`${open.base}/`)).text();
  const defaultCategories = await (
    await fetch(`${open.base}/categories`)
  ).text();
  assert.match(defaultCategories, /Browse projects by what they help you do\./);
  assert.match(
    await (await fetch(`${open.base}/featured`)).text(),
    /Hand-picked projects worth a look\./,
  );
  assert.match(
    defaultHome,
    /Pick a project to see its features and full version history\./,
  );
  assert.match(
    defaultHome,
    new RegExp(
      `© ${new Date().getFullYear()} Project Hub\\. All rights reserved\\.`,
    ),
  );
});

const heroTitle = (html) =>
  (html.match(/<h1 class="hero-title">([^<]*)<\/h1>/) || [])[1];

test("HOME_TITLE sets the home banner heading while the header keeps APP_NAME", async () => {
  const server = await startServer({
    APP_NAME: "Acme Labs",
    HOME_TITLE: "My <Projects>",
    TRUST_PROXY: "",
    ADMIN_ALLOWED_IPS: "",
  });
  try {
    const home = await (await fetch(`${server.base}/`)).text();
    assert.equal(heroTitle(home), "My &lt;Projects&gt;");
    assert.match(home, /<title>Acme Labs<\/title>/);
    assert.match(
      home,
      /class="brand-link[^>]*>\s*<span[\s\S]*?<\/span>\s*<span class="truncate">Acme Labs<\/span>\s*<\/a>/,
    );
    assert.doesNotMatch(home, /My &lt;Projects&gt; ·/);
  } finally {
    await server.close();
  }
});

test("a blank HOME_TITLE follows APP_NAME", async () => {
  const server = await startServer({
    APP_NAME: "Acme Labs",
    HOME_TITLE: "",
    TRUST_PROXY: "",
    ADMIN_ALLOWED_IPS: "",
  });
  try {
    assert.equal(
      heroTitle(await (await fetch(`${server.base}/`)).text()),
      "Acme Labs",
    );
  } finally {
    await server.close();
  }
});

test("startup stops on a bad allow list entry", async () => {
  const { code, stderr } = await exitOf({
    TRUST_PROXY: "1",
    ADMIN_ALLOWED_IPS: `${LISTED}, nope`,
  });
  assert.equal(code, 1);
  assert.match(
    stderr,
    /Invalid configuration: ADMIN_ALLOWED_IPS: "nope" is not an address/,
  );
});

for (const [name, min, max] of [
  ["MORE_PROJECTS", 0, 12],
  ["PER_PAGE", 1, 100],
  ["ADMIN_PER_PAGE", 1, 200],
]) {
  test(`startup stops when ${name} is not a whole number from ${min} to ${max}`, async () => {
    for (const value of [String(max + 1), String(min - 1), "two", "2.5"]) {
      const { code, stderr } = await exitOf({
        [name]: value,
        TRUST_PROXY: "",
        ADMIN_ALLOWED_IPS: "",
      });
      assert.equal(code, 1, value);
      assert.ok(
        stderr.includes(
          `Invalid configuration: ${name} must be a whole number from ${min} to ${max}.`,
        ),
        value,
      );
    }
  });
}

test("startup stops when CARD_CATEGORY_POSITION is not bottom-left or top-left", async () => {
  for (const value of ["middle", "TOP-LEFT"]) {
    const { code, stderr } = await exitOf({
      CARD_CATEGORY_POSITION: value,
      TRUST_PROXY: "",
      ADMIN_ALLOWED_IPS: "",
    });
    assert.equal(code, 1, value);
    assert.ok(
      stderr.includes(
        "Invalid configuration: CARD_CATEGORY_POSITION must be one of: bottom-left, top-left.",
      ),
      value,
    );
  }
  for (const value of ["", "  "]) {
    const server = await startServer({
      CARD_CATEGORY_POSITION: value,
      TRUST_PROXY: "",
      ADMIN_ALLOWED_IPS: "",
    });
    assert.equal((await fetch(`${server.base}/`)).status, 200);
    await server.close();
  }
});

test("startup stops when LOGO_ICON is not one of the listed icons, without listing them all", async () => {
  for (const value of ["nope", "Cubes", "cubes fa-spin", 'cubes"><script>']) {
    const { code, stderr } = await exitOf({
      LOGO_ICON: value,
      TRUST_PROXY: "",
      ADMIN_ALLOWED_IPS: "",
    });
    assert.equal(code, 1, value);
    assert.ok(
      stderr.includes(
        "Invalid configuration: LOGO_ICON must be one of the listed icons.",
      ),
      value,
    );
    assert.doesNotMatch(stderr, /rocket|bookmark|puzzle-piece/, value);
  }
});

test("a .env LOGO_ICON shows in the logo, and an empty one uses cubes", async () => {
  const markOf = (html) =>
    (html.match(/class="brand-mark[^"]*">\s*<i class="([^"]*)"/) || [])[1];
  const env = { TRUST_PROXY: "", ADMIN_ALLOWED_IPS: "" };
  const rocket = await startServer({ ...env, LOGO_ICON: " rocket " });
  assert.equal(
    markOf(await (await fetch(`${rocket.base}/`)).text()),
    "fa-solid fa-rocket",
  );
  assert.equal(
    markOf(await (await fetch(`${rocket.base}/admin/login`)).text()),
    "fa-solid fa-rocket",
  );
  await rocket.close();
  const empty = await startServer({ ...env, LOGO_ICON: "" });
  assert.equal(
    markOf(await (await fetch(`${empty.base}/`)).text()),
    "fa-solid fa-cubes",
  );
  await empty.close();
});

test("TRUST_PROXY true and false start the app instead of crashing", async () => {
  for (const trust of ["true", "false"]) {
    const server = await startServer({
      TRUST_PROXY: trust,
      ADMIN_ALLOWED_IPS: "",
    });
    assert.equal((await fetch(`${server.base}/`)).status, 200, trust);
    await server.close();
  }
});

test("startup stops when the list is set without TRUST_PROXY", async () => {
  for (const trust of ["", "0", "false"]) {
    const { code, stderr } = await exitOf({
      TRUST_PROXY: trust,
      ADMIN_ALLOWED_IPS: LISTED,
    });
    assert.equal(code, 1, trust);
    assert.match(stderr, /ADMIN_ALLOWED_IPS needs TRUST_PROXY/, trust);
  }
});
