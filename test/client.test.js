const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ADMIN_JS = path.join(__dirname, "..", "public", "js", "admin");
const SOURCE = ["dropzone.js", "feature-form.js", "preview.js"]
  .map((file) => fs.readFileSync(path.join(ADMIN_JS, file), "utf8"))
  .join("\n");

class El {
  constructor(tag, attrs = {}) {
    this.tagName = tag.toUpperCase();
    this.attrs = { ...attrs };
    this.id = attrs.id || "";
    this.children = [];
    this.parent = null;
    this.listeners = {};
    this.dataset = {};
    this.value = attrs.value || "";
    this.files = [];
    this._text = "";
    this.innerHTMLWrites = [];
    this.hidden = undefined;
    this.disabled = undefined;
    this.style = {};
    const classes = new Set((attrs.class || "").split(/\s+/).filter(Boolean));
    this.classList = {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      contains: (c) => classes.has(c),
      toggle: (c, on) =>
        (on ?? !classes.has(c)) ? classes.add(c) : classes.delete(c),
    };
  }
  set innerHTML(v) {
    this.innerHTMLWrites.push(v);
    this.children = [];
  }
  set textContent(v) {
    this._text = v;
  }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join("");
  }
  set className(v) {
    v.split(/\s+/).forEach((c) => this.classList.add(c));
  }
  insertBefore(node, ref) {
    this.children = this.children.filter((c) => c !== node);
    const at = ref ? this.children.indexOf(ref) : this.children.length;
    this.children.splice(at, 0, node);
    node.parent = this;
    return node;
  }
  remove() {
    if (this.parent)
      this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  get offsetTop() {
    return this.parent && this.parent.layout ? this.parent.layout(this) : 0;
  }
  get clientTop() {
    return 0;
  }
  get offsetHeight() {
    return this.parent && this.parent.layout ? 50 : 0;
  }
  getBoundingClientRect() {
    const base = this.parent ? this.parent.getBoundingClientRect().top : 0;
    return { top: base + this.offsetTop, height: this.offsetHeight };
  }
  appendChild(c) {
    c.parent = this;
    this.children.push(c);
    return c;
  }
  append(...cs) {
    cs.forEach((c) => this.appendChild(c));
  }
  replaceChildren(...cs) {
    this.children = [];
    cs.forEach((c) => this.appendChild(c));
  }
  addEventListener(type, fn) {
    (this.listeners[type] ||= []).push(fn);
  }
  dispatch(type, event = {}) {
    for (const fn of this.listeners[type] || [])
      fn({ target: this, preventDefault() {}, ...event });
  }
  click() {}
  focus() {
    El.focusOrder.push(this);
  }
  getAttribute(n) {
    return this.attrs[n];
  }
  setAttribute(n, v) {
    this.attrs[n] = v;
  }
  all() {
    return this.children.flatMap((c) => [c, ...c.all()]);
  }
  matchesSel(sel) {
    if (sel.startsWith("#")) return this.id === sel.slice(1);
    let m = sel.match(/^(\w+)?\[([\w-]+)(\$?)="([^"]+)"\]$/);
    if (m) {
      const [, tag, attr, suffix, val] = m;
      if (tag && this.tagName !== tag.toUpperCase()) return false;
      const v = this.attrs[attr];
      return suffix ? typeof v === "string" && v.endsWith(val) : v === val;
    }
    m = sel.match(/^form input\[name="(\w+)"\]$/);
    if (m) return this.tagName === "INPUT" && this.attrs.name === m[1];
    if (sel.startsWith(".")) return this.classList.contains(sel.slice(1));
    return false;
  }
  querySelector(sel) {
    return this.all().find((e) => e.matchesSel(sel)) || null;
  }
  querySelectorAll(sel) {
    return this.all().filter((e) => e.matchesSel(sel));
  }
  closest(sel) {
    let e = this;
    while (e) {
      if (sel === "form" ? e.tagName === "FORM" : e.matchesSel(sel)) return e;
      e = e.parent;
    }
    return null;
  }
}

El.focusOrder = [];

