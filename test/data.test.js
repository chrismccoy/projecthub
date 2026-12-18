const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const h = require("./helpers");

const db = require("../database/connection");
const fileUtils = require("../utils/fileUtils");
const urlUtils = require("../utils/urlUtils");
const projectService = require("../services/projectService");
const changelogService = require("../services/changelogService");
const featureService = require("../services/featureService");
const publicService = require("../services/publicService");

beforeEach(() => {
  h.seedDb();
});

test("#12 a file that is not a SQLite database is refused and left untouched", async () => {
  const { openDatabase } = require("../database/open");
  const file = path.join(h.tmpDir, "not-a-database.sqlite");
  const corrupt = '{ "projects": [ {"id": "keep-me"';
  fs.writeFileSync(file, corrupt);
  assert.throws(() => openDatabase(file), /not a database/);
  assert.equal(fs.readFileSync(file, "utf8"), corrupt);
});

test("#13 concurrent writes do not lose updates", async () => {
  await Promise.all(
    Array.from({ length: 25 }, (_, i) =>
      projectService.createProject({ name: `Project ${i}` }),
    ),
  );
  assert.equal(h.readData().projects.length, 25);
});

test("#13 deleting a project removes its features and changelogs in one change", async () => {
  h.seedDb({
    projects: [
      { id: "p1", name: "P", slug: "p" },
      { id: "p2", name: "Q", slug: "q" },
    ],
    features: [{ id: "f1", projectId: "p1", screenshots: [], videoUrl: null }],
    changelogs: [
      { id: "c1", projectId: "p1" },
      { id: "c2", projectId: "p2" },
    ],
  });
  await projectService.deleteProject("p1");
  const after = h.readData();
  assert.deepEqual(
    after.projects.map((p) => p.id),
    ["p2"],
  );
  assert.equal(after.features.length, 0);
  assert.deepEqual(
    after.changelogs.map((c) => c.id),
    ["c2"],
  );
});

test("#15 media files are deleted only after the database change is saved", async () => {
  const shot = path.join(h.paths.screenshots, "keep.png");
  fs.writeFileSync(shot, h.PNG);
  h.seedDb({
    projects: [{ id: "p1", name: "P", slug: "p" }],
    features: [
      {
        id: "f1",
        projectId: "p1",
        screenshots: ["/uploads/screenshots/keep.png"],
        videoUrl: null,
      },
    ],
  });
  const conn = db.getDb();
  conn.exec(
    "CREATE TEMP TRIGGER block_feature_delete BEFORE DELETE ON features BEGIN SELECT RAISE(ABORT, 'blocked'); END",
  );
  try {
    await assert.rejects(() => featureService.deleteFeature("f1"), /blocked/);
  } finally {
    conn.exec("DROP TRIGGER block_feature_delete");
  }
  assert.ok(
    fs.existsSync(shot),
    "file was deleted although the record is still stored",
  );
  assert.equal(h.readData().features.length, 1);
});

test("#18 empty or folder-like paths never target the upload folder itself", async () => {
  for (const p of ["", "/uploads/screenshots/", ".", ".."]) {
    await fileUtils.deleteMediaQuietly({ screenshots: [p], videos: [p] });
  }
  assert.ok(fs.existsSync(h.paths.screenshots));
  assert.ok(fs.existsSync(h.paths.videos));
});

test("#23 embed URL parsing is exact and supports Shorts and vimeo.com links", () => {
  const { convertToEmbedUrl, isEmbedUrl } = urlUtils;
  assert.equal(convertToEmbedUrl("https://www.youtube.com/abcdefghijk"), null);
  assert.equal(
    convertToEmbedUrl("https://evil.example/?youtu.be/abcdefghijk"),
    null,
  );
  assert.equal(
    convertToEmbedUrl("javascript:alert(1)//youtube.com/embed/abcdefghijk"),
    null,
  );
  assert.equal(
    convertToEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10"),
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
  );
  assert.equal(
    convertToEmbedUrl("youtube.com/shorts/dQw4w9WgXcQ"),
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
  );
  assert.equal(
    convertToEmbedUrl("https://youtu.be/dQw4w9WgXcQ"),
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
  );
  assert.equal(
    convertToEmbedUrl("https://vimeo.com/76979871"),
    "https://player.vimeo.com/video/76979871",
  );
  assert.equal(
    isEmbedUrl("https://evil.example/youtube.com/embed/abcdefghijk"),
    false,
  );
  assert.equal(isEmbedUrl("https://www.youtube.com/embed/dQw4w9WgXcQ"), true);
});

