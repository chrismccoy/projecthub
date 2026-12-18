const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const ejs = require("ejs");
const { icon, plural } = require("../utils/viewHelpers");
const { categoryChips, typeChips } = require("../utils/filterChips");
const { adminPaths } = require("../utils/adminPaths");
const { publicPaths } = require("../utils/publicPaths");
const { footerLine } = require("../services/settingsService");

const viewsDir = path.join(__dirname, "..", "views");
const helpers = {
  icon,
  plural,
  csrfToken: "token-123",
  publicPaths,
  adminPaths,
};

const renderPartial = (file, data) =>
  ejs.renderFile(path.join(viewsDir, "partials", file), {
    ...helpers,
    ...data,
  });

const renderFrom = (dir, template, data) =>
  ejs.render(
    template,
    { ...helpers, ...data },
    { filename: path.join(viewsDir, "partials", dir, "caller.ejs") },
  );

test("icon() returns the same markup the old icon partial did", () => {
  assert.equal(
    icon("fa-solid fa-star"),
    '<i class="fa-solid fa-star" aria-hidden="true"></i>',
  );
  assert.equal(
    icon("fa-solid fa-star", "text-xs"),
    '<i class="fa-solid fa-star text-xs" aria-hidden="true"></i>',
  );
  assert.equal(
    icon("fa-solid fa-star", null),
    '<i class="fa-solid fa-star" aria-hidden="true"></i>',
  );
  assert.equal(
    icon("fa-solid fa-star", ""),
    '<i class="fa-solid fa-star" aria-hidden="true"></i>',
  );
});

test("icon() escapes the classes so a value cannot break out of the attribute", () => {
  const html = icon('fa-solid fa-x" onmouseover="alert(1)', "<script>&");
  assert.equal(
    html,
    '<i class="fa-solid fa-x&#34; onmouseover=&#34;alert(1) &lt;script&gt;&amp;" aria-hidden="true"></i>',
  );
  assert.doesNotMatch(html, /<script/);
  assert.equal(icon("a'b"), '<i class="a&#39;b" aria-hidden="true"></i>');
});

test("plural() picks the word for the count", () => {
  assert.equal(plural(1, "project"), "project");
  assert.equal(plural(0, "project"), "projects");
  assert.equal(plural(2, "project"), "projects");
  assert.equal(plural(1, "category", "categories"), "category");
  assert.equal(plural(5, "category", "categories"), "categories");
});

test("the featured badge only takes the hero look from variant", async () => {
  const plain = await renderPartial("shared/featured-badge.ejs", {
    variant: null,
    href: null,
  });
  assert.equal(
    plain.trim(),
    `<span class="badge-featured">${icon("fa-solid fa-thumbtack", "text-[10px]")} Featured</span>`,
  );
  const hero = await renderPartial("shared/featured-badge.ejs", {
    variant: "hero",
    href: null,
  });
  assert.match(hero, /<span class="badge-featured badge-featured-hero">/);
  const link = await renderPartial("shared/featured-badge.ejs", {
    variant: null,
    href: "/featured",
  });
  assert.match(
    link,
    /<a href="\/featured" class="badge-featured badge-featured-link relative z-10" aria-label="Featured projects">/,
  );
});

test("a featured badge included from a page with hero and href locals does not inherit them", () => {
  const html = renderFrom(
    "shared",
    "<%- include('featured-badge', { variant: null, href: null }) %>",
    {
      hero: "project-hero",
      heroPartial: "project-hero",
      href: "/somewhere",
    },
  );
  assert.match(html, /<span class="badge-featured">/);
  assert.doesNotMatch(html, /badge-featured-hero|href=/);
});

test("a badge include that leaves out its parameters fails instead of reading page data", () => {
  assert.throws(
    () => renderFrom("shared", "<%- include('featured-badge') %>", {}),
    /variant is not defined/,
  );
});