const runEditPage = ({
  videoOption = "none",
  fetch = async () => ({ ok: true, json: async () => ({ html: "" }) }),
} = {}) => {
  const doc = new El("html");
  const section = doc.appendChild(
    new El("section", { id: "features-section" }),
  );
  const form = section.appendChild(
    new El("form", {
      action: "/admin/features/save/p1",
      method: "POST",
      "data-role": "feature-form",
      "data-video-option": videoOption,
      "data-video-url": "",
    }),
  );
  form.appendChild(new El("input", { name: "featureId", value: "f1" }));
  form.appendChild(new El("input", { name: "_csrf", value: "tok123" }));
  const field = form.appendChild(
    new El("div", { "data-role": "markdown-field" }),
  );
  field.dataset.url = "/admin/preview";
  field.appendChild(
    new El("button", { "data-action": "show-write", "aria-pressed": "true" }),
  );
  field.appendChild(
    new El("button", {
      "data-action": "show-preview",
      "aria-pressed": "false",
    }),
  );
  field.appendChild(
    new El("textarea", { name: "content", "data-role": "content" }),
  );
  field.appendChild(
    new El("div", { "data-role": "markdown-preview", class: "hidden" }),
  );
  const shotZone = form.appendChild(
    new El("div", { "data-role": "screenshot-dropzone" }),
  );
  shotZone.appendChild(
    new El("input", {
      name: "newScreenshots",
      "data-role": "screenshot-input",
    }),
  );
  form.appendChild(new El("div", { "data-role": "screenshot-preview" }));
  form.appendChild(new El("button", { "data-role": "md-trigger" }));
  form.appendChild(new El("input", { "data-role": "md-input" }));
  const videoZone = form.appendChild(
    new El("div", { "data-role": "video-dropzone" }),
  );
  videoZone.appendChild(
    new El("input", { name: "newVideo", "data-role": "video-input" }),
  );
  form.appendChild(new El("div", { "data-role": "video-preview" }));

  const errors = [];
  const alerts = [];
  const urls = [];
  const domListeners = {};
  const document = {
    addEventListener: (t, fn) => (domListeners[t] ||= []).push(fn),
    getElementById: (id) => doc.querySelector(`#${id}`),
    querySelector: (s) => doc.querySelector(s),
    querySelectorAll: (s) => doc.querySelectorAll(s),
    createElement: (t) => new El(t),
  };
  class DataTransfer {
    constructor() {
      const list = [];
      this.items = { add: (f) => list.push(f) };
      this.files = list;
    }
  }
  let n = 0;
  const sandbox = {
    document,
    alert: (m) => alerts.push(m),
    DataTransfer,
    URL: {
      createObjectURL: () => `blob:${++n}`,
      revokeObjectURL: (u) => urls.push(u),
    },
    FileReader: class {
      readAsDataURL() {}
      readAsText(f) {
        setImmediate(
          () => this.onload && this.onload({ target: { result: f.text } }),
        );
      }
    },
    console,
    setImmediate,
    fetch,
    URLSearchParams,
  };
  vm.runInNewContext(SOURCE, sandbox);
  domListeners.DOMContentLoaded.forEach((fn) => fn());
  return { doc, form, errors, alerts, urls, sandbox };
};

test("#20 saving the feature form never throws, whatever video option it starts with", () => {
  for (const videoOption of ["none", "embed", "upload"]) {
    const { form } = runEditPage({ videoOption });
    assert.doesNotThrow(
      () => form.dispatch("submit"),
      `videoOption=${videoOption}`,
    );
  }
});

test("#21 file previews never parse file names as HTML and render in order", () => {
  const { doc } = runEditPage();
  const input = doc.querySelector('[data-role="screenshot-input"]');
  const preview = doc.querySelector('[data-role="screenshot-preview"]');
  const evil = { name: "<img src=x onerror=alert(1)>.png", type: "image/png" };
  const second = { name: "b.png", type: "image/png" };
  input.dispatch("change", { target: { files: [evil, second] } });

  assert.equal(
    preview.innerHTMLWrites.length,
    0,
    "preview must not use innerHTML",
  );
  const names = preview
    .querySelectorAll(".file-name")
    .map((e) => e.textContent);
  assert.deepEqual(
    names,
    [evil.name, "b.png"],
    "previews must be synchronous and ordered",
  );
});

test("#22 a Markdown file with an upper-case .MD extension is accepted", async () => {
  const { doc, alerts } = runEditPage();
  const picker = doc.querySelector('[data-role="md-input"]');
  const textarea = doc.querySelector('textarea[name="content"]');
  picker.dispatch("change", {
    target: { files: [{ name: "NOTES.MD", type: "", text: "# Hi" }] },
  });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(alerts, []);
  assert.equal(textarea.value, "# Hi");
});

const flush = () => new Promise((r) => setImmediate(r));

test("preview of empty text shows a message and makes no request", async () => {
  const calls = [];
  const { doc } = runEditPage({ fetch: async (...args) => calls.push(args) });
  const textarea = doc.querySelector('textarea[name="content"]');
  const preview = doc.querySelector('[data-role="markdown-preview"]');
  textarea.value = "   ";
  doc.querySelector('[data-action="show-preview"]').dispatch("click");
  await flush();
  assert.equal(preview.textContent, "Nothing to preview");
  assert.equal(calls.length, 0);
  assert.equal(preview.classList.contains("hidden"), false);
  assert.equal(textarea.classList.contains("hidden"), true);
});

test("preview posts the current text with the CSRF token and shows the returned HTML", async () => {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ html: "<h1>Hi</h1>" }) };
  };
  const { doc } = runEditPage({ fetch });
  const textarea = doc.querySelector('textarea[name="content"]');
  const preview = doc.querySelector('[data-role="markdown-preview"]');
  textarea.value = "# Hi";
  doc.querySelector('[data-action="show-preview"]').dispatch("click");
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/admin/preview");
  assert.equal(calls[0].options.method, "POST");
  assert.match(calls[0].options.body, /content=%23\+Hi/);
  assert.match(calls[0].options.body, /_csrf=tok123/);
  assert.deepEqual(preview.innerHTMLWrites, ["<h1>Hi</h1>"]);
  assert.equal(
    doc
      .querySelector('[data-action="show-preview"]')
      .getAttribute("aria-pressed"),
    "true",
  );
});

