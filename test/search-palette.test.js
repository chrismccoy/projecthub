const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SOURCE = fs.readFileSync(
  path.join(__dirname, "..", "public", "js", "search-palette.js"),
  "utf8",
);
const STORAGE_KEY = "projecthub.recentSearches";

const plain = (value) => JSON.parse(JSON.stringify(value));
const flush = async () => {
  for (let i = 0; i < 5; i += 1) await new Promise(setImmediate);
};

const makeEvent = (type, target, props = {}) => ({
  type,
  target,
  defaultPrevented: false,
  preventDefault() {
    this.defaultPrevented = true;
  },
  ...props,
});

const makeDom = () => {
  const created = [];
  const state = { activeElement: null };

  class FakeElement {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.parentNode = null;
      this.attributes = {};
      this.listeners = {};
      this.dataset = {};
      this.hidden = false;
      this.className = "";
      this.ownText = "";
      this.focusCount = 0;
      this.scrolled = 0;
    }
    get id() {
      return this.attributes.id || "";
    }
    set id(value) {
      this.attributes.id = String(value);
    }
    get classList() {
      const el = this;
      const list = () => el.className.split(/\s+/).filter(Boolean);
      return {
        add: (...names) => {
          el.className = [...new Set([...list(), ...names])].join(" ");
        },
        remove: (...names) => {
          el.className = list()
            .filter((n) => !names.includes(n))
            .join(" ");
        },
        toggle: (name, on) => {
          const has = list().includes(name);
          const want = on === undefined ? !has : on;
          if (want) el.classList.add(name);
          else el.classList.remove(name);
          return want;
        },
        contains: (name) => list().includes(name),
      };
    }
    get textContent() {
      return (
        this.ownText +
        this.children
          .map((c) => (typeof c === "string" ? c : c.textContent))
          .join("")
      );
    }
    set textContent(value) {
      this.children = [];
      this.ownText = String(value);
    }
    set innerHTML(value) {
      throw new Error(`innerHTML used with ${value}`);
    }
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    }
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attributes, name)
        ? this.attributes[name]
        : null;
    }
    removeAttribute(name) {
      delete this.attributes[name];
    }
    hasAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attributes, name);
    }
    append(...nodes) {
      for (const node of nodes) {
        if (typeof node === "string") this.children.push(node);
        else {
          node.parentNode = this;
          this.children.push(node);
        }
      }
    }
    appendChild(node) {
      this.append(node);
      return node;
    }
    replaceChildren(...nodes) {
      this.children = [];
      this.ownText = "";
      this.append(...nodes);
    }
    addEventListener(type, fn) {
      (this.listeners[type] = this.listeners[type] || []).push(fn);
    }
    dispatch(type, props) {
      const event = makeEvent(
        type,
        props && props.target ? props.target : this,
        props,
      );
      for (const fn of this.listeners[type] || []) fn(event);
      return event;
    }
    focus() {
      this.focusCount += 1;
      state.activeElement = this;
    }
    scrollIntoView() {
      this.scrolled += 1;
    }
    all() {
      return this.children
        .filter((c) => typeof c !== "string")
        .flatMap((c) => [c, ...c.all()]);
    }
    find(test) {
      return this.all().filter(test);
    }
  }

  const make = (tag, attrs = {}) => {
    const el = new FakeElement(tag);
    Object.assign(el, attrs);
    return el;
  };

  const document = {
    listeners: {},
    get activeElement() {
      return state.activeElement;
    },
    set activeElement(el) {
      state.activeElement = el;
    },
    createElement(tag) {
      created.push(tag.toLowerCase());
      return new FakeElement(tag);
    },
    createTextNode(text) {
      return String(text);
    },
    addEventListener(type, fn) {
      (this.listeners[type] = this.listeners[type] || []).push(fn);
    },
    dispatch(type, props) {
      const event = makeEvent(type, state.activeElement, props);
      for (const fn of this.listeners[type] || []) fn(event);
      return event;
    },
  };

  return { FakeElement, make, document, created };
};

