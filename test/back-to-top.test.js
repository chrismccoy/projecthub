const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const h = require("./helpers");

const SOURCE = fs.readFileSync(
  path.join(__dirname, "..", "public", "js", "back-to-top.js"),
  "utf8",
);

const makeEl = (extra = {}) => {
  const classes = new Set();
  return {
    hidden: true,
    listeners: {},
    classList: {
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    addEventListener(type, fn) {
      this.listeners[type] = fn;
    },
    ...extra,
  };
};

const run = ({
  scrollY = 0,
  innerHeight = 800,
  reduce = false,
  withButton = true,
  admin = false,
} = {}) => {
  const button = makeEl();
  const focusable = (name) =>
    makeEl({
      name,
      focused: [],
      canFocus: true,
      focus(options) {
        this.focused.push({ ...options });
        if (this.canFocus) document.activeElement = this;
      },
    });
  const brand = focusable("brand");
  const hiddenBrand = focusable("hidden");
  hiddenBrand.canFocus = false;
  const viewSite = focusable("view-site");
  const links = admin
    ? { topbar: hiddenBrand, aside: brand, public: viewSite }
    : { topbar: null, aside: null, public: brand };
  const frames = [];
  const scrolls = [];
  const document = {
    activeElement: null,
    querySelector: (s) => {
      if (s === ".back-to-top") return withButton ? button : null;
      if (s.startsWith('header a[href^="/admin"]')) return links.topbar;
      if (s.startsWith("aside")) return links.aside;
      if (s.startsWith('header a[href="/"]'))
        return s.includes(':not([target="_blank"])') ? links.public : viewSite;
      return null;
    },
  };
  const window = {
    scrollY,
    innerHeight,
    listeners: {},
    addEventListener(type, fn, options) {
      this.listeners[type] = { fn, options };
    },
    requestAnimationFrame: (fn) => frames.push(fn),
    scrollTo: (options) => scrolls.push({ ...options }),
    matchMedia: (q) => ({
      matches: reduce && q === "(prefers-reduced-motion: reduce)",
    }),
  };
  vm.runInNewContext(SOURCE, { window, document });
  const flush = () => frames.splice(0).forEach((fn) => fn());
  const scrollTo = (y) => {
    window.scrollY = y;
    window.listeners.scroll.fn();
    flush();
  };
  return {
    button,
    brand,
    hiddenBrand,
    viewSite,
    window,
    frames,
    scrolls,
    scrollTo,
  };
};

test("button is unhidden by the script, and stays invisible at the top", () => {
  const { button } = run();
  assert.equal(button.hidden, false);
  assert.equal(button.classList.contains("is-visible"), false);
});

test("page restored mid scroll shows the button on load", () => {
  const { button } = run({ scrollY: 1200 });
  assert.equal(button.classList.contains("is-visible"), true);
});

test("shown past one screen height, hidden again near the top", () => {
  const { button, scrollTo } = run({ innerHeight: 800 });
  scrollTo(600);
  assert.equal(button.classList.contains("is-visible"), false);
  scrollTo(601);
  assert.equal(button.classList.contains("is-visible"), true);
  scrollTo(100);
  assert.equal(button.classList.contains("is-visible"), false);
});

test("scroll listener is passive and throttled with one animation frame", () => {
  const { window, frames } = run();
  assert.equal(window.listeners.scroll.options.passive, true);
  window.listeners.scroll.fn();
  window.listeners.scroll.fn();
  window.listeners.scroll.fn();
  assert.equal(frames.length, 1);
});

test("click scrolls to the top smoothly and focuses the public brand link", () => {
  const { button, scrolls, brand } = run({ scrollY: 2000 });
  button.listeners.click();
  assert.deepEqual(scrolls, [{ top: 0, behavior: "smooth" }]);
  assert.deepEqual(brand.focused, [{ preventScroll: true }]);
});

test("on admin pages focus skips the hidden brand and the View site link and lands on the sidebar brand", () => {
  const { button, brand, hiddenBrand, viewSite } = run({
    scrollY: 2000,
    admin: true,
  });
  button.listeners.click();
  assert.equal(hiddenBrand.focused.length, 1);
  assert.equal(viewSite.focused.length, 0);
  assert.deepEqual(brand.focused, [{ preventScroll: true }]);
});

test("the focus selectors exclude links that open a new tab", () => {
  const { window } = run();
  assert.equal(window.backToTopLinks.length, 3);
  for (const selector of window.backToTopLinks)
    assert.ok(selector.includes(':not([target="_blank"])'), selector);
});

test("threshold is capped at 600 pixels so short pages on tall screens still show it", () => {
  const tall = run({ innerHeight: 900, scrollY: 650 });
  assert.equal(tall.button.classList.contains("is-visible"), true);
  const nearTop = run({ innerHeight: 900, scrollY: 600 });
  assert.equal(nearTop.button.classList.contains("is-visible"), false);
  const small = run({ innerHeight: 400, scrollY: 450 });
  assert.equal(small.button.classList.contains("is-visible"), true);
  const smallTop = run({ innerHeight: 400, scrollY: 400 });
  assert.equal(smallTop.button.classList.contains("is-visible"), false);
});

test("click uses instant scrolling under reduced motion", () => {
  const { button, scrolls } = run({ scrollY: 2000, reduce: true });
  button.listeners.click();
  assert.deepEqual(scrolls, [{ top: 0, behavior: "auto" }]);
});

test("script does nothing without a button", () => {
  assert.doesNotThrow(() => run({ withButton: false }));
});

let app;
before(async () => {
  app = await h.startApp();
});
after(async () => {
  await app.close();
});

const BUTTON =
  /<button type="button" class="back-to-top" aria-label="Back to top" hidden>\s*<i class="fa-solid fa-arrow-up" aria-hidden="true"><\/i>\s*<\/button>/;
const SCRIPT = '<script src="/js/back-to-top.js" defer></script>';

test("public pages carry the hidden button and the deferred script once", async () => {
  h.seedDb({});
  for (const url of ["/", "/updates", "/categories"]) {
    const { text } = await new h.Client(app.base).get(url);
    assert.match(text, BUTTON, url);
    assert.equal(text.split(SCRIPT).length - 1, 1, url);
  }
});

test("admin pages carry the hidden button and the deferred script once", async () => {
  const client = new h.Client(app.base);
  await h.login(client);
  for (const url of ["/admin/projects", "/admin/categories/manage"]) {
    const { text } = await client.get(url);
    assert.match(text, BUTTON, url);
    assert.equal(text.split(SCRIPT).length - 1, 1, url);
  }
});

test("the login page has no button", async () => {
  const { text } = await new h.Client(app.base).get("/admin/login");
  assert.doesNotMatch(text, /back-to-top/);
});

test("the script is served outside the admin allow list", async () => {
  const res = await new h.Client(app.base).get("/js/back-to-top.js");
  assert.equal(res.status, 200);
});

test("compiled css hides the button when printing and keeps it unclickable while hidden", () => {
  const css = fs.readFileSync(
    path.join(__dirname, "..", "public", "css", "app.css"),
    "utf8",
  );
  assert.match(css, /@media print\{\.back-to-top\{display:none\}\}/);
  assert.match(css, /\.back-to-top\{[^}]*visibility:hidden[^}]*\}/);
  assert.match(css, /\.back-to-top\{[^}]*pointer-events:none[^}]*\}/);
});
