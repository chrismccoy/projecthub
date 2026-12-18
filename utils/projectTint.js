const { CATEGORY_COLORS } = require("./categoryIcons");

const TINTS = Object.freeze(CATEGORY_COLORS.map((color) => color.classes));

const projectTint = (key) => {
  let hash = 0;
  for (const char of String(key ?? ""))
    hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return TINTS[hash % TINTS.length];
};

const projectInitial = (name) =>
  (String(name ?? "").trim()[0] || "?").toUpperCase();

module.exports = { projectTint, projectInitial };
