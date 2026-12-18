const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const { migrate } = require("./migrations");

const openDatabase = (file) => {
  if (file !== ":memory:")
    fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  try {
    db.function("lower_u", { deterministic: true }, (value) =>
      value === null || value === undefined
        ? null
        : String(value).toLowerCase(),
    );
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    db.pragma("busy_timeout = 5000");
    migrate(db);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
};

module.exports = { openDatabase };
