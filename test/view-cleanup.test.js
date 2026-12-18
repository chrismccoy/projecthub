const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const ejs = require("ejs");
const viewHelpers = require("../utils/viewHelpers");
const { featuredChips } = require("../utils/filterChips");
const { CHANGELOG_TYPES, changelogStyle } = require("../utils/changelogTypes");
const { MAX_QUERY_LENGTH } = require("../services/searchService");
const { featureFormFor } = require("../services/featureService");
const h = require("./helpers");

const viewsDir = path.join(__dirname, "..", "views");
const site = { appName: "Hub", logoIcon: "cube", footerLine: "© 2031 Hub" };
const base = { ...viewHelpers, site, csrfToken: "token-123" };

const renderFrom = (dir, template, data = {}) =>
  ejs.render(
    template,
    { ...base, ...data },
    { filename: path.join(viewsDir, "partials", dir, "caller.ejs") },
  );

const pageHeadOf = (html) => html.slice(html.indexOf("<main"));

const leakyLocals = {
  title: "Leaked title",
  subtitle: "Leaked subtitle",
  crumb: { href: "/leak-crumb", label: "Leaked crumb" },
  action: { href: "/leak-action", label: "Leaked action" },
  project: { id: "leak-id", slug: "leak-slug", name: "Leaked project" },
  className: "leak-class",
  count: 42,
  help: "Leaked help",
  fieldName: "leakField",
};

const assertNoLeak = (html) => assert.doesNotMatch(html, /leak|Leaked|\b42\b/i);

test("markdownClass gives the markdown classes, small by default, with extras appended", () => {
  assert.equal(viewHelpers.markdownClass(), "prose markdown-body prose-sm");
  assert.equal(
    viewHelpers.markdownClass("mt-2"),
    "prose markdown-body prose-sm mt-2",
  );
  assert.equal(
    viewHelpers.markdownClass("", { small: false }),
    "prose markdown-body",
  );
});