test("#23 views no longer carry their own copy of the embed check", () => {
  const viewsDir = path.join(__dirname, "..", "views");
  const files = fs
    .readdirSync(viewsDir, { recursive: true })
    .filter((f) => f.endsWith(".ejs"));
  for (const f of files) {
    const src = fs.readFileSync(path.join(viewsDir, f), "utf8");
    assert.ok(
      !src.includes("includes('youtube.com/embed/')"),
      `${f} defines its own check`,
    );
  }
});

test("#24 changelogs with an invalid date sort last, valid dates newest first", async () => {
  h.seedDb({
    projects: [{ id: "p1", name: "P", slug: "p" }],
    changelogs: [
      { id: "old", projectId: "p1", date: "2023-01-01" },
      { id: "bad", projectId: "p1", date: "not a date" },
      { id: "mid", projectId: "p1", date: "2024-01-01" },
      { id: "bad2", projectId: "p1", date: "" },
      { id: "new", projectId: "p1", date: "2025-01-01" },
    ],
  });
  const ids = (await changelogService.getChangelogsByProjectId("p1")).map(
    (c) => c.id,
  );
  assert.deepEqual(ids.slice(0, 3), ["new", "mid", "old"]);
});

test("#17 the error handler hides internal messages and respects headersSent", () => {
  const app = require("../server").createApp(h.testConfig());
  const handler = app.router.stack.at(-1).handle;
  assert.equal(handler.length, 4, "last layer should be the error handler");

  const fakeRes = () => {
    const res = { headersSent: false, statusCode: 0, rendered: null };
    res.status = (c) => ((res.statusCode = c), res);
    res.render = (view, locals) => (res.rendered = { view, locals });
    return res;
  };
  const quiet = console.error;
  console.error = () => {};
  try {
    const res = fakeRes();
    handler(
      new Error("ENOENT: /srv/secret/path"),
      { accepts: () => "html" },
      res,
      () => {},
    );
    assert.equal(res.statusCode, 500);
    assert.ok(!res.rendered.locals.message.includes("/srv/secret/path"));

    const sent = fakeRes();
    sent.headersSent = true;
    let forwarded = null;
    handler(
      new Error("late"),
      { accepts: () => "html" },
      sent,
      (e) => (forwarded = e),
    );
    assert.equal(
      sent.rendered,
      null,
      "must not render after headers were sent",
    );
    assert.equal(forwarded && forwarded.message, "late");
  } finally {
    console.error = quiet;
  }
});

test("changelogs on the same date keep the order they were added", async () => {
  h.seedDb({
    projects: [{ id: "p1", name: "P", slug: "p" }],
    changelogs: [
      { id: "a", projectId: "p1", date: "2025-01-01" },
      { id: "b", projectId: "p1", date: "2025-01-01" },
      { id: "c", projectId: "p1", date: "2025-02-01" },
      { id: "d", projectId: "p1", date: "2025-01-01" },
    ],
  });
  const ids = (await changelogService.getChangelogsByProjectId("p1")).map(
    (c) => c.id,
  );
  assert.deepEqual(ids, ["c", "a", "b", "d"]);
});

test("new projects go to the end of the list and renames keep their place", async () => {
  h.seedDb({
    projects: [
      { id: "p1", name: "Zeta", slug: "zeta" },
      { id: "p2", name: "Alpha", slug: "alpha" },
    ],
  });
  const added = await projectService.createProject({ name: "Alpha" });
  assert.equal(added.slug, "alpha-2");
  await projectService.updateProject("p1", { name: "Alpha" });
  const all = await projectService.getAllProjects();
  assert.deepEqual(
    all.map((p) => p.id),
    ["p1", "p2", added.id],
  );
  assert.deepEqual(
    all.map((p) => p.slug),
    ["alpha-3", "alpha", "alpha-2"],
  );
  await projectService.updateProject("p2", { name: "Alpha" });
  assert.equal((await projectService.getProjectById("p2")).slug, "alpha");
});

