const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const { CATEGORY_ICONS } = require("../utils/categoryIcons");

let app;
let client;
before(async () => {
  app = await h.startApp();
});
after(async () => {
  await app.close();
});
beforeEach(() => {
  h.seedDb({});
  client = new h.Client(app.base);
});

test("categories can be added, renamed and deleted from the admin panel", async () => {
  const csrf = await h.login(client);
  assert.equal(
    (
      await client.post("/admin/categories/add", {
        form: { _csrf: csrf, name: "Tools" },
      })
    ).status,
    302,
  );
  const page = await client.get("/admin/categories/manage");
  assert.equal(page.status, 200);
  assert.match(page.text, /Tools/);
  assert.doesNotMatch(page.text, /Delete this category/);
  assert.match(page.text, /aria-label="Yes, delete Tools"/);
  assert.match(page.text, /0 projects/);
  assert.deepEqual(
    h.readData().categories.map((c) => c.name),
    ["Tools"],
  );

  const dup = await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "tools" },
  });
  assert.equal(dup.status, 409);
  assert.match(dup.text, /action="\/admin\/categories\/add"/);
  assert.match(dup.text, /A category with this name already exists\./);
  assert.match(dup.text, /value="tools"/);
  assert.equal(h.readData().categories.length, 1);

  const blank = await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "  " },
  });
  assert.equal(blank.status, 400);
  assert.match(blank.text, /notice-error/);
  assert.match(blank.text, /Category name is required\./);

  const id = h.readData().categories[0].id;
  const edit = await client.get(`/admin/categories/edit/${id}`);
  assert.equal(edit.status, 200);
  assert.match(edit.text, /value="Tools"/);

  const renamed = await client.post(`/admin/categories/edit/${id}`, {
    form: { _csrf: csrf, name: "Dev Tools" },
  });
  assert.equal(renamed.status, 302);
  assert.deepEqual(
    h.readData().categories.map((c) => [c.name, c.slug]),
    [["Dev Tools", "dev-tools"]],
  );

  await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Games" },
  });
  const clash = await client.post(`/admin/categories/edit/${id}`, {
    form: { _csrf: csrf, name: "games" },
  });
  assert.equal(clash.status, 409);
  assert.match(clash.text, /A category with this name already exists\./);
  assert.match(clash.text, /value="games"/);

  assert.equal(
    (
      await client.post(`/admin/categories/delete/${id}`, {
        form: { _csrf: csrf },
      })
    ).status,
    302,
  );
  assert.deepEqual(
    h.readData().categories.map((c) => c.name),
    ["Games"],
  );
});

test("a project can be given a category when added and changed when edited", async () => {
  const csrf = await h.login(client);
  await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Tools" },
  });
  const category = h.readData().categories[0];

  const form = await client.get("/admin/projects/new");
  assert.match(form.text, /<select[^>]*name="categoryId"/);
  assert.match(form.text, /<option value="">No category<\/option>/);
  assert.match(
    form.text,
    new RegExp(`<option value="${category.id}">Tools</option>`),
  );

  await client.post("/admin/projects/add", {
    form: { _csrf: csrf, name: "Alpha", categoryId: category.id },
  });
  await client.post("/admin/projects/add", {
    form: { _csrf: csrf, name: "Beta", categoryId: "" },
  });
  const [alpha, beta] = h.readData().projects;
  assert.equal(alpha.categoryId, category.id);
  assert.equal(beta.categoryId, null);
  const dash = await client.get("/admin/projects");
  assert.match(dash.text, /<th class="hidden md:table-cell">Category<\/th>/);

  const edit = await client.get(`/admin/projects/edit/${alpha.id}`);
  assert.match(
    edit.text,
    new RegExp(`<option value="${category.id}" selected>Tools</option>`),
  );

  await client.post(`/admin/projects/edit/${alpha.id}`, {
    form: { _csrf: csrf, name: "Alpha", categoryId: "" },
  });
  assert.equal(h.readData().projects[0].categoryId, null);
  await client.post(`/admin/projects/edit/${beta.id}`, {
    form: { _csrf: csrf, name: "Beta", categoryId: category.id },
  });
  assert.equal(h.readData().projects[1].categoryId, category.id);
});

test("category pages need sign in and a CSRF token", async () => {
  const anon = await client.get("/admin/categories/manage");
  assert.equal(anon.status, 302);
  assert.equal(anon.headers.get("location"), "/admin/login");
  assert.equal((await client.get("/admin/categories/edit/x")).status, 302);

  const csrf = await h.login(client);
  assert.equal(
    (await client.post("/admin/categories/add", { form: { name: "Tools" } }))
      .status,
    403,
  );
  assert.equal(h.readData().categories.length, 0);
  await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Tools" },
  });
  const id = h.readData().categories[0].id;
  assert.equal(
    (await client.post(`/admin/categories/edit/${id}`, { form: { name: "X" } }))
      .status,
    403,
  );
  assert.equal(
    (await client.post(`/admin/categories/delete/${id}`, { form: {} })).status,
    403,
  );
  assert.equal(h.readData().categories.length, 1);
});