const run = ({
  storage = {},
  storageThrows = false,
  storageGetterThrows = false,
  platform = "Win32",
  userAgentData,
  reply,
  termReply,
} = {}) => {
  const { make, document, created } = makeDom();
  const trigger = make("a", { href: "/search" });
  const key = make("kbd");
  key.textContent = "Ctrl K";
  const dialog = make("dialog", { open: false, showCount: 0 });
  dialog.dataset = {
    jsonUrl: "/search.json",
    termUrl: "/random/term",
    searchUrl: "/search",
  };
  dialog.showModal = function showModal() {
    this.open = true;
    this.showCount += 1;
  };
  dialog.close = function close() {
    if (!this.open) return;
    this.open = false;
    this.dispatch("close");
  };
  const form = make("form", { action: "/search", submitted: 0 });
  form.submit = function submit() {
    this.submitted += 1;
  };
  const input = make("input", { value: "", form });
  input.setAttribute("aria-expanded", "false");
  const results = make("div", { id: "search-results" });
  const recentEl = make("div", { hidden: true });
  const recentList = make("ul");
  const clear = make("button");
  const hint = make("p");
  const status = make("p");
  const message = make("div", { hidden: true });
  const closeBtn = make("button");
  const random = make("button");
  const elements = {
    "[data-search-recent]": recentEl,
    "[data-search-recent] ul": recentList,
    "[data-search-clear]": clear,
    "[data-search-hint]": hint,
    "[data-search-status]": status,
    "[data-search-message]": message,
    "[data-search-close]": closeBtn,
    "[data-search-random]": random,
    "[data-search-key]": key,
  };
  const byId = {
    "search-palette": dialog,
    "search-input": input,
    "search-results": results,
  };
  document.getElementById = (id) => byId[id] || null;
  document.querySelector = (s) => elements[s] || null;
  document.querySelectorAll = (s) =>
    s === "[data-search-open]" ? [trigger] : [];
  dialog.querySelector = document.querySelector;

  const store = new Map(Object.entries(storage));
  const localStorage = {
    getItem(k) {
      if (storageThrows) throw new Error("denied");
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      if (storageThrows) throw new Error("denied");
      store.set(k, String(v));
    },
    removeItem(k) {
      if (storageThrows) throw new Error("denied");
      store.delete(k);
    },
  };

  let now = 0;
  let nextTimer = 1;
  const timers = new Map();
  const tick = (ms) => {
    const end = now + ms;
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, t]) => t.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].fn();
    }
    now = end;
  };

  const requests = [];
  const respond = (body, ok = true) =>
    Promise.resolve({ ok, status: ok ? 200 : 500, json: async () => body });
  const fetch = (url) => {
    requests.push(url);
    if (url.startsWith("/random/term"))
      return termReply ? termReply(url) : respond({ term: "invoice" });
    return reply ? reply(url) : respond({ projects: [], categories: [] });
  };

  const location = { href: "/" };
  const navigator = { platform, userAgentData };
  const windowListeners = {};
  const sandbox = {
    document,
    navigator,
    addEventListener(type, fn) {
      (windowListeners[type] = windowListeners[type] || []).push(fn);
    },
    location,
    fetch,
    setTimeout: (fn, ms) => {
      const id = nextTimer++;
      timers.set(id, { fn, at: now + ms });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => fn(),
  };
  if (storageGetterThrows) {
    Object.defineProperty(sandbox, "localStorage", {
      get() {
        throw new Error("denied");
      },
    });
  } else {
    sandbox.localStorage = localStorage;
  }
  sandbox.window = sandbox;
  vm.runInNewContext(SOURCE, sandbox);

  const type = (text) => {
    input.value = text;
    input.dispatch("input");
  };
  const press = (k, props = {}) =>
    input.dispatch("keydown", { key: k, ...props });
  const options = () =>
    results.find((el) => el.getAttribute("role") === "option");
  const firePageHide = () =>
    (windowListeners.pagehide || []).forEach((fn) => fn({ type: "pagehide" }));
  const queryOf = (url) => new URL(url, "http://x").searchParams.get("q");
  const searches = () => requests.filter((u) => u.startsWith("/search.json"));

  return {
    window: sandbox,
    document,
    created,
    trigger,
    key,
    dialog,
    form,
    input,
    results,
    recentEl,
    recentList,
    clear,
    hint,
    status,
    message,
    closeBtn,
    random,
    store,
    tick,
    timers,
    requests,
    searches,
    respond,
    type,
    press,
    options,
    queryOf,
    firePageHide,
    location,
  };
};