test("the notice partial renders nothing without a message and the right kind with one", async () => {
  assert.equal(
    (
      await renderPartial("shared/notice.ejs", { kind: "error", message: null })
    ).trim(),
    "",
  );
  const error = await renderPartial("shared/notice.ejs", {
    kind: "error",
    message: "Bad <b>input</b>",
    noticeClass: "max-w-2xl",
  });
  assert.match(error, /<div class="notice notice-error max-w-2xl">/);
  assert.ok(error.includes(icon("fa-solid fa-circle-exclamation")));
  assert.match(error, /<span>Bad &lt;b&gt;input&lt;\/b&gt;<\/span>/);
  assert.doesNotMatch(error, /role="status"/);
  const success = await renderPartial("shared/notice.ejs", {
    kind: "success",
    message: "Settings saved.",
  });
  assert.match(success, /<div class="notice notice-success" role="status">/);
  assert.ok(success.includes(icon("fa-solid fa-circle-check")));
});

test("the empty state partial keeps the spacing of each old variant", async () => {
  const full = await renderPartial("shared/empty-state.ejs", {
    iconName: "fa-solid fa-tags",
    heading: "None",
    text: "Later.",
  });
  assert.ok(full.includes(icon("fa-solid fa-tags")));
  assert.match(
    full,
    /<h3 class="mt-4 text-base font-semibold text-slate-900">None<\/h3>/,
  );
  assert.match(full, /<p class="mt-1 text-sm text-slate-500">Later\.<\/p>/);
  const noHeading = await renderPartial("shared/empty-state.ejs", {
    iconName: "fa-solid fa-box-open",
    heading: null,
    text: "No updates.",
  });
  assert.doesNotMatch(noHeading, /<h3/);
  assert.match(
    noHeading,
    /<p class="mt-4 text-sm text-slate-500">No updates\.<\/p>/,
  );
  const noIcon = await renderPartial("shared/empty-state.ejs", {
    iconName: null,
    heading: "None",
    text: "Later.",
  });
  assert.doesNotMatch(noIcon, /<span|<i /);
  assert.match(
    noIcon,
    /<h3 class="text-base font-semibold text-slate-900">None<\/h3>/,
  );
});

test("the delete confirm is hidden by its own class, never hidden and flex together", async () => {
  const html = await renderPartial("admin/delete-confirm.ejs", {
    action: "/admin/x/delete/1",
    itemName: 'Entry "1"',
    from: null,
  });
  assert.match(html, /^<div class="row-confirm confirm-actions hidden">/);
  assert.doesNotMatch(html, /\bflex\b/);
  assert.match(html, /<form action="\/admin\/x\/delete\/1" method="POST">/);
  assert.match(html, /name="_csrf" value="token-123"/);
  assert.match(html, /aria-label="Yes, delete Entry &#34;1&#34;"/);
  assert.match(html, /data-action="cancel-delete"/);
  assert.doesNotMatch(html, /name="from"/);
  const withFrom = await renderPartial("admin/delete-confirm.ejs", {
    action: "/a",
    itemName: "P",
    from: "/admin/projects/featured",
  });
  assert.match(
    withFrom,
    /<input type="hidden" name="from" value="\/admin\/projects\/featured">/,
  );
});

test("the hero shell shows the jump button only with a count, using plural()", async () => {
  const jump = {
    count: 1,
    icon: "fa-solid fa-star",
    singular: "featured project",
    plural: "featured projects",
    suffix: null,
  };
  const one = await renderPartial("public/hero.ejs", {
    heading: "Featured projects",
    subtitle: "Picked",
    jump,
  });
  assert.match(
    one,
    /<section class="hero">\s*<div class="hero-glow" aria-hidden="true"><\/div>/,
  );
  assert.match(one, /1 featured project\s/);
  assert.match(one, /src="\/js\/jump.js"/);
  const many = await renderPartial("public/hero.ejs", {
    heading: "H",
    subtitle: "S",
    jump: { ...jump, count: 3, suffix: "in Tools" },
  });
  assert.match(many, /3 featured projects in Tools/);
  const none = await renderPartial("public/hero.ejs", {
    heading: "H",
    subtitle: "S",
    jump: { ...jump, count: 0 },
  });
  assert.doesNotMatch(none, /data-action="jump"|jump\.js/);
  const noJump = await renderPartial("public/hero.ejs", {
    heading: "H",
    subtitle: "S",
    jump: null,
  });
  assert.doesNotMatch(noJump, /data-action="jump"/);
});