const checkedIcon = (html) => {
  const tile = html.match(
    /<input[^>]*name="icon"[^>]*checked[^>]*>|<input[^>]*checked[^>]*name="icon"[^>]*>/,
  );
  return tile ? tile[0].match(/value="([^"]+)"/)[1] : null;
};

test("the new category form has an icon picker with folder checked and a description box", async () => {
  await h.login(client);
  const page = await client.get("/admin/categories/new");
  assert.equal(page.status, 200);
  const radios =
    page.text.match(/<input[^>]*type="radio"[^>]*name="icon"[^>]*>/g) || [];
  assert.equal(radios.length, CATEGORY_ICONS.length);
  assert.equal(checkedIcon(page.text), "folder");
  assert.equal(
    (page.text.match(/<input[^>]*name="icon"[^>]*checked/g) || []).length,
    1,
  );
  assert.match(
    page.text,
    /<label[^>]*class="icon-tile"[^>]*title="Code"[^>]*>/,
  );
  assert.match(page.text, /fa-solid fa-code/);
  assert.match(page.text, /<span class="sr-only">Code<\/span>/);
  assert.match(
    page.text,
    /<textarea[^>]*name="description"[^>]*maxlength="300"/,
  );
  assert.match(
    page.text,
    /<script src="\/js\/admin\/icon-picker\.js"><\/script>/,
  );
});

test("an icon and a description are saved and shown when editing", async () => {
  const csrf = await h.login(client);
  const add = await client.post("/admin/categories/add", {
    form: {
      _csrf: csrf,
      name: "Tools",
      icon: "rocket",
      description: "  Fast <b>tools</b> & more.  ",
    },
  });
  assert.equal(add.status, 302);
  const [saved] = h.readData().categories;
  assert.equal(saved.icon, "rocket");
  assert.equal(saved.description, "Fast <b>tools</b> & more.");

  const edit = await client.get(`/admin/categories/edit/${saved.id}`);
  assert.equal(checkedIcon(edit.text), "rocket");
  assert.match(
    edit.text,
    />Fast &lt;b&gt;tools&lt;\/b&gt; &amp; more\.<\/textarea>/,
  );
  assert.doesNotMatch(edit.text, /<b>tools<\/b>/);

  const update = await client.post(`/admin/categories/edit/${saved.id}`, {
    form: { _csrf: csrf, name: "Tools", icon: "bug", description: "Changed." },
  });
  assert.equal(update.status, 302);
  assert.deepEqual(
    h.readData().categories.map((c) => [c.icon, c.description]),
    [["bug", "Changed."]],
  );

  await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Plain" },
  });
  assert.deepEqual(h.readData().categories[1].icon, "folder");
});

test("a refused category form keeps the typed description and chosen icon", async () => {
  const csrf = await h.login(client);
  const long = "y".repeat(301);
  const bad = await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Tools", icon: "rocket", description: long },
  });
  assert.equal(bad.status, 400);
  assert.match(bad.text, /Description can be up to 300 characters\./);
  assert.equal(checkedIcon(bad.text), "rocket");
  assert.ok(bad.text.includes(`>${long}</textarea>`));
  assert.equal(h.readData().categories.length, 0);

  const badIcon = await client.post("/admin/categories/add", {
    form: {
      _csrf: csrf,
      name: "Tools",
      icon: "nope",
      description: "Kept & <safe>",
    },
  });
  assert.equal(badIcon.status, 400);
  assert.match(badIcon.text, /Choose an icon from the list\./);
  assert.equal(checkedIcon(badIcon.text), "folder");
  assert.match(badIcon.text, />Kept &amp; &lt;safe&gt;<\/textarea>/);

  await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Tools", icon: "code" },
  });
  const { id } = h.readData().categories[0];
  const edit = await client.post(`/admin/categories/edit/${id}`, {
    form: { _csrf: csrf, name: "Tools", icon: "bug", description: long },
  });
  assert.equal(edit.status, 400);
  assert.equal(checkedIcon(edit.text), "bug");
  assert.ok(edit.text.includes(`>${long}</textarea>`));
  assert.equal(h.readData().categories[0].icon, "code");

  const clash = await client.post(`/admin/categories/edit/${id}`, {
    form: { _csrf: csrf, name: "Tools", icon: "nope", description: "x" },
  });
  assert.equal(clash.status, 400);
  assert.equal(checkedIcon(clash.text), "code");
});

test("the categories table shows each icon beside the name and only list icons become classes", async () => {
  const csrf = await h.login(client);
  await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Tools", icon: "rocket" },
  });
  const table = await client.get("/admin/categories/manage");
  assert.match(
    table.text,
    /class="category-icon bg-indigo-100 text-indigo-700">\s*<i class="fa-solid fa-rocket" aria-hidden="true"><\/i>\s*<\/span>\s*<span class="min-w-0">Tools</,
  );
  h.seedDb({
    categories: [
      {
        id: "c1",
        name: "Odd",
        slug: "odd",
        icon: 'x" onmouseover="alert(1)',
        description: "",
      },
    ],
  });
  const odd = await client.get("/admin/categories/manage");
  assert.doesNotMatch(odd.text, /onmouseover/);
  assert.match(odd.text, /fa-solid fa-folder/);
});

