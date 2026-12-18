const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const Database = require("better-sqlite3");
const { openDatabase } = require("../database/open");
const { SCHEMA_VERSION } = require("../database/migrations");
const {
  toProject,
  toFeature,
  toChangelog,
  toCategory,
  categoryParams,
  featureParams,
  changelogParams,
  INSERT_CATEGORY,
  INSERT_FEATURE,
  INSERT_CHANGELOG,
  CHANGELOG_ORDER,
  changelogOrder,
} = require("../database/mappers");
const { INSERT_PROJECT, projectParams } = require("../database/mappers");
const { CHANGELOG_TYPE_NAMES } = require("../utils/changelogTypes");

const V1_SCHEMA = `
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    position INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS features (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    screenshots TEXT NOT NULL DEFAULT '[]',
    video_url TEXT,
    project_link TEXT,
    purchase_link TEXT
  );

  CREATE TABLE IF NOT EXISTS changelogs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    version TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('New', 'Improved', 'Fixed')),
    date TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT ''
  );

  CREATE INDEX IF NOT EXISTS changelogs_by_project ON changelogs (project_id, date DESC);
  `;

const withTempDir = (fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "projecthub-sqlite-"));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

const withDb = (fn) => {
  const db = openDatabase(":memory:");
  try {
    return fn(db);
  } finally {
    db.close();
  }
};

const addProject = (db, id, slug, position = 1) =>
  db
    .prepare(
      "INSERT INTO projects (id, name, slug, position) VALUES (?, ?, ?, ?)",
    )
    .run(id, `Project ${id}`, slug, position);