test("a failed preview request shows an error and Write brings the textarea back", async () => {
  const { doc } = runEditPage({
    fetch: async () => Promise.reject(new Error("offline")),
  });
  const textarea = doc.querySelector('textarea[name="content"]');
  const preview = doc.querySelector('[data-role="markdown-preview"]');
  textarea.value = "text";
  doc.querySelector('[data-action="show-preview"]').dispatch("click");
  await flush();
  assert.equal(preview.textContent, "The preview could not be loaded.");
  doc.querySelector('[data-action="show-write"]').dispatch("click");
  assert.equal(textarea.classList.contains("hidden"), false);
  assert.equal(preview.classList.contains("hidden"), true);
  assert.equal(
    doc
      .querySelector('[data-action="show-write"]')
      .getAttribute("aria-pressed"),
    "true",
  );
});

test("a non-OK preview response shows the error text", async () => {
  const { doc } = runEditPage({
    fetch: async () => ({ ok: false, json: async () => ({}) }),
  });
  doc.querySelector('textarea[name="content"]').value = "text";
  doc.querySelector('[data-action="show-preview"]').dispatch("click");
  await flush();
  assert.equal(
    doc.querySelector('[data-role="markdown-preview"]').textContent,
    "The preview could not be loaded.",
  );
});

const REORDER_SOURCE = fs.readFileSync(
  path.join(ADMIN_JS, "reorder.js"),
  "utf8",
);

const PROJECTS = [
  { id: "a", name: "Alpha", category: "Tools" },
  { id: "b", name: "Beta <b>x</b>", category: null },
  { id: "c", name: "Gamma", category: null },
];

const orderFetch = (saveFetch) => async (url, options) => {
  if (url === "/admin/projects/order")
    return { ok: true, json: async () => ({ projects: PROJECTS }) };
  return saveFetch(url, options);
};

const setupReorderPage = ({
  fetch,
  manualTimers = false,
  reload = () => {},
  reducedMotion = false,
}) => {
  const doc = new El("html");
  const root = doc.appendChild(new El("div", { "data-role": "reorder-root" }));
  root.dataset.orderUrl = "/admin/projects/order";
  root.dataset.saveUrl = "/admin/projects/reorder";
  root.dataset.csrf = "tok123";
  const button = root.appendChild(
    new El("button", { "data-action": "toggle-reorder" }),
  );
  button.hidden = true;
  const label = button.appendChild(
    new El("span", { "data-role": "reorder-label" }),
  );
  label.textContent = "Reorder";
  const status = root.appendChild(
    new El("p", { "data-role": "reorder-status", "aria-live": "polite" }),
  );
  const panel = root.appendChild(
    new El("div", { "data-role": "reorder-panel" }),
  );
  panel.hidden = true;
  const table = root.appendChild(
    new El("div", { "data-role": "project-table" }),
  );
  const footer = root.appendChild(
    new El("div", { "data-role": "project-footer" }),
  );
  const domListeners = {};
  const winListeners = {};
  const listenerOptions = [];
  const listenOn = (store, target) => ({
    addEventListener: (t, fn, options) => {
      (store[t] ||= []).push(fn);
      listenerOptions.push({ target, type: t, options });
    },
    removeEventListener: (t, fn) => {
      store[t] = (store[t] || []).filter((f) => f !== fn);
    },
  });
  const document = {
    ...listenOn(domListeners, "document"),
    documentElement: doc,
    visibilityState: "visible",
    querySelector: (s) => doc.querySelector(s),
    querySelectorAll: (s) => doc.querySelectorAll(s),
    createElement: (tag) => new El(tag),
  };
  const scrolls = [];
  const timers = [];
  const frames = [];
  const cancelled = [];
  const focusLog = [];
  button.focus = () => focusLog.push("button");
  const sandbox = {
    document,
    fetch,
    URLSearchParams,
    console,
    window: {
      ...listenOn(winListeners, "window"),
      scrollBy: (x, y) => scrolls.push(y),
      innerHeight: 800,
      location: { reload },
      matchMedia: (query) => ({
        matches: reducedMotion && query === "(prefers-reduced-motion: reduce)",
      }),
    },
    setTimeout: manualTimers
      ? (fn) => timers.push(fn)
      : (fn) => {
          fn();
          return 0;
        },
    clearTimeout: () => {},
    requestAnimationFrame: (fn) => frames.push(fn),
    cancelAnimationFrame: (id) => cancelled.push(id),
  };
  vm.runInNewContext(REORDER_SOURCE, sandbox);
  domListeners.DOMContentLoaded.forEach((fn) => fn());
  const fire = (type, event) =>
    (domListeners[type] || [])
      .slice()
      .forEach((fn) => fn({ pointerId: 1, preventDefault() {}, ...event }));
  const fireWindow = (type) =>
    (winListeners[type] || []).slice().forEach((fn) => fn({}));
  const dragListeners = () =>
    [
      ...Object.entries(domListeners).filter(
        ([t, fns]) => t !== "DOMContentLoaded" && fns.length > 0,
      ),
      ...Object.entries(winListeners).filter(([, fns]) => fns.length > 0),
    ].map(([t]) => t);
  const runFrames = () => frames.splice(0).forEach((frame) => frame());
  return {
    doc,
    document,
    root,
    button,
    label,
    status,
    panel,
    table,
    footer,
    fire,
    fireWindow,
    dragListeners,
    listenerOptions,
    runFrames,
    scrolls,
    timers,
    frames,
    cancelled,
    focusLog,
  };
};