const REPLY = {
  projects: [
    {
      name: "Invoice Maker",
      url: "/projects/invoice-maker",
      featured: true,
      category: {
        name: "Tools",
        url: "/categories/tools",
        iconClass: "fa-solid fa-wrench",
        colorClass: "bg-rose-100 text-rose-700",
      },
    },
    {
      name: "Quick Invoices",
      url: "/projects/quick-invoices",
      featured: false,
      category: null,
    },
  ],
  categories: [
    {
      name: "Invoicing",
      url: "/categories/invoicing",
      iconClass: "fa-solid fa-receipt",
      colorClass: "bg-amber-100 text-amber-700",
      count: 3,
    },
  ],
};

const withResults = async (body = REPLY, query = "inv", opts = {}) => {
  const page = run({
    ...opts,
    reply: () => Promise.resolve({ ok: true, json: async () => body }),
  });
  page.window.searchPalette.open();
  page.type(query);
  page.tick(150);
  await flush();
  return page;
};

test("ctrl+k and cmd+k open and prevent default", () => {
  for (const props of [
    { ctrlKey: true, key: "k" },
    { metaKey: true, key: "K" },
  ]) {
    const page = run();
    const event = page.document.dispatch("keydown", props);
    assert.equal(page.dialog.showCount, 1);
    assert.equal(page.dialog.open, true);
    assert.equal(event.defaultPrevented, true);
  }
});

test("ctrl+k while open focuses the input instead of reopening", () => {
  const page = run();
  page.window.searchPalette.open();
  page.document.activeElement = null;
  const event = page.document.dispatch("keydown", { ctrlKey: true, key: "k" });
  assert.equal(event.defaultPrevented, true);
  assert.equal(page.dialog.showCount, 1);
  assert.equal(page.document.activeElement, page.input);
});

test("plain k and other shortcuts are left alone", () => {
  const page = run();
  const plainK = page.document.dispatch("keydown", { key: "k" });
  const ctrlJ = page.document.dispatch("keydown", { ctrlKey: true, key: "j" });
  assert.equal(page.dialog.showCount, 0);
  assert.equal(plainK.defaultPrevented, false);
  assert.equal(ctrlJ.defaultPrevented, false);
});

test("trigger click opens instead of navigating", () => {
  const page = run();
  const event = page.trigger.dispatch("click", { button: 0 });
  assert.equal(event.defaultPrevented, true);
  assert.equal(page.dialog.showCount, 1);
  assert.equal(page.location.href, "/");
});

test("a ctrl click on the trigger is left to the browser", () => {
  const page = run();
  const event = page.trigger.dispatch("click", { button: 0, ctrlKey: true });
  assert.equal(event.defaultPrevented, false);
  assert.equal(page.dialog.showCount, 0);
});

test("opening clears the input and shows the hint on a first visit", () => {
  const page = run();
  page.input.value = "old";
  page.window.searchPalette.open();
  assert.equal(page.input.value, "");
  assert.equal(page.hint.hidden, false);
  assert.equal(page.recentEl.hidden, true);
  assert.equal(page.document.activeElement, page.input);
});

test("opening shows recent searches as buttons with a remove button", () => {
  const page = run({
    storage: { [STORAGE_KEY]: JSON.stringify(["invoice", "tools"]) },
  });
  page.window.searchPalette.open();
  assert.equal(page.recentEl.hidden, false);
  assert.equal(page.hint.hidden, true);
  const items = page.recentList.children;
  assert.equal(items.length, 2);
  assert.equal(items[0].tagName, "LI");
  const buttons = items[0].find((el) => el.tagName === "BUTTON");
  assert.equal(buttons.length, 2);
  assert.equal(buttons[0].getAttribute("type"), "button");
  assert.equal(buttons[0].textContent.trim(), "invoice");
  assert.equal(buttons[1].getAttribute("aria-label"), "Remove invoice");
  assert.equal(
    page.results.find((el) => el.getAttribute("role") === "option").length,
    0,
  );
});