const addChangelog = (db, id, projectId, type = "New") =>
  db
    .prepare(
      "INSERT INTO changelogs (id, project_id, version, type, date, title) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(id, projectId, "1.0.0", type, "2026-12-02", "First release");

test("creates the tables and the indexes on an empty file", () => {
  withTempDir((dir) => {
    const file = path.join(dir, "nested", "projecthub.sqlite");
    const db = openDatabase(file);
    try {
      const names = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all()
        .map((row) => row.name);
      assert.deepEqual(names, [
        "categories",
        "changelogs",
        "changelogs_by_project",
        "features",
        "projects",
        "projects_by_category",
        "settings",
      ]);
      assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
      assert.equal(db.pragma("journal_mode", { simple: true }), "wal");
      assert.equal(db.pragma("foreign_keys", { simple: true }), 1);
    } finally {
      db.close();
    }
    assert.ok(fs.existsSync(file));
  });
});

test("opening the same file twice keeps the data and the schema version", () => {
  withTempDir((dir) => {
    const file = path.join(dir, "projecthub.sqlite");
    const first = openDatabase(file);
    addProject(first, "p1", "alpha");
    first.close();

    const second = openDatabase(file);
    try {
      assert.equal(
        second.prepare("SELECT COUNT(*) AS n FROM projects").get().n,
        1,
      );
      assert.equal(
        second.pragma("user_version", { simple: true }),
        SCHEMA_VERSION,
      );
    } finally {
      second.close();
    }
  });
});

test("refuses a database made by a newer version", () => {
  withTempDir((dir) => {
    const file = path.join(dir, "projecthub.sqlite");
    const db = openDatabase(file);
    db.pragma(`user_version = ${SCHEMA_VERSION + 1}`);
    db.close();
    assert.throws(() => openDatabase(file), /Update Project Hub/);
  });
});

test("deleting a project removes its feature list and changelog entries", () => {
  withDb((db) => {
    addProject(db, "p1", "alpha");
    addProject(db, "p2", "beta", 2);
    db.prepare(
      "INSERT INTO features (id, project_id, title, screenshots) VALUES ('f1', 'p1', 'Core', '[\"/uploads/screenshots/a.png\"]')",
    ).run();
    addChangelog(db, "c1", "p1");
    addChangelog(db, "c2", "p1", "Fixed");
    addChangelog(db, "c3", "p2");

    db.prepare("DELETE FROM projects WHERE id = 'p1'").run();

    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM features").get().n, 0);
    assert.deepEqual(db.prepare("SELECT id FROM changelogs").all(), [
      { id: "c3" },
    ]);
  });
});

test("refuses a changelog type other than New, Improved or Fixed", () => {
  withDb((db) => {
    addProject(db, "p1", "alpha");
    for (const type of CHANGELOG_TYPE_NAMES)
      addChangelog(db, `c-${type}`, "p1", type);
    assert.throws(
      () => addChangelog(db, "c-bad", "p1", "Removed"),
      /CHECK constraint failed/,
    );
    assert.throws(
      () => addChangelog(db, "c-lower", "p1", "new"),
      /CHECK constraint failed/,
    );
  });
});

test("refuses a duplicate slug", () => {
  withDb((db) => {
    addProject(db, "p1", "alpha");
    assert.throws(
      () => addProject(db, "p2", "alpha", 2),
      /UNIQUE constraint failed: projects.slug/,
    );
  });
});

test("allows only one feature list per project", () => {
  withDb((db) => {
    addProject(db, "p1", "alpha");
    db.prepare(
      "INSERT INTO features (id, project_id, title) VALUES ('f1', 'p1', 'Core')",
    ).run();
    assert.throws(
      () =>
        db
          .prepare(
            "INSERT INTO features (id, project_id, title) VALUES ('f2', 'p1', 'Again')",
          )
          .run(),
      /UNIQUE constraint failed: features.project_id/,
    );
  });
});

test("refuses rows that point at a project that does not exist", () => {
  withDb((db) => {
    assert.throws(
      () => addChangelog(db, "c1", "missing"),
      /FOREIGN KEY constraint failed/,
    );
    assert.throws(
      () =>
        db
          .prepare(
            "INSERT INTO features (id, project_id, title) VALUES ('f1', 'missing', 'Core')",
          )
          .run(),
      /FOREIGN KEY constraint failed/,
    );
  });
});

test("fills in the defaults for optional feature fields", () => {
  withDb((db) => {
    addProject(db, "p1", "alpha");
    db.prepare(
      "INSERT INTO features (id, project_id, title) VALUES ('f1', 'p1', 'Core')",
    ).run();
    assert.deepEqual(
      db
        .prepare(
          "SELECT content, screenshots, video_url, project_link, purchase_link FROM features",
        )
        .get(),
      {
        content: "",
        screenshots: "[]",
        video_url: null,
        project_link: null,
        purchase_link: null,
      },
    );
  });
});

const PROJECT = {
  id: "p1",
  name: "Alpha Notes",
  slug: "alpha-notes",
  categoryId: null,
  featured: false,
};
const FULL_FEATURE = {
  id: "f1",
  projectId: "p1",
  title: "Core Features",
  content: "## Alpha\n\n- One\n- Two",
  screenshots: [
    "/uploads/screenshots/b.png",
    "/uploads/screenshots/a.png",
    "/uploads/screenshots/c.png",
  ],
  videoUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ",
  projectLink: "https://example.com/alpha",
  purchaseLink: "https://example.com/alpha/buy",
};
const BARE_FEATURE = {
  id: "f2",
  projectId: "p2",
  title: "Features",
  content: "",
  screenshots: [],
  videoUrl: null,
  projectLink: null,
  purchaseLink: null,
};
const CHANGELOG = {
  id: "c1",
  projectId: "p1",
  version: "1.2.0",
  type: "Improved",
  date: "2026-11-20",
  title: "Faster pages",
  content: "- Pages load faster",
};

const sameShape = (actual, expected) => {
  assert.deepStrictEqual(actual, expected);
  assert.deepEqual(Object.keys(actual), Object.keys(expected));
};

test("a project read back has the same shape the views use", () => {
  withDb((db) => {
    db.prepare(INSERT_PROJECT).run(projectParams(PROJECT, 1));
    const row = db.prepare("SELECT * FROM projects WHERE id = ?").get("p1");
    assert.equal(row.position, 1);
    sameShape(toProject(row), PROJECT);
  });
});

test("a feature list read back is identical, nulls and screenshot order included", () => {
  withDb((db) => {
    db.prepare(INSERT_PROJECT).run(projectParams(PROJECT, 1));
    db.prepare(INSERT_PROJECT).run(
      projectParams({ id: "p2", name: "Beta", slug: "beta" }, 2),
    );
    db.prepare(INSERT_FEATURE).run(featureParams(FULL_FEATURE));
    db.prepare(INSERT_FEATURE).run(featureParams(BARE_FEATURE));
    sameShape(
      toFeature(db.prepare("SELECT * FROM features WHERE id = ?").get("f1")),
      FULL_FEATURE,
    );
    sameShape(
      toFeature(db.prepare("SELECT * FROM features WHERE id = ?").get("f2")),
      BARE_FEATURE,
    );
  });
});

test("empty strings in old data stay empty strings", () => {
  withDb((db) => {
    db.prepare(INSERT_PROJECT).run(projectParams(PROJECT, 1));
    const seeded = {
      ...BARE_FEATURE,
      id: "f3",
      projectId: "p1",
      videoUrl: "",
      projectLink: "",
      purchaseLink: "",
    };
    db.prepare(INSERT_FEATURE).run(featureParams(seeded));
    sameShape(
      toFeature(db.prepare("SELECT * FROM features WHERE id = ?").get("f3")),
      seeded,
    );
  });
});

test("missing optional fields are stored as their empty values", () => {
  withDb((db) => {
    db.prepare(INSERT_PROJECT).run(projectParams(PROJECT, 1));
    db.prepare(INSERT_FEATURE).run(
      featureParams({ id: "f4", projectId: "p1", title: "Only a title" }),
    );
    db.prepare(INSERT_CHANGELOG).run(
      changelogParams({ ...CHANGELOG, id: "c9", content: undefined }),
    );
    assert.deepEqual(
      toFeature(db.prepare("SELECT * FROM features WHERE id = ?").get("f4")),
      {
        id: "f4",
        projectId: "p1",
        title: "Only a title",
        content: "",
        screenshots: [],
        videoUrl: null,
        projectLink: null,
        purchaseLink: null,
      },
    );
    assert.equal(
      toChangelog(db.prepare("SELECT * FROM changelogs WHERE id = ?").get("c9"))
        .content,
      "",
    );
  });
});

test("a changelog entry read back has the same shape the views use", () => {
  withDb((db) => {
    db.prepare(INSERT_PROJECT).run(projectParams(PROJECT, 1));
    db.prepare(INSERT_CHANGELOG).run(changelogParams(CHANGELOG));
    sameShape(
      toChangelog(
        db.prepare("SELECT * FROM changelogs WHERE id = ?").get("c1"),
      ),
      CHANGELOG,
    );
  });
});

test("a missing row maps to null", () => {
  withDb((db) => {
    const none = db.prepare("SELECT * FROM projects WHERE id = ?").get("nope");
    assert.equal(toProject(none), null);
    assert.equal(toFeature(none), null);
    assert.equal(toChangelog(none), null);
  });
});

test("screenshots that are not a list read back as an empty list", () => {
  withDb((db) => {
    db.prepare(INSERT_PROJECT).run(projectParams(PROJECT, 1));
    db.prepare(
      "INSERT INTO features (id, project_id, title, screenshots) VALUES ('f5', 'p1', 'Odd', '{}')",
    ).run();
    assert.deepEqual(
      toFeature(db.prepare("SELECT * FROM features WHERE id = ?").get("f5"))
        .screenshots,
      [],
    );
  });
});

test("a version 1 database upgrades to version 2 and keeps its data", () => {
  withTempDir((dir) => {
    const file = path.join(dir, "v1.sqlite");
    const raw = new Database(file);
    raw.exec(V1_SCHEMA);
    raw.pragma("user_version = 1");
    raw
      .prepare(
        "INSERT INTO projects (id, name, slug, position) VALUES (?, ?, ?, ?)",
      )
      .run("p1", "One", "one", 1);
    raw.close();
    const db = openDatabase(file);
    try {
      assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
      assert.deepEqual(toProject(db.prepare("SELECT * FROM projects").get()), {
        id: "p1",
        name: "One",
        slug: "one",
        categoryId: null,
        featured: false,
      });
    } finally {
      db.close();
    }
  });
});

test("a version 2 database upgrades to the current version, keeps its categories and adds the default icon, description and colors", () => {
  withTempDir((dir) => {
    const file = path.join(dir, "v2.sqlite");
    const raw = new Database(file);
    raw.exec(V1_SCHEMA);
    raw.exec(`
      CREATE TABLE categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        slug TEXT NOT NULL UNIQUE
      );
      ALTER TABLE projects ADD COLUMN category_id TEXT REFERENCES categories(id) ON DELETE SET NULL;
      CREATE INDEX projects_by_category ON projects (category_id, position);
    `);
    raw.pragma("user_version = 2");
    raw
      .prepare("INSERT INTO categories (id, name, slug) VALUES (?, ?, ?)")
      .run("c1", "Tools", "tools");
    for (let i = 2; i <= 8; i++) {
      raw
        .prepare("INSERT INTO categories (id, name, slug) VALUES (?, ?, ?)")
        .run(`c${i}`, `Cat ${i}`, `cat-${i}`);
    }
    raw
      .prepare(
        "INSERT INTO projects (id, name, slug, position, category_id) VALUES (?, ?, ?, ?, ?)",
      )
      .run("p1", "One", "one", 1, "c1");
    raw.close();
    const db = openDatabase(file);
    try {
      assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
      assert.deepEqual(
        toCategory(db.prepare("SELECT * FROM categories ORDER BY id").get()),
        {
          id: "c1",
          name: "Tools",
          slug: "tools",
          icon: "folder",
          description: "",
          color: "indigo",
        },
      );
      const colors = db
        .prepare("SELECT color FROM categories ORDER BY id")
        .all()
        .map((r) => r.color);
      assert.deepEqual(colors, [
        "indigo",
        "sky",
        "emerald",
        "amber",
        "rose",
        "violet",
        "indigo",
        "sky",
      ]);
      assert.deepEqual(
        db
          .prepare("SELECT * FROM categories ORDER BY id")
          .all()
          .map((r) => r.icon),
        Array(8).fill("folder"),
      );
      assert.equal(
        toProject(db.prepare("SELECT * FROM projects").get()).categoryId,
        "c1",
      );
    } finally {
      db.close();
    }
  });
});

test("the database clears the category of its projects through ON DELETE SET NULL", () => {
  withDb((db) => {
    db.prepare(INSERT_CATEGORY).run(
      categoryParams({ id: "c1", name: "Tools", slug: "tools" }),
    );
    db.prepare(INSERT_PROJECT).run(
      projectParams({ id: "p1", name: "P", slug: "p", categoryId: "c1" }, 1),
    );
    assert.equal(
      toProject(db.prepare("SELECT * FROM projects").get()).categoryId,
      "c1",
    );
    db.prepare("DELETE FROM categories WHERE id = ?").run("c1");
    assert.equal(
      toProject(db.prepare("SELECT * FROM projects").get()).categoryId,
      null,
    );
  });
});

test("category names are unique ignoring case", () => {
  withDb((db) => {
    db.prepare(INSERT_CATEGORY).run(
      categoryParams({ id: "c1", name: "Tools", slug: "tools" }),
    );
    assert.throws(
      () =>
        db
          .prepare(INSERT_CATEGORY)
          .run(categoryParams({ id: "c2", name: "TOOLS", slug: "tools-2" })),
      /UNIQUE/,
    );
  });
});

test("a category read back has its id, name, slug, icon and description, and a missing row maps to null", () => {
  withDb((db) => {
    const category = {
      id: "c1",
      name: "Tools",
      slug: "tools",
      icon: "code",
      description: "Handy things",
      color: "rose",
    };
    db.prepare(INSERT_CATEGORY).run(categoryParams(category));
    sameShape(
      toCategory(db.prepare("SELECT * FROM categories WHERE id = ?").get("c1")),
      category,
    );
    db.prepare(INSERT_CATEGORY).run(
      categoryParams({ id: "c2", name: "Plain", slug: "plain" }),
    );
    sameShape(
      toCategory(db.prepare("SELECT * FROM categories WHERE id = ?").get("c2")),
      {
        id: "c2",
        name: "Plain",
        slug: "plain",
        icon: "folder",
        description: "",
        color: "indigo",
      },
    );
    assert.equal(toCategory(undefined), null);
  });
});

test("changelogOrder puts the prefix before date and rowid", () => {
  assert.equal(CHANGELOG_ORDER, changelogOrder());
  assert.equal(
    changelogOrder("c."),
    "(c.date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]') DESC, c.date DESC, c.rowid",
  );
});