test("the public list only has projects with content, in list order", async () => {
  h.seedDb({
    projects: [
      { id: "p1", name: "One", slug: "one" },
      { id: "p2", name: "Two", slug: "two" },
      { id: "p3", name: "Three", slug: "three" },
    ],
    features: [{ id: "f3", projectId: "p3", title: "T", screenshots: [] }],
    changelogs: [{ id: "c1", projectId: "p1", date: "2025-01-01" }],
  });
  assert.deepEqual(
    projectService
      .getPublishedProjectsPage({ limit: 50, offset: 0 })
      .items.map((p) => p.id),
    ["p1", "p3"],
  );
});

test("services return the same shapes as before", async () => {
  h.seedDb({ projects: [{ id: "p1", name: "P", slug: "p" }] });
  const log = await changelogService.createChangelog({
    projectId: "p1",
    version: "1.0.0",
    type: "New",
    date: "2025-03-04",
    title: "Hi",
    content: "",
  });
  assert.deepEqual(Object.keys(log), [
    "id",
    "projectId",
    "version",
    "type",
    "date",
    "title",
    "content",
  ]);
  assert.deepEqual(await changelogService.getChangelogById(log.id), log);
  await featureService.saveFeature("p1", { title: "Features" });
  const feature = await featureService.getFeatureByProjectId("p1");
  assert.deepEqual(Object.keys(feature), [
    "id",
    "projectId",
    "title",
    "content",
    "screenshots",
    "videoUrl",
    "projectLink",
    "purchaseLink",
  ]);
  assert.equal(feature.videoUrl, null);
  await assert.rejects(
    () => featureService.saveFeature("p1", { title: "Again" }),
    { statusCode: 409 },
  );
});

test("lookups report a missing record as null and changes refuse it with 404", async () => {
  h.seedDb({ projects: [{ id: "p1", name: "P", slug: "p" }] });
  assert.equal(await projectService.getProjectById("missing"), null);
  assert.equal(await projectService.getProjectBySlug("missing"), null);
  assert.equal(await featureService.getFeatureById("missing"), null);
  assert.equal(await featureService.getFeatureByProjectId("p1"), null);
  assert.equal(await featureService.getFeatureManagerData("missing"), null);
  assert.equal(await featureService.getEditFeatureFormData("missing"), null);
  assert.equal(await changelogService.getChangelogById("missing"), null);
  assert.equal(await publicService.getProjectPageData("missing"), null);
  assert.throws(() => projectService.updateProject("missing", { name: "X" }), {
    statusCode: 404,
    message: "Project not found.",
  });
  await assert.rejects(() => projectService.deleteProject("missing"), {
    statusCode: 404,
    message: "Project not found.",
  });
  await assert.rejects(() => featureService.deleteFeature("missing"), {
    statusCode: 404,
    message: "Feature not found.",
  });
  assert.throws(
    () =>
      changelogService.updateChangelog("missing", {
        version: "1",
        type: "New",
        date: "2025-01-01",
        title: "T",
      }),
    { statusCode: 404, message: "Changelog entry not found." },
  );
  assert.throws(() => changelogService.deleteChangelog("missing"), {
    statusCode: 404,
    message: "Changelog entry not found.",
  });
  assert.throws(
    () =>
      changelogService.createChangelog({
        projectId: "missing",
        version: "1",
        type: "New",
        date: "2025-01-01",
        title: "T",
      }),
    { statusCode: 404, message: "Project not found." },
  );
  assert.throws(() => projectService.assertProjectExists("missing"), {
    statusCode: 404,
    message: "Project not found.",
  });
  assert.doesNotThrow(() => projectService.assertProjectExists("p1"));
});

test("changes return the record they saved or removed", async () => {
  h.seedDb({ projects: [{ id: "p1", name: "P", slug: "p" }] });
  const saved = await featureService.saveFeature("p1", { title: "Features" });
  assert.deepEqual(saved, await featureService.getFeatureById(saved.id));
  const edited = await featureService.saveFeature("p1", {
    featureId: saved.id,
    title: "Renamed",
  });
  assert.equal(edited.id, saved.id);
  assert.equal(edited.title, "Renamed");
  assert.deepEqual(await featureService.deleteFeature(saved.id), edited);

  const log = await changelogService.createChangelog({
    projectId: "p1",
    version: "1",
    type: "Fixed",
    date: "2025-01-01",
    title: "T",
  });
  assert.deepEqual(await changelogService.deleteChangelog(log.id), log);
  assert.deepEqual(await projectService.deleteProject("p1"), {
    id: "p1",
    name: "P",
    slug: "p",
    categoryId: null,
    featured: false,
  });
});