const runReorderPage = async ({ fetch, ...options }) => {
  const page = setupReorderPage({ fetch: orderFetch(fetch), ...options });
  page.button.dispatch("click");
  await flush();
  const list = page.panel.querySelector('[data-role="reorder-list"]');
  const rows = list.children.slice();
  const order = () => {
    const dragged = list.children.find((c) =>
      c.classList.contains("reorder-dragging"),
    );
    return list.children
      .filter((c) => c !== dragged)
      .map((c) =>
        c.classList.contains("reorder-placeholder")
          ? dragged.dataset.id
          : c.dataset.id,
      );
  };
  const focused = [];
  rows.forEach((row) => {
    const handle = row.querySelector('[data-role="drag-handle"]');
    handle.focus = () => focused.push(row.dataset.id);
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};
  });
  let listTop = 0;
  list.getBoundingClientRect = () => ({ top: listTop, height: 150 });
  const scrollListTo = (top) => {
    listTop = top;
  };
  list.layout = (el) => {
    if (el.classList.contains("reorder-dragging"))
      return parseFloat(el.style.top) || 0;
    const flow = list.children.filter(
      (c) => !c.classList.contains("reorder-dragging"),
    );
    return flow.indexOf(el) * 50;
  };
  const placeholders = () =>
    list.children.filter((c) => c.classList.contains("reorder-placeholder"));
  const moveTo = (clientY, event = {}) => {
    page.fire("pointermove", { clientY, ...event });
    page.runFrames();
  };
  return {
    ...page,
    list,
    rows,
    order,
    focused,
    placeholders,
    scrollListTo,
    moveTo,
  };
};

test("Reorder fetches the order, builds one safe row per project and swaps the table for the list", async () => {
  const urls = [];
  const page = setupReorderPage({
    fetch: async (url) => {
      urls.push(url);
      return { ok: true, json: async () => ({ projects: PROJECTS }) };
    },
  });
  assert.equal(page.button.hidden, false);
  page.button.dispatch("click");
  assert.equal(page.button.disabled, true);
  await flush();
  assert.deepEqual(urls, ["/admin/projects/order"]);
  assert.equal(page.button.disabled, false);
  const list = page.panel.querySelector('[data-role="reorder-list"]');
  assert.deepEqual(
    list.children.map((r) => r.dataset.id),
    ["a", "b", "c"],
  );
  const names = list.children.map(
    (r) => r.querySelector('[data-role="project-name"]').textContent,
  );
  assert.deepEqual(names, ["Alpha", "Beta <b>x</b>", "Gamma"]);
  assert.equal(list.children[0].querySelector(".chip").textContent, "Tools");
  assert.equal(list.children[1].querySelector(".chip"), null);
  assert.equal(
    page.doc
      .all()
      .some(
        (e) => e.innerHTMLWrites.length > 0 && e.innerHTMLWrites.some(Boolean),
      ),
    false,
  );
  assert.equal(page.table.hidden, true);
  assert.equal(page.footer.hidden, true);
  assert.equal(page.panel.hidden, false);
  assert.equal(page.label.textContent, "Done");
  assert.deepEqual(page.focusLog, []);
});

test("focus moves to the first handle when the list appears", async () => {
  const page = setupReorderPage({
    fetch: orderFetch(async () => ({ ok: true })),
  });
  El.focusOrder.length = 0;
  page.button.dispatch("click");
  await flush();
  const first = page.panel.querySelector('[data-role="drag-handle"]');
  assert.equal(El.focusOrder.at(-1), first);
  assert.equal(first.getAttribute("aria-label"), "Move Alpha");
});

test("a failed fetch keeps the table, shows a message and the button works again", async () => {
  const page = setupReorderPage({
    fetch: async () => ({ ok: false, json: async () => ({}) }),
  });
  page.button.dispatch("click");
  await flush();
  assert.equal(page.table.hidden, undefined);
  assert.equal(page.panel.hidden, true);
  assert.equal(page.footer.hidden, undefined);
  assert.equal(
    page.status.textContent,
    "Could not load the projects. Try again.",
  );
  assert.equal(page.button.disabled, false);
  assert.deepEqual(page.focusLog, ["button"]);
  assert.equal(page.label.textContent, "Reorder");
  const rejected = setupReorderPage({
    fetch: () => Promise.reject(new Error("offline")),
  });
  rejected.button.dispatch("click");
  await flush();
  assert.equal(
    rejected.status.textContent,
    "Could not load the projects. Try again.",
  );
  assert.equal(rejected.table.hidden, undefined);
});

test("Done reloads the dashboard after pending saves and puts focus on the button", async () => {
  let reloads = 0;
  let release;
  const page = setupReorderPage({
    fetch: orderFetch(
      () =>
        new Promise(
          (resolve) =>
            (release = () =>
              resolve({ ok: true, json: async () => ({ ok: true }) })),
        ),
    ),
    reload: () => reloads++,
  });
  page.button.dispatch("click");
  await flush();
  page.panel
    .querySelector('[data-role="drag-handle"]')
    .dispatch("keydown", { key: "ArrowDown", altKey: true });
  page.button.dispatch("click");
  await flush();
  assert.equal(reloads, 0);
  release();
  await flush();
  assert.equal(reloads, 1);
  assert.deepEqual(page.focusLog, ["button"]);
});