test("debounce sends one request after 150ms", () => {
  const page = run();
  page.window.searchPalette.open();
  page.type("i");
  page.tick(50);
  page.type("in");
  page.tick(50);
  page.type("inv");
  page.tick(149);
  assert.equal(page.searches().length, 0);
  page.tick(1);
  assert.equal(page.searches().length, 1);
  assert.equal(page.queryOf(page.searches()[0]), "inv");
  assert.match(page.searches()[0], /^\/search\.json\?q=/);
});

test("clearing the box cancels the pending request and shows the recent view", () => {
  const page = run();
  page.window.searchPalette.open();
  page.type("inv");
  page.type("  ");
  page.tick(500);
  assert.equal(page.searches().length, 0);
  assert.equal(page.hint.hidden, false);
});

test("stale responses are ignored", async () => {
  const pending = {};
  const page = run({
    reply: (url) =>
      new Promise((resolve) => {
        pending[new URL(url, "http://x").searchParams.get("q")] = resolve;
      }),
  });
  const body = (name) => ({
    ok: true,
    json: async () => ({
      projects: [
        { name, url: `/projects/${name}`, featured: false, category: null },
      ],
      categories: [],
    }),
  });
  page.window.searchPalette.open();
  page.type("in");
  page.tick(150);
  page.type("inv");
  page.tick(150);
  assert.deepEqual(Object.keys(pending).sort(), ["in", "inv"]);
  pending.inv(body("B result"));
  await flush();
  pending.in(body("A result"));
  await flush();
  const text = page.results.textContent;
  assert.match(text, /B result/);
  assert.doesNotMatch(text, /A result/);
});

test("renders groups with textContent", async () => {
  const page = await withResults({
    projects: [
      {
        name: "<img src=x>",
        url: "/projects/x",
        featured: false,
        category: null,
      },
    ],
    categories: [
      {
        name: "Tools",
        url: "/categories/tools",
        iconClass: "fa-solid fa-wrench",
        colorClass: "bg-rose-100 text-rose-700",
        count: 1,
      },
    ],
  });
  assert.equal(page.created.includes("img"), false);
  const options = page.options();
  assert.equal(options[0].tagName, "A");
  assert.equal(options[0].id, "search-opt-0");
  assert.equal(options[0].href, "/projects/x");
  assert.match(options[0].textContent, /<img src=x>/);
  assert.match(options[1].textContent, /Tools/);
  assert.match(options[1].textContent, /1 project$/);
  const text = page.results.textContent;
  assert.ok(text.indexOf("Projects") < text.indexOf("Categories"));
  const last = options[options.length - 1];
  assert.equal(last.textContent, "See all results");
  assert.equal(last.href, "/search/inv");
  assert.equal(page.input.getAttribute("aria-expanded"), "true");
  assert.equal(page.status.textContent, "2 results");
});

test("class names come from the reply", async () => {
  const page = await withResults();
  const [first, second, category] = page.options();
  const label = first.find((el) => el.classList.contains("bg-rose-100"))[0];
  assert.ok(label, "label carries the color class");
  assert.match(label.className, /bg-rose-100 text-rose-700/);
  assert.match(label.textContent, /Tools/);
  assert.ok(
    label.find(
      (el) => el.tagName === "I" && el.className === "fa-solid fa-wrench",
    ).length === 1,
  );
  assert.match(first.textContent, /Featured/);
  assert.doesNotMatch(second.textContent, /Featured/);
  assert.ok(
    category.find((el) => el.className.includes("bg-amber-100 text-amber-700"))
      .length === 1,
  );
  assert.ok(
    category.find((el) => el.className === "fa-solid fa-receipt").length === 1,
  );
  assert.match(category.textContent, /3 projects/);
});

test("no results shows the message and a see all link", async () => {
  const page = await withResults({ projects: [], categories: [] }, "zzz");
  assert.equal(page.message.hidden, false);
  assert.match(
    page.message.textContent,
    /No projects or categories match 'zzz'/,
  );
  const link = page.message.find((el) => el.tagName === "A")[0];
  assert.equal(link.textContent, "See all results");
  assert.equal(link.href, "/search/zzz");
  assert.equal(page.options().length, 0);
  assert.equal(page.input.getAttribute("aria-expanded"), "false");
});