test("saving a feature keeps only listed screenshots and resolves the video choice", async () => {
  h.seedDb({
    projects: [{ id: "p1", name: "P", slug: "p" }],
    features: [
      {
        id: "f1",
        projectId: "p1",
        title: "T",
        content: "",
        screenshots: [
          "/uploads/screenshots/a.png",
          "/uploads/screenshots/b.png",
        ],
        videoUrl: "/uploads/videos/v.mp4",
        projectLink: null,
        purchaseLink: null,
      },
    ],
  });
  const keep = await featureService.saveFeature("p1", {
    featureId: "f1",
    title: "T",
    videoOption: "upload",
    keptVideo: "/uploads/videos/v.mp4",
    keptScreenshots: [
      "/uploads/screenshots/b.png",
      "/uploads/screenshots/forged.png",
    ],
    uploadedScreenshots: ["/uploads/screenshots/c.png"],
  });
  assert.deepEqual(keep.screenshots, [
    "/uploads/screenshots/b.png",
    "/uploads/screenshots/c.png",
  ]);
  assert.equal(keep.videoUrl, "/uploads/videos/v.mp4");

  const embed = await featureService.saveFeature("p1", {
    featureId: "f1",
    title: "T",
    videoOption: "embed",
    videoUrl: "https://youtu.be/dQw4w9WgXcQ",
  });
  assert.equal(embed.videoUrl, "https://www.youtube.com/embed/dQw4w9WgXcQ");
  assert.deepEqual(embed.screenshots, []);

  const none = await featureService.saveFeature("p1", {
    featureId: "f1",
    title: "T",
    videoOption: "none",
    uploadedVideo: "/uploads/videos/unused.mp4",
  });
  assert.equal(none.videoUrl, null);
});

test("the public project list carries the latest release and the first screenshot", () => {
  h.seedDb({
    projects: [
      { id: "p1", name: "One", slug: "one" },
      { id: "p2", name: "Two", slug: "two" },
      { id: "p3", name: "Hidden", slug: "hidden" },
    ],
    features: [
      {
        id: "f1",
        projectId: "p1",
        title: "T",
        content: "",
        screenshots: [
          "/uploads/screenshots/a.png",
          "/uploads/screenshots/b.png",
        ],
        videoUrl: null,
        projectLink: null,
        purchaseLink: null,
      },
    ],
    changelogs: [
      {
        id: "c1",
        projectId: "p1",
        version: "1.0.0",
        type: "New",
        date: "2026-01-01",
        title: "A",
        content: "",
      },
      {
        id: "c2",
        projectId: "p1",
        version: "1.2.0",
        type: "Improved",
        date: "2026-03-01",
        title: "B",
        content: "",
      },
      {
        id: "c3",
        projectId: "p1",
        version: "1.1.0",
        type: "Fixed",
        date: "2026-02-01",
        title: "C",
        content: "",
      },
      {
        id: "c4",
        projectId: "p2",
        version: "0.1.0",
        type: "New",
        date: "2026-01-05",
        title: "D",
        content: "",
      },
    ],
  });
  const [one, two, ...rest] = projectService.getPublishedProjectsPage({
    limit: 50,
    offset: 0,
  }).items;
  assert.equal(rest.length, 0);
  assert.deepEqual(one, {
    id: "p1",
    name: "One",
    slug: "one",
    categoryId: null,
    featured: false,
    category: null,
    latestVersion: "1.2.0",
    latestDate: "2026-03-01",
    cover: "/uploads/screenshots/a.png",
  });
  assert.deepEqual(two, {
    id: "p2",
    name: "Two",
    slug: "two",
    categoryId: null,
    featured: false,
    category: null,
    latestVersion: "0.1.0",
    latestDate: "2026-01-05",
    cover: null,
  });
});