test("Done with nothing pending reloads at once", async () => {
  let reloads = 0;
  const page = setupReorderPage({
    fetch: orderFetch(async () => ({ ok: true })),
    reload: () => reloads++,
  });
  page.button.dispatch("click");
  await flush();
  page.button.dispatch("click");
  await flush();
  assert.equal(reloads, 1);
});

test("Alt+ArrowDown on the first handle moves its row second and posts the new order", async () => {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ ok: true }) };
  };
  const { rows, status, order, focused } = await runReorderPage({ fetch });
  const prevented = [];
  rows[0].querySelector('[data-role="drag-handle"]').dispatch("keydown", {
    key: "ArrowDown",
    altKey: true,
    preventDefault: () => prevented.push(true),
  });
  assert.deepEqual(order(), ["b", "a", "c"]);
  assert.equal(prevented.length, 1);
  assert.deepEqual(focused, ["a"]);
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/admin/projects/reorder");
  assert.equal(calls[0].options.method, "POST");
  assert.match(calls[0].options.body, /_csrf=tok123/);
  assert.match(calls[0].options.body, /order=b%2Ca%2Cc/);
  assert.equal(status.textContent, "Order saved");
});

test("a failed save puts the rows back and shows the error text", async () => {
  const fetch = async () => ({ ok: false, json: async () => ({ error: "x" }) });
  const { rows, status, order } = await runReorderPage({ fetch });
  rows[0]
    .querySelector('[data-role="drag-handle"]')
    .dispatch("keydown", { key: "ArrowDown", altKey: true });
  assert.deepEqual(order(), ["b", "a", "c"]);
  await flush();
  assert.deepEqual(order(), ["a", "b", "c"]);
  assert.equal(
    status.textContent,
    "Could not save the order. Reload the page and try again.",
  );
});

test("a rejected request also restores the order, and a move during a save is sent after it", async () => {
  const calls = [];
  let release;
  const fetch = (url, options) => {
    calls.push(options.body);
    if (calls.length === 1) {
      return new Promise((resolve) => {
        release = () => resolve({ ok: true, json: async () => ({ ok: true }) });
      });
    }
    return Promise.reject(new Error("offline"));
  };
  const { rows, status, order } = await runReorderPage({ fetch });
  rows[0]
    .querySelector('[data-role="drag-handle"]')
    .dispatch("keydown", { key: "ArrowDown", altKey: true });
  rows[2]
    .querySelector('[data-role="drag-handle"]')
    .dispatch("keydown", { key: "ArrowUp", altKey: true });
  await flush();
  assert.equal(calls.length, 1);
  release();
  await flush();
  assert.equal(calls.length, 2);
  assert.match(calls[1], /order=b%2Cc%2Ca/);
  assert.deepEqual(order(), ["b", "a", "c"]);
  assert.equal(
    status.textContent,
    "Could not save the order. Reload the page and try again.",
  );
});

test("plain arrow keys and edge moves do nothing", async () => {
  const calls = [];
  const { rows, order } = await runReorderPage({
    fetch: async (...a) => calls.push(a),
  });
  rows[0]
    .querySelector('[data-role="drag-handle"]')
    .dispatch("keydown", { key: "ArrowDown", altKey: false });
  rows[0]
    .querySelector('[data-role="drag-handle"]')
    .dispatch("keydown", { key: "ArrowUp", altKey: true });
  rows[2]
    .querySelector('[data-role="drag-handle"]')
    .dispatch("keydown", { key: "ArrowDown", altKey: true });
  await flush();
  assert.deepEqual(order(), ["a", "b", "c"]);
  assert.equal(calls.length, 0);
});

const handleOf = (row) => row.querySelector('[data-role="drag-handle"]');

test("a mouse drag from row 1 past row 3 moves it three slots and posts once", async () => {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push(options.body);
    return { ok: true, json: async () => ({ ok: true }) };
  };
  const { rows, status, order, fire, moveTo } = await runReorderPage({ fetch });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  assert.equal(rows[0].classList.contains("reorder-dragging"), true);
  moveTo(80);
  assert.deepEqual(order(), ["b", "a", "c"]);
  moveTo(140);
  assert.deepEqual(order(), ["b", "c", "a"]);
  fire("pointerup", { clientY: 140 });
  await flush();
  assert.equal(rows[0].classList.contains("reorder-dragging"), false);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /order=b%2Cc%2Ca/);
  assert.equal(status.textContent, "Order saved");
  fire("pointermove", { clientY: 10 });
  assert.deepEqual(order(), ["b", "c", "a"]);
});

test("pointercancel puts the rows back without saving", async () => {
  const calls = [];
  const { rows, order, fire, moveTo } = await runReorderPage({
    fetch: async (...a) => calls.push(a),
  });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  moveTo(140);
  assert.deepEqual(order(), ["b", "c", "a"]);
  fire("pointercancel", {});
  await flush();
  assert.deepEqual(order(), ["a", "b", "c"]);
  assert.equal(rows[0].classList.contains("reorder-dragging"), false);
  assert.equal(calls.length, 0);
});

test("a second pointerdown during a drag is ignored", async () => {
  const { rows, order, fire } = await runReorderPage({
    fetch: async () => ({ ok: true, json: async () => ({ ok: true }) }),
  });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  handleOf(rows[1]).dispatch("pointerdown", {
    pointerId: 2,
    button: 0,
    clientY: 75,
  });
  assert.equal(rows[1].classList.contains("reorder-dragging"), false);
  fire("pointermove", { pointerId: 2, clientY: 140 });
  assert.deepEqual(order(), ["a", "b", "c"]);
});