test("arrow keys wrap and set aria-activedescendant", async () => {
  const page = await withResults();
  const options = page.options();
  assert.equal(options.length, 4);
  const selected = () =>
    options
      .filter((o) => o.getAttribute("aria-selected") === "true")
      .map((o) => o.id);
  const down = page.press("ArrowDown");
  assert.equal(down.defaultPrevented, true);
  assert.equal(
    page.input.getAttribute("aria-activedescendant"),
    "search-opt-0",
  );
  assert.deepEqual(selected(), ["search-opt-0"]);
  page.press("ArrowUp");
  assert.equal(
    page.input.getAttribute("aria-activedescendant"),
    "search-opt-3",
  );
  page.press("ArrowDown");
  assert.equal(
    page.input.getAttribute("aria-activedescendant"),
    "search-opt-0",
  );
  page.press("ArrowDown");
  page.press("ArrowDown");
  page.press("ArrowDown");
  assert.deepEqual(selected(), ["search-opt-3"]);
  page.press("ArrowDown");
  assert.equal(
    page.input.getAttribute("aria-activedescendant"),
    "search-opt-0",
  );
});

test("enter saves and opens", async () => {
  const page = await withResults();
  const event = page.press("Enter");
  assert.equal(event.defaultPrevented, true);
  assert.equal(page.location.href, "/projects/invoice-maker");
  assert.equal(page.window.searchPalette.recent.load()[0], "inv");
  assert.equal(page.dialog.open, false);
});

test("enter opens the highlighted result", async () => {
  const page = await withResults();
  page.press("ArrowDown");
  page.press("ArrowDown");
  page.press("ArrowDown");
  page.press("Enter");
  assert.equal(page.location.href, "/categories/invoicing");
});

test("enter with no results goes to the clean search address and saves", async () => {
  const page = await withResults({ projects: [], categories: [] }, "zzz");
  page.press("Enter");
  assert.equal(page.form.submitted, 0);
  assert.equal(page.location.href, "/search/zzz");
  assert.equal(page.window.searchPalette.recent.load()[0], "zzz");
});

test("enter before the results arrive goes to the clean search address", () => {
  const page = run();
  page.window.searchPalette.open();
  page.type("inv");
  page.press("Enter");
  assert.equal(page.form.submitted, 0);
  assert.equal(page.location.href, "/search/inv");
  assert.equal(page.window.searchPalette.recent.load()[0], "inv");
});

test("clicking a result saves the query and opens it", async () => {
  const page = await withResults();
  const event = page.options()[1].dispatch("click", { button: 0 });
  assert.equal(event.defaultPrevented, true);
  assert.equal(page.location.href, "/projects/quick-invoices");
  assert.equal(page.window.searchPalette.recent.load()[0], "inv");
  assert.equal(page.dialog.open, false);
});

test("typing alone does not save", async () => {
  const page = await withResults();
  assert.equal(page.store.has(STORAGE_KEY), false);
});

test("recent searches keep five, newest first, no duplicates ignoring case", () => {
  const page = run();
  const { recent } = page.window.searchPalette;
  for (const q of ["a", "b", "c", "d", "e", "f"]) recent.save(q);
  recent.save("C");
  assert.deepEqual(plain(recent.load()), ["C", "f", "e", "d", "b"]);
  assert.deepEqual(JSON.parse(page.store.get(STORAGE_KEY)), [
    "C",
    "f",
    "e",
    "d",
    "b",
  ]);
});

test("save trims and ignores empty queries", () => {
  const { recent } = run().window.searchPalette;
  recent.save("  tools  ");
  recent.save("   ");
  assert.deepEqual(plain(recent.load()), ["tools"]);
});

test("remove and clear", () => {
  const { recent } = run().window.searchPalette;
  recent.save("a");
  recent.save("b");
  recent.remove("a");
  assert.deepEqual(plain(recent.load()), ["b"]);
  recent.clear();
  assert.deepEqual(plain(recent.load()), []);
});

test("recent item fills the input and searches", () => {
  const page = run({ storage: { [STORAGE_KEY]: JSON.stringify(["tools"]) } });
  page.window.searchPalette.open();
  const [button] = page.recentList.children[0].find(
    (el) => el.tagName === "BUTTON",
  );
  button.dispatch("click");
  assert.equal(page.input.value, "tools");
  assert.equal(page.queryOf(page.searches()[0]), "tools");
  assert.equal(page.document.activeElement, page.input);
});

