const SCHEMA_VERSION = 5;

const MIGRATIONS = [
  `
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
  `,
  `
  CREATE TABLE categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    slug TEXT NOT NULL UNIQUE
  );

  ALTER TABLE projects ADD COLUMN category_id TEXT REFERENCES categories(id) ON DELETE SET NULL;

  CREATE INDEX projects_by_category ON projects (category_id, position);
  `,
  `
  ALTER TABLE categories ADD COLUMN icon TEXT NOT NULL DEFAULT 'folder';
  ALTER TABLE categories ADD COLUMN description TEXT NOT NULL DEFAULT '';
  ALTER TABLE categories ADD COLUMN color TEXT NOT NULL DEFAULT 'indigo';

  UPDATE categories SET color = CASE (SELECT COUNT(*) FROM categories earlier WHERE earlier.id < categories.id) % 6
    WHEN 0 THEN 'indigo'
    WHEN 1 THEN 'sky'
    WHEN 2 THEN 'emerald'
    WHEN 3 THEN 'amber'
    WHEN 4 THEN 'rose'
    ELSE 'violet'
  END;
  `,
  `
  ALTER TABLE projects ADD COLUMN featured INTEGER NOT NULL DEFAULT 0;
  `,
  `
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
];

const migrate = (db) => {
  const current = db.pragma("user_version", { simple: true });
  if (current > SCHEMA_VERSION) {
    throw new Error(
      `The database schema is version ${current}, but this version of Project Hub only knows up to ${SCHEMA_VERSION}. ` +
        "Update Project Hub before opening this database.",
    );
  }
  for (let version = current + 1; version <= SCHEMA_VERSION; version++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[version - 1]);
      db.pragma(`user_version = ${version}`);
    })();
  }
};

module.exports = { SCHEMA_VERSION, migrate };