test("the icon picker script is served", async () => {
  const script = await client.get("/js/admin/icon-picker.js");
  assert.equal(script.status, 200);
  assert.match(script.text, /icon-picker/);
});

const checkedColor = (html) => {
  const tile = html.match(/<input[^>]*name="color"[^>]*checked[^>]*>/);
  return tile ? tile[0].match(/value="([^"]+)"/)[1] : null;
};

test("the category forms have a color swatch picker with no dropdowns", async () => {
  const csrf = await h.login(client);
  const page = await client.get("/admin/categories/new");
  const radios =
    page.text.match(/<input[^>]*type="radio"[^>]*name="color"[^>]*>/g) || [];
  assert.equal(radios.length, 6);
  assert.equal(checkedColor(page.text), "indigo");
  assert.match(
    page.text,
    /<label[^>]*class="color-swatch bg-amber-100 text-amber-800"[^>]*>/,
  );
  assert.match(page.text, /<span class="sr-only">Amber<\/span>/);
  assert.doesNotMatch(page.text, /<select[^>]*name="(icon|color)"/);

  await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Tools", color: "rose", icon: "code" },
  });
  const [saved] = h.readData().categories;
  assert.equal(saved.color, "rose");
  const edit = await client.get(`/admin/categories/edit/${saved.id}`);
  assert.equal(checkedColor(edit.text), "rose");
  assert.doesNotMatch(edit.text, /<select[^>]*name="(icon|color)"/);

  const table = await client.get("/admin/categories/manage");
  assert.match(table.text, /class="category-icon bg-rose-100 text-rose-700"/);

  await client.post(`/admin/categories/edit/${saved.id}`, {
    form: { _csrf: csrf, name: "Tools", color: "sky", icon: "code" },
  });
  assert.equal(h.readData().categories[0].color, "sky");
  await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Next" },
  });
  assert.equal(h.readData().categories[1].color, "indigo");
});

test("a refused category form keeps the chosen color", async () => {
  const csrf = await h.login(client);
  const bad = await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Tools", icon: "nope", color: "emerald" },
  });
  assert.equal(bad.status, 400);
  assert.equal(checkedColor(bad.text), "emerald");
  const badColor = await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Tools", icon: "code", color: "pink" },
  });
  assert.equal(badColor.status, 400);
  assert.match(badColor.text, /Choose a color from the list\./);
  assert.equal(checkedColor(badColor.text), "indigo");
  assert.equal(checkedIcon(badColor.text), "code");
  await client.post("/admin/categories/add", {
    form: { _csrf: csrf, name: "Tools", color: "amber" },
  });
  const { id } = h.readData().categories[0];
  const edit = await client.post(`/admin/categories/edit/${id}`, {
    form: {
      _csrf: csrf,
      name: "Tools",
      color: "violet",
      description: "z".repeat(301),
    },
  });
  assert.equal(edit.status, 400);
  assert.equal(checkedColor(edit.text), "violet");
  h.seedDb({
    categories: [
      { id: "c1", name: "Odd", slug: "odd", color: 'x" onmouseover="y' },
    ],
  });
  const odd = await client.get("/admin/categories/manage");
  assert.doesNotMatch(odd.text, /onmouseover/);
  assert.match(odd.text, /category-icon bg-indigo-100 text-indigo-700/);
});

test("the color checked on the new form is the color the server assigns when none is posted", async () => {
  const csrf = await h.login(client);
  for (let i = 0; i < 4; i++) {
    const page = await client.get("/admin/categories/new");
    const expected = checkedColor(page.text);
    await client.post("/admin/categories/add", {
      form: { _csrf: csrf, name: `Cat ${i}` },
    });
    assert.equal(h.readData().categories[i].color, expected);
  }
  assert.deepEqual(
    h.readData().categories.map((c) => c.color),
    ["indigo", "sky", "emerald", "amber"],
  );
});

test("the icon picker status line is always rendered and its text is swapped", async () => {
  const script = (await client.get("/js/admin/icon-picker.js")).text;
  assert.match(script, /role', 'status'/);
  assert.match(
    script,
    /none\.textContent = shown > 0 \? '' : 'No icons match your search\.'/,
  );
  assert.doesNotMatch(script, /none\.classList/);
});

test("icon tiles on the category form carry only their own icon classes", async () => {
  const c = new h.Client(app.base);
  await h.login(c);
  const page = (await c.get("/admin/categories/new")).text;
  const icons = [
    ...page.matchAll(
      /<label class="icon-tile"[^>]*>[\s\S]*?<i class="([^"]*)"/g,
    ),
  ].map((m) => m[1]);
  assert.ok(icons.length > 10);
  icons.forEach((cls) => assert.match(cls, /^fa-solid fa-[a-z-]+$/, cls));
});