test("remove button and clear update the list", () => {
  const page = run({
    storage: { [STORAGE_KEY]: JSON.stringify(["tools", "games"]) },
  });
  page.window.searchPalette.open();
  const remove = page.recentList.children[0].find(
    (el) => el.tagName === "BUTTON",
  )[1];
  remove.dispatch("click");
  assert.deepEqual(plain(page.window.searchPalette.recent.load()), ["games"]);
  assert.equal(page.recentList.children.length, 1);
  assert.equal(page.document.activeElement, page.input);
  page.clear.dispatch("click");
  assert.deepEqual(plain(page.window.searchPalette.recent.load()), []);
  assert.equal(page.recentEl.hidden, true);
  assert.equal(page.hint.hidden, false);
});

test("storage errors are ignored", () => {
  const page = run({ storageThrows: true });
  const { recent } = page.window.searchPalette;
  assert.deepEqual(plain(recent.load()), []);
  assert.doesNotThrow(() => page.window.searchPalette.open());
  assert.doesNotThrow(() => recent.save("x"));
  assert.doesNotThrow(() => recent.remove("x"));
  assert.doesNotThrow(() => recent.clear());
  assert.equal(page.hint.hidden, false);
  for (const bad of ["{not json", '"text"', '{"a":1}', '[1,null,"ok"]']) {
    const broken = run({ storage: { [STORAGE_KEY]: bad } });
    const loaded = plain(broken.window.searchPalette.recent.load());
    assert.deepEqual(loaded, bad === '[1,null,"ok"]' ? ["ok"] : [], bad);
    assert.doesNotThrow(() => broken.window.searchPalette.open());
  }
});

test("random search fills the input and does not save", async () => {
  const page = run({
    reply: () => Promise.resolve({ ok: true, json: async () => REPLY }),
  });
  page.window.searchPalette.open();
  page.random.dispatch("click");
  await flush();
  assert.equal(page.requests[0], "/random/term");
  assert.equal(page.input.value, "invoice");
  assert.equal(page.queryOf(page.searches()[0]), "invoice");
  assert.equal(page.options().length, 4);
  assert.equal(page.store.has(STORAGE_KEY), false);
});

test("random button hides when the term is null", async () => {
  const page = run({
    termReply: () =>
      Promise.resolve({ ok: true, json: async () => ({ term: null }) }),
  });
  page.window.searchPalette.open();
  page.random.dispatch("click");
  await flush();
  assert.equal(page.random.hidden, true);
  assert.equal(page.input.value, "");
  assert.equal(page.searches().length, 0);
});

test("fetch failure shows the unavailable message", async () => {
  for (const reply of [
    () => Promise.reject(new Error("offline")),
    () => Promise.resolve({ ok: false, json: async () => ({}) }),
  ]) {
    const page = run({ reply });
    page.window.searchPalette.open();
    page.type("inv");
    page.tick(150);
    await flush();
    assert.equal(page.message.hidden, false);
    assert.equal(page.message.textContent, "Search is not available right now");
    assert.equal(page.options().length, 0);
  }
});

test("close returns focus to the opener", () => {
  const page = run();
  page.trigger.dispatch("click", { button: 0 });
  page.closeBtn.dispatch("click");
  assert.equal(page.dialog.open, false);
  assert.equal(page.document.activeElement, page.trigger);

  const viaKeys = run();
  const field = viaKeys.document.createElement("input");
  field.focus();
  viaKeys.document.dispatch("keydown", { ctrlKey: true, key: "k" });
  const cancel = viaKeys.dialog.dispatch("cancel");
  assert.equal(cancel.defaultPrevented, true);
  assert.equal(viaKeys.dialog.open, false);
  assert.equal(viaKeys.document.activeElement, field);
});

test("escape in the input closes even when it holds text", () => {
  const page = run();
  page.trigger.dispatch("click", { button: 0 });
  page.type("inv");
  const event = page.press("Escape");
  assert.equal(event.defaultPrevented, true);
  assert.equal(page.dialog.open, false);
  assert.equal(page.document.activeElement, page.trigger);
  page.tick(500);
  assert.equal(page.searches().length, 0);
});

