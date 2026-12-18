const { statement } = require("../database/connection");

const SLUG_FALLBACKS = Object.freeze({
  projects: "project",
  categories: "category",
});

const slugBase = (name, fallback = "project") =>
  String(name)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || fallback;

const nextFreeSlug = (base, taken) => {
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
};

const uniqueSlug = (table, name, ownId) => {
  const fallback = SLUG_FALLBACKS[table];
  if (!fallback) throw new Error(`Slugs are not kept for the ${table} table.`);
  const taken = new Set(
    statement(`SELECT id, slug FROM ${table}`)
      .all()
      .filter((row) => row.id !== ownId)
      .map((row) => row.slug),
  );
  return nextFreeSlug(slugBase(name, fallback), taken);
};

module.exports = { slugBase, nextFreeSlug, uniqueSlug };