test("published projects page filters by category, counts the total and carries the category", () => {
  h.seedDb({
    categories: [{ id: "k1", name: "Tools", slug: "tools" }],
    projects: [
      { id: "p1", name: "One", slug: "one", categoryId: "k1" },
      { id: "p2", name: "Two", slug: "two" },
      { id: "p3", name: "Three", slug: "three", categoryId: "k1" },
      { id: "p4", name: "Four", slug: "four", categoryId: "k1" },
      { id: "p5", name: "Hidden", slug: "hidden", categoryId: "k1" },
    ],
    changelogs: ["p1", "p2", "p3", "p4"].map((id) => ({
      id: `c-${id}`,
      projectId: id,
      date: "2026-01-01",
    })),
  });
  const all = projectService.getPublishedProjectsPage({ limit: 2, offset: 0 });
  assert.equal(all.total, 4);
  assert.deepEqual(
    all.items.map((p) => p.id),
    ["p1", "p2"],
  );
  assert.deepEqual(all.items[0].category, { name: "Tools", slug: "tools" });
  assert.equal(all.items[1].category, null);
  const tools = projectService.getPublishedProjectsPage({
    categoryId: "k1",
    limit: 2,
    offset: 2,
  });
  assert.equal(tools.total, 3);
  assert.deepEqual(
    tools.items.map((p) => p.id),
    ["p4"],
  );
});

test("random projects skip the current project, empty projects and stay within the limit", () => {
  const ids = ["p1", "p2", "p3", "p4", "p5"];
  h.seedDb({
    projects: [...ids, "empty"].map((id) => ({ id, name: id, slug: id })),
    features: [],
    changelogs: ids.map((id) => ({
      id: `c-${id}`,
      projectId: id,
      version: "1.0.0",
      type: "New",
      date: "2026-01-01",
      title: "T",
      content: "",
    })),
  });
  for (let run = 0; run < 20; run++) {
    const picked = projectService
      .getRandomProjects("p1", 3)
      .map((project) => project.id);
    assert.equal(picked.length, 3);
    assert.equal(new Set(picked).size, 3);
    assert.ok(!picked.includes("p1"));
    assert.ok(!picked.includes("empty"));
  }
  assert.equal(projectService.getRandomProjects("p1", 10).length, 4);
  assert.equal(
    projectService.getRandomProjects("p1", 3)[0].latestVersion,
    "1.0.0",
  );
});

test("the project page shows as many other projects as asked for, and none for 0", () => {
  const ids = ["p1", "p2", "p3", "p4"];
  h.seedDb({
    projects: ids.map((id) => ({ id, name: id, slug: id })),
    features: [],
    changelogs: ids.map((id) => ({
      id: `c-${id}`,
      projectId: id,
      version: "1.0.0",
      type: "New",
      date: "2026-01-01",
      title: "T",
      content: "",
    })),
  });
  assert.equal(
    publicService.getProjectPageData("p1", 2).moreProjects.length,
    2,
  );
  assert.equal(
    publicService.getProjectPageData("p1", 12).moreProjects.length,
    3,
  );
  assert.deepEqual(publicService.getProjectPageData("p1", 0).moreProjects, []);
  assert.deepEqual(publicService.getProjectPageData("p1").moreProjects, []);
});

test("getUpdatesPage orders entries across projects newest first, same-day in the order added", async () => {
  h.seedDb({
    categories: [{ id: "k1", name: "K", slug: "k" }],
    projects: [
      { id: "p1", name: "One", slug: "one", categoryId: "k1" },
      { id: "p2", name: "Two", slug: "two" },
    ],
    changelogs: [
      { id: "a", projectId: "p1", date: "2025-01-01", type: "New" },
      { id: "b", projectId: "p2", date: "2025-01-01", type: "Fixed" },
      { id: "c", projectId: "p2", date: "2025-03-01", type: "Fixed" },
      { id: "d", projectId: "p1", date: "bad", type: "New" },
      { id: "e", projectId: "p1", date: "2025-01-01", type: "Fixed" },
    ],
  });
  const all = changelogService.getUpdatesPage({ limit: 10, offset: 0 });
  assert.equal(all.total, 5);
  assert.deepEqual(
    all.items.map((e) => e.id),
    ["c", "a", "b", "e", "d"],
  );
  assert.deepEqual(all.items[1].project, { name: "One", slug: "one" });
  const page = changelogService.getUpdatesPage({ limit: 2, offset: 2 });
  assert.deepEqual(
    page.items.map((e) => e.id),
    ["b", "e"],
  );
  const fixed = changelogService.getUpdatesPage({
    type: "Fixed",
    limit: 10,
    offset: 0,
  });
  assert.deepEqual(
    fixed.items.map((e) => e.id),
    ["c", "b", "e"],
  );
  const cat = changelogService.getUpdatesPage({
    categoryId: "k1",
    type: "Fixed",
    limit: 10,
    offset: 0,
  });
  assert.deepEqual(
    cat.items.map((e) => e.id),
    ["e"],
  );
  assert.equal(cat.total, 1);
});