test("a click on the backdrop closes, a click inside does not", () => {
  const page = run();
  page.window.searchPalette.open();
  page.dialog.dispatch("click", { target: page.input });
  assert.equal(page.dialog.open, true);
  page.dialog.dispatch("click", { target: page.dialog });
  assert.equal(page.dialog.open, false);
});

test("a reply after closing is dropped", async () => {
  let resolve;
  const page = run({ reply: () => new Promise((r) => (resolve = r)) });
  page.window.searchPalette.open();
  page.type("inv");
  page.tick(150);
  page.window.searchPalette.close();
  resolve({ ok: true, json: async () => REPLY });
  await flush();
  assert.equal(page.options().length, 0);
});

test("mac shows ⌘K", () => {
  assert.equal(run({ platform: "MacIntel" }).key.textContent, "⌘K");
  assert.equal(
    run({ platform: "", userAgentData: { platform: "macOS" } }).key.textContent,
    "⌘K",
  );
  assert.equal(run({ platform: "Win32" }).key.textContent, "Ctrl K");
});

test("a non mac userAgentData platform keeps Ctrl K", () => {
  assert.equal(
    run({ platform: "MacIntel", userAgentData: { platform: "Windows" } }).key
      .textContent,
    "Ctrl K",
  );
  assert.equal(
    run({ platform: "", userAgentData: { platform: "Linux" } }).key.textContent,
    "Ctrl K",
  );
});

test("a throwing localStorage getter is tolerated", () => {
  const page = run({ storageGetterThrows: true });
  const { recent } = page.window.searchPalette;
  assert.deepEqual(plain(recent.load()), []);
  assert.doesNotThrow(() => page.window.searchPalette.open());
  assert.equal(page.dialog.open, true);
  assert.doesNotThrow(() => recent.save("x"));
  assert.doesNotThrow(() => recent.remove("x"));
  assert.doesNotThrow(() => recent.clear());
  assert.equal(page.hint.hidden, false);
});

test("enter on the highlighted see all row goes to the search page", async () => {
  const page = await withResults();
  page.press("ArrowUp");
  assert.equal(
    page.input.getAttribute("aria-activedescendant"),
    "search-opt-3",
  );
  page.press("Enter");
  assert.equal(page.location.href, "/search/inv");
  assert.equal(page.window.searchPalette.recent.load()[0], "inv");
  assert.equal(page.dialog.open, false);
});

test("typing again drops a reply still in flight for older text", async () => {
  let resolve;
  const page = run({ reply: () => new Promise((r) => (resolve = r)) });
  page.window.searchPalette.open();
  page.type("in");
  page.tick(150);
  page.type("inv");
  resolve({ ok: true, json: async () => REPLY });
  await flush();
  assert.equal(page.options().length, 0);
  assert.equal(page.results.textContent, "");
});

test("typing after random search keeps what the visitor typed", async () => {
  let resolveTerm;
  const page = run({ termReply: () => new Promise((r) => (resolveTerm = r)) });
  page.window.searchPalette.open();
  page.random.dispatch("click");
  page.type("abc");
  resolveTerm({ ok: true, json: async () => ({ term: "invoice" }) });
  await flush();
  assert.equal(page.input.value, "abc");
  assert.equal(page.searches().length, 0);
});

test("hovering an option moves the keyboard highlight", async () => {
  const page = await withResults();
  const options = page.options();
  const selected = () =>
    options
      .filter((o) => o.getAttribute("aria-selected") === "true")
      .map((o) => o.id);
  page.press("ArrowDown");
  assert.deepEqual(selected(), ["search-opt-0"]);
  options[2].dispatch("mousemove");
  assert.deepEqual(selected(), ["search-opt-2"]);
  assert.equal(
    page.input.getAttribute("aria-activedescendant"),
    "search-opt-2",
  );
  page.press("ArrowDown");
  assert.deepEqual(selected(), ["search-opt-3"]);
});

test("escape during composition does not close", () => {
  const page = run();
  page.window.searchPalette.open();
  const event = page.press("Escape", { isComposing: true });
  assert.equal(event.defaultPrevented, false);
  assert.equal(page.dialog.open, true);
  page.press("Escape");
  assert.equal(page.dialog.open, false);
});

test("pagehide closes the palette", () => {
  const page = run();
  page.window.searchPalette.open();
  page.firePageHide();
  assert.equal(page.dialog.open, false);
});