test("a failed save during a drag ends the drag and restores the saved order", async () => {
  let release;
  const fetch = () =>
    new Promise(
      (resolve) =>
        (release = () => resolve({ ok: false, json: async () => ({}) })),
    );
  const {
    rows,
    order,
    fire,
    status,
    frames,
    cancelled,
    dragListeners,
    placeholders,
  } = await runReorderPage({ fetch });
  handleOf(rows[0]).dispatch("keydown", { key: "ArrowDown", altKey: true });
  handleOf(rows[2]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 125,
  });
  fire("pointermove", { clientY: 10 });
  assert.equal(frames.length, 1);
  release();
  await flush();
  assert.equal(cancelled.length, 1);
  assert.deepEqual(order(), ["a", "b", "c"]);
  assert.equal(rows[2].classList.contains("reorder-dragging"), false);
  assert.equal(placeholders().length, 0);
  assert.deepEqual(dragListeners(), []);
  fire("pointerup", {});
  await flush();
  assert.equal(
    status.textContent,
    "Could not save the order. Reload the page and try again.",
  );
});

test("a repeat Order saved is cleared first and set again in a later step", async () => {
  const fetch = async () => ({ ok: true, json: async () => ({ ok: true }) });
  const page = setupReorderPage({
    fetch: orderFetch(fetch),
    manualTimers: true,
  });
  page.button.dispatch("click");
  await flush();
  const handle = page.panel.querySelector('[data-role="drag-handle"]');
  handle.dispatch("keydown", { key: "ArrowDown", altKey: true });
  await flush();
  assert.equal(page.status.textContent, "");
  page.timers.shift()();
  assert.equal(page.status.textContent, "Order saved");
  page.panel
    .querySelectorAll('[data-role="drag-handle"]')[0]
    .dispatch("keydown", { key: "ArrowDown", altKey: true });
  await flush();
  assert.equal(page.status.textContent, "");
  page.timers.shift()();
  assert.equal(page.status.textContent, "Order saved");
});

test("while a pointer rests in the edge zone the list keeps scrolling and is stopped on release", async () => {
  const fetch = async () => ({ ok: true, json: async () => ({ ok: true }) });
  const { rows, order, fire, scrolls, frames, cancelled } =
    await runReorderPage({ fetch });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  assert.equal(frames.length, 0);
  fire("pointermove", { clientY: 790 });
  assert.equal(frames.length, 1);
  scrolls.length = 0;
  frames.shift()();
  frames.shift()();
  assert.deepEqual(scrolls, [12, 12]);
  assert.deepEqual(order(), ["b", "c", "a"]);
  fire("pointermove", { clientY: 400 });
  scrolls.length = 0;
  frames.shift()();
  assert.deepEqual(scrolls, []);
  fire("pointerup", {});
  assert.equal(cancelled.length, 1);
  scrolls.length = 0;
  frames.splice(0).forEach((frame) => frame());
  assert.equal(frames.length, 0);
  assert.deepEqual(scrolls, []);
  await flush();
});

const okSave = (calls) => async (url, options) => {
  calls.push(options.body);
  return { ok: true, json: async () => ({ ok: true }) };
};

const shiftOf = (row) => {
  const match = /^translateY\((-?[\d.]+)px\) scale\(([\d.]+)\)$/.exec(
    row.style.transform,
  );
  assert.ok(match, `unexpected transform ${row.style.transform}`);
  return { y: Number(match[1]), scale: Number(match[2]) };
};

test("drag start lifts the row, marks the page and inserts one placeholder in its slot", async () => {
  const {
    rows,
    list,
    fire,
    placeholders,
    doc,
    dragListeners,
    listenerOptions,
  } = await runReorderPage({
    fetch: okSave([]),
  });
  assert.deepEqual(dragListeners(), []);
  handleOf(rows[1]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 75,
  });
  assert.equal(rows[1].classList.contains("reorder-dragging"), true);
  assert.equal(list.classList.contains("reorder-list-dragging"), true);
  assert.equal(doc.classList.contains("reorder-grabbing"), true);
  assert.equal(placeholders().length, 1);
  const [placeholder] = placeholders();
  assert.equal(placeholder.style.height, "50px");
  assert.equal(placeholder.getAttribute("aria-hidden"), "true");
  assert.equal(list.children.indexOf(placeholder), 1);
  assert.equal(list.children[2], rows[1]);
  assert.equal(rows[1].style.top, "50px");
  assert.deepEqual(shiftOf(rows[1]), { y: 0, scale: 1.02 });
  const touch = listenerOptions.filter((entry) => entry.type === "touchmove");
  assert.equal(touch.length, 1);
  assert.deepEqual({ ...touch[0].options }, { passive: false });
  assert.deepEqual(dragListeners().sort(), [
    "blur",
    "keydown",
    "pointercancel",
    "pointermove",
    "pointerup",
    "touchmove",
    "visibilitychange",
  ]);
  fire("pointerup", { clientY: 75 });
  assert.equal(placeholders().length, 0);
  assert.equal(
    doc.all().some((e) => e.classList.contains("reorder-placeholder")),
    false,
  );
  assert.equal(doc.classList.contains("reorder-grabbing"), false);
  assert.deepEqual(dragListeners(), []);
});