test("the shared head works when the caller leaves out noindex", async () => {
  const html = await renderPartial("shared/head.ejs", { pageTitle: "Title" });
  assert.match(html, /<title>Title<\/title>/);
  assert.doesNotMatch(html, /noindex/);
  assert.match(
    await renderPartial("shared/head.ejs", { pageTitle: "T", noindex: true }),
    /<meta name="robots" content="noindex">/,
  );
});

test("category chips start with All and mark the active category", () => {
  const categories = [
    { id: "a", name: "Tools", slug: "tools", icon: "wrench" },
    { id: "b", name: "Games", slug: "games", icon: "gamepad" },
  ];
  const hrefFor = (category) => publicPaths.home({ category });
  assert.deepEqual(categoryChips([], null, hrefFor), []);
  assert.deepEqual(categoryChips(categories, categories[1], hrefFor), [
    { label: "All", icon: "fa-solid fa-border-all", href: "/", active: false },
    {
      label: "Tools",
      icon: "fa-solid fa-wrench",
      href: "/category/tools",
      active: false,
    },
    {
      label: "Games",
      icon: "fa-solid fa-gamepad",
      href: "/category/games",
      active: true,
    },
  ]);
  assert.equal(categoryChips(categories, null, hrefFor)[0].active, true);
});

test("type chips keep the category and mark the active type", () => {
  const chips = typeChips(["New", "Fixed"], "Fixed", (type) =>
    publicPaths.updates({ category: "tools", type }),
  );
  assert.deepEqual(chips, [
    { label: "All", href: "/updates/category/tools", active: false },
    { label: "New", href: "/updates/category/tools/type/new", active: false },
    {
      label: "Fixed",
      href: "/updates/category/tools/type/fixed",
      active: true,
    },
  ]);
});

test("adminPaths.editProject adds an encoded from address only when given", () => {
  assert.equal(adminPaths.editProject("p1"), "/admin/projects/edit/p1");
  assert.equal(
    adminPaths.editProject("p1", { from: null }),
    "/admin/projects/edit/p1",
  );
  assert.equal(
    adminPaths.editProject("p1", { from: "/admin/projects/featured/page/2" }),
    "/admin/projects/edit/p1?from=%2Fadmin%2Fprojects%2Ffeatured%2Fpage%2F2",
  );
});

test("footerLine fills in every year and name token", () => {
  assert.equal(
    footerLine("© {year} {name}. {name} again", { year: 2031, name: "Acme" }),
    "© 2031 Acme. Acme again",
  );
  assert.equal(
    footerLine("Plain text", { year: 2031, name: "Acme" }),
    "Plain text",
  );
});

test("no view includes the old icon partial or the old partial paths", () => {
  const fs = require("fs");
  const files = fs
    .readdirSync(viewsDir, { recursive: true })
    .filter((f) => f.endsWith(".ejs"));
  assert.ok(!fs.existsSync(path.join(viewsDir, "partials", "icon.ejs")));
  for (const f of files) {
    const src = fs.readFileSync(path.join(viewsDir, f), "utf8");
    assert.doesNotMatch(src, /include\('[./]*(partials\/)?icon'/, f);
    assert.doesNotMatch(
      src,
      /partials\/(pager|featured-badge|changelog-type)'|public\/filter-chips'/,
      f,
    );
    assert.doesNotMatch(src, /home-hero/, f);
  }
});
