const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { isCategoryIcon, isCategoryColor } = require("../utils/categoryIcons");
const { buildDemo, parseArgs } = require("../scripts/seed-demo");
const { createPicker, randomSource } = require("../scripts/demo/random");
const { demoPng } = require("../scripts/demo/png");
const { openDatabase } = require("../database/open");
const { toProject, toFeature } = require("../database/mappers");

const SCRIPT = path.join(__dirname, "..", "scripts", "seed-demo.js");

const runSeed = (dir, args = []) =>
  spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: dir,
    env: {
      ...process.env,
      DB_PATH: path.join(dir, "db", "projecthub.sqlite"),
      UPLOADS_DIR: path.join(dir, "uploads"),
    },
    encoding: "utf8",
  });

test("builds 50 projects with unique names and slugs", () => {
  const { data } = buildDemo(50, createPicker(randomSource(1)));
  assert.equal(data.projects.length, 50);
  assert.equal(new Set(data.projects.map((p) => p.name)).size, 50);
  assert.equal(new Set(data.projects.map((p) => p.slug)).size, 50);
  for (const p of data.projects)
    assert.match(p.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
});

test("feature lists and changelogs point at real projects and use valid values", () => {
  const { data, screenshots } = buildDemo(50, createPicker(randomSource(2)));
  const ids = new Set(data.projects.map((p) => p.id));
  for (const f of data.features) {
    assert.ok(ids.has(f.projectId));
    for (const link of [f.projectLink, f.purchaseLink].filter(Boolean))
      assert.match(link, /^https:\/\//);
    for (const shot of f.screenshots)
      assert.match(shot, /^\/uploads\/screenshots\/demo-[a-z0-9-]+\.png$/);
  }
  assert.equal(
    screenshots.length,
    data.features.reduce((n, f) => n + f.screenshots.length, 0),
  );
  for (const log of data.changelogs) {
    assert.ok(ids.has(log.projectId));
    assert.ok(["New", "Improved", "Fixed"].includes(log.type));
    assert.match(log.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(log.version, /^\d+\.\d+\.\d+$/);
  }
  const categoryIds = new Set(data.categories.map((c) => c.id));
  assert.equal(data.categories.length, 5);
  for (const c of data.categories) {
    assert.ok(isCategoryIcon(c.icon));
    assert.ok(c.description.length > 0 && c.description.length <= 300);
  }
  assert.equal(new Set(data.categories.map((c) => c.icon)).size, 5);
  assert.equal(new Set(data.categories.map((c) => c.color)).size, 5);
  for (const c of data.categories) assert.ok(isCategoryColor(c.color));
  for (const p of data.projects)
    assert.ok(p.categoryId === null || categoryIds.has(p.categoryId));
  assert.ok(data.projects.some((p) => p.categoryId === null));
  const published = new Set(
    [...data.features, ...data.changelogs].map((x) => x.projectId),
  );
  assert.ok(published.size < 50 && published.size > 40);
});

test("three published demo projects are featured", () => {
  const { data } = buildDemo(50, createPicker(randomSource(3)));
  const featured = data.projects.filter((p) => p.featured);
  assert.equal(featured.length, 3);
  const published = new Set(
    [...data.features, ...data.changelogs].map((item) => item.projectId),
  );
  assert.ok(featured.every((p) => published.has(p.id)));
});

test("the same seed gives the same demo data", () => {
  const names = (seed) =>
    buildDemo(20, createPicker(randomSource(seed))).data.projects.map(
      (p) => p.name,
    );
  assert.deepEqual(names(7), names(7));
});

test("screenshots are valid PNG files", () => {
  const png = demoPng(32, 20, [0, 0, 0], [255, 255, 255]);
  assert.deepEqual(
    [...png.subarray(0, 8)],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  );
  assert.equal(png.readUInt32BE(16), 32);
  assert.equal(png.readUInt32BE(20), 20);
});

test("options are checked", () => {
  assert.deepEqual(parseArgs([]), { count: 50, force: false });
  assert.deepEqual(parseArgs(["--count", "10", "--force"]), {
    count: 10,
    force: true,
  });
  assert.equal(parseArgs(["--count=5"]).count, 5);
  assert.throws(() => parseArgs(["--count", "0"]), /--count/);
  assert.throws(() => parseArgs(["--count", "x"]), /--count/);
  assert.throws(() => parseArgs(["--nope"]), /Unknown option/);
});

const readSeeded = (dir) => {
  const db = openDatabase(path.join(dir, "db", "projecthub.sqlite"));
  try {
    return {
      projects: db
        .prepare("SELECT * FROM projects ORDER BY position")
        .all()
        .map(toProject),
      features: db.prepare("SELECT * FROM features").all().map(toFeature),
    };
  } finally {
    db.close();
  }
};

test("a database with categories but no projects refuses without --force", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "projecthub-seed-"));
  try {
    const first = runSeed(dir, ["--count", "3"]);
    assert.equal(first.status, 0, first.stderr);
    const db = openDatabase(path.join(dir, "db", "projecthub.sqlite"));
    db.prepare("DELETE FROM projects").run();
    const categories = db
      .prepare("SELECT COUNT(*) AS n FROM categories")
      .get().n;
    db.close();
    assert.ok(categories > 0);
    const refused = runSeed(dir);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /0 projects and \d+ categories/);
    assert.match(refused.stderr, /--force/);
    const forced = runSeed(dir, ["--force", "--count", "2"]);
    assert.equal(forced.status, 0, forced.stderr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the script writes the database and screenshots, and refuses to replace data without --force", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "projecthub-seed-"));
  try {
    const first = runSeed(dir);
    assert.equal(first.status, 0, first.stderr);
    const db = readSeeded(dir);
    assert.equal(db.projects.length, 50);
    const shots = db.features.flatMap((f) => f.screenshots);
    for (const shot of shots) {
      assert.ok(
        fs.existsSync(path.join(dir, "uploads", shot.replace("/uploads/", ""))),
        shot,
      );
    }

    const keep = path.join(dir, "uploads", "screenshots", "mine.png");
    fs.writeFileSync(keep, "x");

    const refused = runSeed(dir);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /--force/);

    const forced = runSeed(dir, ["--force", "--count", "5"]);
    assert.equal(forced.status, 0, forced.stderr);
    const replaced = readSeeded(dir);
    assert.equal(replaced.projects.length, 5);
    const left = fs
      .readdirSync(path.join(dir, "uploads", "screenshots"))
      .filter((f) => f.startsWith("demo-"));
    assert.equal(
      left.length,
      replaced.features.flatMap((f) => f.screenshots).length,
    );
    assert.ok(fs.existsSync(keep), "non-demo screenshots are kept");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