test("the row moves exactly with the pointer and only the placeholder moves in the list", async () => {
  const { rows, list, placeholders, order, moveTo, fire, scrollListTo } =
    await runReorderPage({ fetch: okSave([]) });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  for (const y of [37, 85, 145, 18]) {
    moveTo(y);
    assert.deepEqual(shiftOf(rows[0]), { y: y - 25, scale: 1.02 });
    assert.deepEqual(
      list.children.filter((c) => !c.classList.contains("reorder-placeholder")),
      rows,
    );
  }
  moveTo(85);
  assert.equal(list.children.indexOf(placeholders()[0]), 2);
  assert.deepEqual(order(), ["b", "a", "c"]);
  moveTo(145);
  assert.equal(list.children.indexOf(placeholders()[0]), 3);
  assert.deepEqual(order(), ["b", "c", "a"]);
  assert.equal(placeholders().length, 1);
  scrollListTo(-100);
  moveTo(30);
  assert.deepEqual(shiftOf(rows[0]), { y: 105, scale: 1.02 });
  assert.deepEqual(order(), ["b", "c", "a"]);
  fire("pointerup", {});
});

test("pointermove only records the pointer and the frame loop does the layout", async () => {
  const { rows, fire, runFrames, frames } = await runReorderPage({
    fetch: okSave([]),
  });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  fire("pointermove", { clientY: 85 });
  fire("pointermove", { clientY: 95 });
  assert.equal(frames.length, 1);
  assert.deepEqual(shiftOf(rows[0]), { y: 0, scale: 1.02 });
  runFrames();
  assert.deepEqual(shiftOf(rows[0]), { y: 70, scale: 1.02 });
  fire("pointerup", {});
});

test("sliding rows get a FLIP transform that is then released", async () => {
  const { rows, moveTo, fire } = await runReorderPage({ fetch: okSave([]) });
  const writes = [];
  const style = rows[1].style;
  rows[1].style = new Proxy(style, {
    set(target, key, value) {
      writes.push([key, value]);
      target[key] = value;
      return true;
    },
  });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  moveTo(85);
  assert.deepEqual(writes, [
    ["transition", "none"],
    ["transform", "translateY(50px)"],
    ["transition", ""],
    ["transform", ""],
  ]);
  fire("pointerup", {});
});

test("drop settles the row into the slot, removes the placeholder and saves once", async () => {
  const calls = [];
  const {
    rows,
    list,
    fire,
    placeholders,
    order,
    status,
    moveTo,
    dragListeners,
  } = await runReorderPage({
    fetch: okSave(calls),
  });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  moveTo(140);
  fire("pointerup", { clientY: 140 });
  assert.equal(placeholders().length, 0);
  assert.deepEqual(
    list.children.map((c) => c.dataset.id),
    ["b", "c", "a"],
  );
  assert.equal(rows[0].classList.contains("reorder-dragging"), false);
  assert.equal(rows[0].classList.contains("reorder-settling"), false);
  assert.equal(list.classList.contains("reorder-list-dragging"), false);
  assert.equal(rows[0].style.transform, "");
  assert.equal(rows[0].style.top, "");
  assert.deepEqual(dragListeners(), []);
  await flush();
  assert.equal(calls.length, 1);
  assert.match(calls[0], /order=b%2Cc%2Ca/);
  assert.match(calls[0], /_csrf=tok123/);
  assert.equal(status.textContent, "Order saved");
  assert.deepEqual(order(), ["b", "c", "a"]);
});

test("the settle phase animates to the slot and a new drag mid-settle commits the first save once", async () => {
  const calls = [];
  const { rows, list, fire, placeholders, moveTo, timers, order } =
    await runReorderPage({
      fetch: okSave(calls),
      manualTimers: true,
    });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  moveTo(140);
  fire("pointerup", {});
  assert.equal(rows[0].classList.contains("reorder-settling"), true);
  assert.equal(rows[0].classList.contains("reorder-dragging"), true);
  assert.equal(rows[0].style.transform, "translateY(100px) scale(1)");
  assert.equal(placeholders().length, 1);
  assert.equal(timers.length, 1);
  await flush();
  assert.equal(calls.length, 0);
  handleOf(rows[1]).dispatch("pointerdown", {
    pointerId: 2,
    button: 0,
    clientY: 25,
  });
  assert.equal(rows[0].classList.contains("reorder-settling"), false);
  assert.equal(rows[0].classList.contains("reorder-dragging"), false);
  assert.equal(rows[1].classList.contains("reorder-dragging"), true);
  assert.equal(placeholders().length, 1);
  assert.equal(list.children.indexOf(placeholders()[0]), 0);
  await flush();
  assert.equal(calls.length, 1);
  assert.match(calls[0], /order=b%2Cc%2Ca/);
  timers.shift()();
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(rows[1].classList.contains("reorder-dragging"), true);
  fire("pointerup", { pointerId: 2 });
  timers.splice(0).forEach((fn) => fn());
  await flush();
  assert.equal(calls.length, 1);
  assert.deepEqual(order(), ["b", "c", "a"]);
  assert.equal(placeholders().length, 0);
});