test("the built stylesheet keeps the prose link colour the markdown class needs", () => {
  const css = fs.readFileSync(
    path.join(__dirname, "..", "public", "css", "app.css"),
    "utf8",
  );
  assert.match(
    css,
    /:is\(\.markdown-body,\.markdown-preview\) :where\(a\)[^{]*\{color:var\(--color-brand-600\)\}/,
  );
  assert.match(css, /\.pill-indigo\{/);
  assert.match(css, /\.section-label\{/);
  assert.match(css, /\.centre\{/);
});

test("changelogStyle returns the type style or one fallback with a pill, icon and dot", () => {
  assert.equal(changelogStyle("New"), CHANGELOG_TYPES.New);
  assert.equal(changelogStyle("Improved").pill, "pill-indigo");
  const fallback = changelogStyle("Unknown");
  assert.deepEqual(
    { ...fallback },
    { pill: "", icon: "fa-solid fa-tag", dot: "timeline-dot-slate" },
  );
  assert.equal(changelogStyle("constructor"), fallback);
  assert.equal(viewHelpers.changelogStyle, changelogStyle);
});

test("featuredChips builds the All and Featured chips and marks the active one", () => {
  const hrefs = {
    allHref: "/admin/projects",
    featuredHref: "/admin/projects/featured",
  };
  assert.deepEqual(featuredChips(false, hrefs), [
    { label: "All", href: "/admin/projects", active: true },
    { label: "Featured", href: "/admin/projects/featured", active: false },
  ]);
  assert.deepEqual(
    featuredChips(true, hrefs).map((chip) => chip.active),
    [false, true],
  );
});

test("featureFormFor derives the video option, kept video and screenshot file names", () => {
  assert.deepEqual(featureFormFor(null), {
    currentVideoOption: "none",
    keptVideo: null,
    screenshotFiles: [],
  });
  const uploaded = featureFormFor({
    videoUrl: "/uploads/videos/clip.mp4",
    screenshots: ["/uploads/screenshots/a.png"],
  });
  assert.equal(uploaded.currentVideoOption, "upload");
  assert.deepEqual(uploaded.keptVideo, {
    url: "/uploads/videos/clip.mp4",
    name: "clip.mp4",
  });
  assert.deepEqual(uploaded.screenshotFiles, [
    { url: "/uploads/screenshots/a.png", name: "a.png" },
  ]);
  const embedded = featureFormFor({
    videoUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    screenshots: [],
  });
  assert.equal(embedded.currentVideoOption, "embed");
  assert.equal(embedded.keptVideo, null);
});

test("the maxQueryLength view constant matches the search service limit", () => {
  assert.equal(viewHelpers.maxQueryLength, MAX_QUERY_LENGTH);
});

test("the status panel renders the tone, heading, message, stack and link it is given", () => {
  const link = {
    href: "/",
    icon: "fa-solid fa-arrow-left",
    label: "Go to the home page",
  };
  const notFound = renderFrom(
    "shared",
    "<%- include('status-panel', { panelIcon: 'fa-solid fa-compass', panelTone: 'brand', panelHeading: 'Page not found', panelMessage: 'Gone <b>', panelStack: null, panelLink: link }) %>",
    { link },
  );
  assert.match(
    notFound,
    /^<div class="centre">\s*<div class="panel text-center">/,
  );
  assert.match(
    notFound,
    /<span class="icon-circle bg-indigo-50 text-brand-600">\s*<i class="fa-solid fa-compass"/,
  );
  assert.match(notFound, /<div class="panel-head mt-4">/);
  assert.match(
    notFound,
    /<p class="mt-1 text-\[13px\] text-slate-500">Gone &lt;b&gt;<\/p>/,
  );
  assert.match(
    notFound,
    /<a href="\/" class="btn btn-primary w-full">\s*<i class="fa-solid fa-arrow-left" aria-hidden="true"><\/i> Go to the home page\s*<\/a>/,
  );
  assert.doesNotMatch(notFound, /notice-error|max-w-2xl/);

  const withStack = renderFrom(
    "shared",
    "<%- include('status-panel', { panelIcon: 'fa-solid fa-triangle-exclamation', panelTone: 'danger', panelHeading: 'Server Error', panelMessage: 'Oops', panelStack: 'Error: x\\n  at y', panelLink: link }) %>",
    { link },
  );
  assert.match(withStack, /<div class="panel text-center max-w-2xl">/);
  assert.match(withStack, /bg-red-50 text-red-600/);
  assert.match(
    withStack,
    /<pre class="whitespace-pre-wrap wrap-break-word font-mono text-xs">Error: x\n {2}at y<\/pre>/,
  );

  const forbidden = renderFrom(
    "shared",
    "<%- include('status-panel', { panelIcon: 'fa-solid fa-shield-halved', panelTone: 'danger', panelHeading: 'Access Denied', panelMessage: 'No', panelStack: null, panelLink: null }) %>",
  );
  assert.match(forbidden, /<div class="panel-head mb-0 mt-4">/);
  assert.doesNotMatch(forbidden, /<a |<pre/);
});

test("the status panel does not read a stack or link from the page", () => {
  const html = renderFrom(
    "shared",
    "<%- include('status-panel', { panelIcon: 'fa-solid fa-compass', panelTone: 'brand', panelHeading: 'H', panelMessage: 'M', panelStack: null, panelLink: null }) %>",
    {
      stack: "leak stack",
      link: { href: "/leak", icon: "x", label: "leak" },
    },
  );
  assertNoLeak(html);
});

test("the video partial embeds links in an iframe and plays files in a video element", () => {
  const embed = renderFrom(
    "shared",
    "<%- include('video', { videoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ', videoClass: null }) %>",
  );
  assert.match(embed, /^<div class="video-frame">/);
  assert.match(
    embed,
    /<iframe\s+class="absolute inset-0 h-full w-full"\s+src="https:\/\/www.youtube.com\/embed\/dQw4w9WgXcQ"/,
  );
  assert.match(embed, /allowfullscreen>/);
  assert.doesNotMatch(embed, /<video/);
  const file = renderFrom(
    "shared",
    "<%- include('video', { videoUrl: '/uploads/videos/clip.mp4', videoClass: 'max-w-3xl' }) %>",
  );
  assert.match(file, /^<div class="video-frame max-w-3xl">/);
  assert.match(
    file,
    /<video controls class="video-media" src="\/uploads\/videos\/clip.mp4"><\/video>/,
  );
  assert.doesNotMatch(file, /<iframe|h-\[420px\]/);
});

test("the admin header renders a balanced page head with its count, top bar action and extra actions", () => {
  const html = renderFrom(
    "admin",
    "<%- include('header', { headTitle: 'Categories', headSubtitle: 'Sub', headCrumb: { href: '/back', label: 'Back' }, topbarAction: { href: '/new', label: 'New category' }, headCount: { value: 3, label: 'categories' }, headActions: [{ href: '/p/x', label: 'Public page', icon: 'fa-solid fa-arrow-up-right-from-square', className: 'btn-quiet', target: '_blank' }], activeNav: 'categories' }) %>",
  );
  assert.match(html, /<title>Categories · Hub Admin<\/title>/);
  const head = pageHeadOf(html);
  assert.equal(
    (head.match(/<div[\s>]/g) || []).length,
    (head.match(/<\/div>/g) || []).length,
  );
  assert.doesNotMatch(head, /data-page-head/);
  assert.match(
    head,
    /<a href="\/back" class="back-link mb-1\.5">\s*<i class="fa-solid fa-arrow-left text-\[11px\]" aria-hidden="true"><\/i> Back/,
  );
  assert.match(
    head,
    /<h1 class="text-xl font-semibold tracking-tight text-slate-900">Categories<\/h1>/,
  );
  assert.match(head, /<p class="mt-0\.5 text-sm text-slate-500">Sub<\/p>/);
  assert.doesNotMatch(head, /New category/);
  assert.match(
    html,
    /<a href="\/new" class="btn btn-primary shrink-0" aria-label="New category">\s*<i class="fa-solid fa-plus" aria-hidden="true"><\/i> <span class="hidden sm:inline">New category<\/span>\s*<\/a>\s*<\/header>/,
  );
  assert.doesNotMatch(html, /New project/);
  assert.match(
    head,
    /<span class="pill bg-white ring-1 ring-slate-200">3 categories<\/span>/,
  );
  assert.match(
    head,
    /<div class="flex flex-wrap gap-2">\s*<a href="\/p\/x" target="_blank" rel="noopener" class="btn btn-quiet"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"><\/i> Public page<\/a>\s*<\/div>/,
  );
});

test("the admin header leaves out a zero count and empty actions", () => {
  const head = pageHeadOf(
    renderFrom(
      "admin",
      "<%- include('header', { headTitle: 'Projects', headCount: { value: 0, label: 'projects' }, headActions: [], activeNav: 'projects' }) %>",
    ),
  );
  assert.doesNotMatch(head, /class="pill|flex flex-wrap gap-2|btn-primary/);
  assert.equal(
    (head.match(/<div[\s>]/g) || []).length,
    (head.match(/<\/div>/g) || []).length,
  );
});

test("the admin header, sidebar and topbar ignore generic page locals", () => {
  const html = renderFrom(
    "admin",
    "<%- include('header', { headTitle: 'Settings', activeNav: 'settings' }) %>",
    leakyLocals,
  );
  assertNoLeak(html);
  assert.match(html, /<title>Settings · Hub Admin<\/title>/);
  assert.doesNotMatch(html, /Feature list|Public page/);
});

test("the admin nav shows the project group only from navProject", () => {
  const navProject = { id: "p1", slug: "rapid", name: "Rapid" };
  const html = renderFrom(
    "admin",
    "<%- include('header', { headTitle: 'Changelog', navProject, activeNav: 'changelogs' }) %>",
    { navProject },
  );
  assert.match(html, /<p class="nav-group truncate">Rapid<\/p>/);
  assert.match(html, /href="\/admin\/features\/manage\/p1"/);
  assert.match(
    html,
    /<a href="\/project\/rapid" target="_blank" rel="noopener"/,
  );
});

test("the notice, brand and icon picker take their own class parameters, not className", () => {
  const notice = renderFrom(
    "shared",
    "<%- include('notice', { kind: 'error', message: 'Bad' }) %>",
    leakyLocals,
  );
  assert.match(notice, /<div class="notice notice-error">/);
  assertNoLeak(notice);
  assert.match(
    renderFrom(
      "shared",
      "<%- include('notice', { kind: 'error', message: 'Bad', noticeClass: 'max-w-2xl' }) %>",
    ),
    /<div class="notice notice-error max-w-2xl">/,
  );

  const brand = renderFrom(
    "shared",
    "<%- include('brand', { href: '/' }) %>",
    leakyLocals,
  );
  assert.match(brand, /class="brand-link"/);
  assertNoLeak(brand);
  assert.match(
    renderFrom(
      "shared",
      "<%- include('brand', { href: '/', brandClass: 'lg:hidden' }) %>",
    ),
    /class="brand-link lg:hidden"/,
  );

  const icons = [{ name: "star", label: "Star" }];
  const picker = renderFrom(
    "admin",
    "<%- include('icon-picker', { legend: 'Icon', name: 'icon', icons, selectedIcon: 'star', hint: 'Pick one.', defaultLabel: null, helpId: null }) %>",
    { ...leakyLocals, icons },
  );
  assert.match(picker, /^<fieldset>/);
  assert.match(
    picker,
    /<input type="radio" name="icon" value="star" class="sr-only" checked>/,
  );
  assert.match(picker, /<p class="help">Pick one\.<\/p>/);
  assertNoLeak(picker);
  assert.match(
    renderFrom(
      "admin",
      "<%- include('icon-picker', { pickerClass: 'mt-5', legend: 'Icon', name: 'icon', icons, selectedIcon: '', hint: 'H', defaultLabel: null, helpId: null }) %>",
      { icons },
    ),
    /^<fieldset class="mt-5">/,
  );
});

test("no partial reads a generic page name through locals", () => {
  const generic = new Set([
    "title",
    "subtitle",
    "crumb",
    "action",
    "project",
    "className",
    "count",
    "help",
    "fieldName",
    "message",
    "stack",
    "link",
    "href",
    "label",
    "icon",
    "name",
    "type",
    "items",
    "error",
  ]);
  const dir = path.join(viewsDir, "partials");
  for (const file of fs
    .readdirSync(dir, { recursive: true })
    .filter((f) => f.endsWith(".ejs"))) {
    const src = fs.readFileSync(path.join(dir, file), "utf8");
    for (const [, name] of src.matchAll(/locals\.(\w+)/g)) {
      if (file === "public/header.ejs" && name === "title") continue;
      assert.ok(!generic.has(name), `${file} reads locals.${name}`);
    }
  }
});

test("the old page-head-end partial is gone and no view includes it", () => {
  assert.ok(
    !fs.existsSync(
      path.join(viewsDir, "partials", "admin", "page-head-end.ejs"),
    ),
  );
  for (const f of fs
    .readdirSync(viewsDir, { recursive: true })
    .filter((file) => file.endsWith(".ejs"))) {
    assert.doesNotMatch(
      fs.readFileSync(path.join(viewsDir, f), "utf8"),
      /page-head-end|kpi-label|pub-centre|changelog-row|feature-row/,
      f,
    );
  }
});

let app;
let client;
before(async () => {
  app = await h.startApp();
  client = new h.Client(app.base);
  h.seedDb({
    categories: [{ id: "c1", name: "Tools", slug: "tools" }],
    projects: [
      {
        id: "p1",
        name: "Rapid",
        slug: "rapid",
        categoryId: "c1",
        published: 1,
        featured: 1,
      },
      { id: "p2", name: "Second", slug: "second", published: 1 },
    ],
    features: [
      {
        id: "f1",
        projectId: "p1",
        title: "Core",
        content: "Hello",
        videoUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ",
        screenshots: [],
      },
    ],
    changelogs: [
      {
        id: "l1",
        projectId: "p1",
        version: "1.0",
        type: "Improved",
        date: "2026-01-02",
        title: "First",
        content: "Body",
      },
    ],
  });
});
after(async () => {
  await app.close();
});

test("the search page and palette limit the query to MAX_QUERY_LENGTH", async () => {
  const page = await client.get("/search");
  assert.equal(page.status, 200);
  assert.match(
    page.text,
    new RegExp(
      `<input type="search" name="q" value="" maxlength="${MAX_QUERY_LENGTH}"`,
    ),
  );
  assert.match(
    page.text,
    new RegExp(`id="search-input"[^>]*maxlength="${MAX_QUERY_LENGTH}"`),
  );
});

test("the search page shows the cleaned query when nothing matches", async () => {
  const page = await client.get("/search/zzzzqqq");
  assert.match(page.text, /No projects or categories match 'zzzzqqq'/);
});

test("the login footer uses the footer setting like the public footer", async () => {
  const login = await client.get("/admin/login");
  const home = await client.get("/");
  const footerOf = (html) =>
    html.match(/<footer class="pub-foot">\s*([\s\S]*?)\s*<\/footer>/)[1];
  assert.equal(footerOf(login.text), footerOf(home.text));
  assert.match(login.text, /<div class="centre">/);
});

test("the public nav loop keeps the Projects classes and the current page marker", async () => {
  const home = await client.get("/");
  assert.match(
    home.text,
    /<a href="\/" class="pub-nav-link hidden sm:inline-flex" aria-current="page">Projects<\/a>/,
  );
  assert.match(
    home.text,
    /<a href="\/categories" class="pub-nav-link">Categories<\/a>/,
  );
  assert.match(
    home.text,
    /<a href="\/updates" class="pub-nav-link">Updates<\/a>/,
  );
  const project = await client.get("/project/rapid");
  assert.match(
    project.text,
    /<link rel="canonical" href="[^"]*\/project\/rapid">/,
  );
  assert.match(project.text, /<script type="application\/ld\+json">/);
});

test("the project page uses the shared video partial, changelogStyle and the markdown class", async () => {
  const page = await client.get("/project/rapid");
  assert.match(
    page.text,
    /<h2 class="section-label mb-3 mt-8">Video overview<\/h2>\s*<div class="video-frame">/,
  );
  assert.match(page.text, /<div class="prose markdown-body">/);
  assert.match(page.text, /<div class="prose markdown-body prose-sm mt-2">/);
  assert.match(
    page.text,
    /timeline-dot timeline-dot-indigo timeline-dot-latest/,
  );
  assert.match(
    page.text,
    /<span class="pill pill-indigo"><i class="fa-solid fa-arrow-trend-up"/,
  );
});

test("the 404 page renders the status panel", async () => {
  const page = await client.get("/nope-nope");
  assert.equal(page.status, 404);
  assert.match(
    page.text,
    /<div class="centre">\s*<div class="panel text-center">\s*<span class="icon-circle bg-indigo-50 text-brand-600">/,
  );
  assert.match(
    page.text,
    /<h1 class="text-lg font-semibold tracking-tight text-slate-900">Page not found<\/h1>/,
  );
});

test("admin pages render one balanced header with counts, actions and the project nav", async () => {
  await h.login(client);
  const projects = await client.get("/admin/projects");
  assert.match(
    projects.text,
    /<span class="pill bg-white ring-1 ring-slate-200">2 projects<\/span>/,
  );
  assert.match(
    projects.text,
    /<a href="\/admin\/projects" class="filter-chip filter-chip-active" aria-current="true">All<\/a>/,
  );
  assert.match(
    projects.text,
    /<a href="\/admin\/projects\/featured" class="filter-chip">Featured<\/a>/,
  );
  assert.doesNotMatch(projects.text, /nav-group truncate/);

  const featured = await client.get("/admin/projects/featured");
  assert.match(
    featured.text,
    /<a href="\/admin\/projects\/featured" class="filter-chip filter-chip-active" aria-current="true">Featured<\/a>/,
  );

  const categories = await client.get("/admin/categories/manage");
  assert.match(
    categories.text,
    /<a href="\/admin\/categories\/new" class="btn btn-primary shrink-0" aria-label="New category">/,
  );
  assert.match(
    categories.text,
    /<span class="pill bg-white ring-1 ring-slate-200">1 category<\/span>/,
  );
  assert.doesNotMatch(categories.text, /\/admin\/projects\/new/);
  assert.doesNotMatch(projects.text, /New category/);
  assert.doesNotMatch(featured.text, /New category/);

  const features = await client.get("/admin/features/manage/p1");
  assert.match(
    features.text,
    /<div class="flex flex-wrap gap-2">\s*<a href="\/project\/rapid" target="_blank" rel="noopener" class="btn btn-quiet">/,
  );
  assert.match(features.text, /<p class="nav-group truncate">Rapid<\/p>/);
  assert.match(features.text, /<div class="video-frame max-w-3xl">/);
  assert.doesNotMatch(features.text, /h-\[420px\]|feature-row|data-page-head/);

  const changelogs = await client.get("/admin/changelogs/manage/p1");
  assert.match(
    changelogs.text,
    /<span class="pill bg-white ring-1 ring-slate-200">1 entry<\/span>/,
  );
  assert.doesNotMatch(changelogs.text, /changelog-row/);

  for (const page of [
    projects,
    categories,
    features,
    changelogs,
    await client.get("/admin/settings"),
    await client.get("/admin/changelogs/edit/l1"),
  ]) {
    const main = page.text.slice(
      page.text.indexOf("<main"),
      page.text.indexOf("</main>"),
    );
    assert.equal(
      (main.match(/<div[\s>]/g) || []).length,
      (main.match(/<\/div>/g) || []).length,
    );
  }
  assert.match(
    (await client.get("/admin/changelogs/edit/l1")).text,
    /<p class="nav-group truncate">Rapid<\/p>/,
  );
});