test("with reduced motion nothing slides and the drop lands at once and still saves", async () => {
  const calls = [];
  const { rows, list, fire, placeholders, moveTo, timers } =
    await runReorderPage({
      fetch: okSave(calls),
      reducedMotion: true,
      manualTimers: true,
    });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  assert.equal(rows[0].classList.contains("reorder-dragging"), true);
  assert.equal(placeholders().length, 1);
  moveTo(140);
  assert.deepEqual(shiftOf(rows[0]), { y: 115, scale: 1.02 });
  assert.equal(rows[1].style.transform, undefined);
  assert.equal(rows[2].style.transform, undefined);
  assert.equal(placeholders()[0].style.transform, undefined);
  fire("pointerup", {});
  assert.equal(timers.length, 0);
  assert.equal(placeholders().length, 0);
  assert.equal(rows[0].classList.contains("reorder-settling"), false);
  assert.deepEqual(
    list.children.map((c) => c.dataset.id),
    ["b", "c", "a"],
  );
  await flush();
  assert.equal(calls.length, 1);
  assert.match(calls[0], /order=b%2Cc%2Ca/);
});

test("a drop that lands in the start slot does not save", async () => {
  const calls = [];
  const { rows, fire, placeholders, order, moveTo } = await runReorderPage({
    fetch: okSave(calls),
  });
  handleOf(rows[1]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 75,
  });
  moveTo(140);
  assert.deepEqual(order(), ["a", "c", "b"]);
  moveTo(60);
  assert.deepEqual(order(), ["a", "b", "c"]);
  fire("pointerup", { clientY: 60 });
  await flush();
  assert.deepEqual(order(), ["a", "b", "c"]);
  assert.equal(placeholders().length, 0);
  assert.equal(calls.length, 0);
});

const cancelCases = [
  ["Escape", (page) => page.fire("keydown", { key: "Escape" })],
  ["pointercancel", (page) => page.fire("pointercancel", {})],
  ["window blur", (page) => page.fireWindow("blur")],
  [
    "the page becoming hidden",
    (page) => {
      page.document.visibilityState = "hidden";
      page.fire("visibilitychange", {});
    },
  ],
  [
    "a mouse move with no button held",
    (page) =>
      page.fire("pointermove", {
        clientY: 30,
        pointerType: "mouse",
        buttons: 0,
      }),
  ],
];

for (const [name, cancel] of cancelCases) {
  test(`${name} during a drag restores the original order and does not save`, async () => {
    const calls = [];
    const page = await runReorderPage({ fetch: okSave(calls) });
    const {
      rows,
      list,
      fire,
      placeholders,
      order,
      moveTo,
      doc,
      dragListeners,
    } = page;
    handleOf(rows[2]).dispatch("pointerdown", {
      pointerId: 1,
      button: 0,
      clientY: 125,
    });
    moveTo(10);
    assert.deepEqual(order(), ["c", "a", "b"]);
    cancel(page);
    await flush();
    assert.deepEqual(
      list.children.map((c) => c.dataset.id),
      ["a", "b", "c"],
    );
    assert.equal(placeholders().length, 0);
    assert.equal(rows[2].classList.contains("reorder-dragging"), false);
    assert.equal(list.classList.contains("reorder-list-dragging"), false);
    assert.equal(doc.classList.contains("reorder-grabbing"), false);
    assert.deepEqual(dragListeners(), []);
    assert.equal(calls.length, 0);
    fire("pointerup", {});
    fire("pointermove", { clientY: 140 });
    await flush();
    assert.deepEqual(order(), ["a", "b", "c"]);
    assert.equal(calls.length, 0);
  });
}

test("a visible visibilitychange and a mouse move with the button held keep the drag going", async () => {
  const page = await runReorderPage({ fetch: okSave([]) });
  const { rows, fire, moveTo, order } = page;
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  fire("visibilitychange", {});
  moveTo(85, { pointerType: "mouse", buttons: 1 });
  assert.equal(rows[0].classList.contains("reorder-dragging"), true);
  assert.deepEqual(order(), ["b", "a", "c"]);
  fire("pointerup", {});
});

test("Done during a drag cancels it, saves nothing and reloads", async () => {
  const calls = [];
  let reloads = 0;
  const { rows, button, moveTo, order, placeholders, dragListeners } =
    await runReorderPage({
      fetch: okSave(calls),
      reload: () => reloads++,
    });
  handleOf(rows[0]).dispatch("pointerdown", {
    pointerId: 1,
    button: 0,
    clientY: 25,
  });
  moveTo(140);
  button.dispatch("click");
  await flush();
  assert.equal(reloads, 1);
  assert.equal(calls.length, 0);
  assert.deepEqual(order(), ["a", "b", "c"]);
  assert.equal(placeholders().length, 0);
  assert.deepEqual(dragListeners(), []);
});

test("a keyboard move flashes the moved row until its animation ends", async () => {
  const { rows, order } = await runReorderPage({ fetch: okSave([]) });
  handleOf(rows[0]).dispatch("keydown", { key: "ArrowDown", altKey: true });
  assert.deepEqual(order(), ["b", "a", "c"]);
  assert.equal(rows[0].classList.contains("reorder-flash"), true);
  assert.equal(rows[0].style.transform, undefined);
  rows[0].dispatch("animationend");
  assert.equal(rows[0].classList.contains("reorder-flash"), false);
  await flush();
});
