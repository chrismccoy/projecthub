const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const {
  CATEGORY_ICONS,
  DEFAULT_ICON,
  isCategoryIcon,
  CATEGORY_COLORS,
  isCategoryColor,
} = require("../utils/categoryIcons");

const css = fs.readFileSync(
  path.join(
    __dirname,
    "..",
    "public",
    "vendor",
    "fontawesome",
    "css",
    "all.min.css",
  ),
  "utf8",
);

test("every category icon exists in the bundled Font Awesome stylesheet", () => {
  assert.ok(CATEGORY_ICONS.length >= 50);
  for (const { name } of CATEGORY_ICONS) {
    assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(
      new RegExp(`\\.fa-${name}::?before`).test(css),
      `missing .fa-${name}:before`,
    );
  }
});

test("icons are unique, labelled, and include the default", () => {
  const names = CATEGORY_ICONS.map((icon) => icon.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(
    CATEGORY_ICONS.every(
      (icon) => typeof icon.label === "string" && icon.label,
    ),
  );
  assert.ok(names.includes(DEFAULT_ICON));
  assert.equal(DEFAULT_ICON, "folder");
  assert.equal(isCategoryIcon("code"), true);
  assert.equal(isCategoryIcon("code fa-spin"), false);
  assert.equal(isCategoryIcon(undefined), false);
});

test("colors match the project tints and are labelled", () => {
  const { projectTint } = require("../utils/projectTint");
  assert.deepEqual(
    CATEGORY_COLORS.map((c) => c.name),
    ["indigo", "sky", "emerald", "amber", "rose", "violet"],
  );
  const tints = new Set();
  for (let i = 0; i < 500; i++) tints.add(projectTint(`k${i}`));
  assert.deepEqual(new Set(CATEGORY_COLORS.map((c) => c.classes)), tints);
  assert.equal(
    CATEGORY_COLORS.find((c) => c.name === "amber").classes,
    "bg-amber-100 text-amber-800",
  );
  assert.ok(CATEGORY_COLORS.every((c) => c.label));
  assert.equal(isCategoryColor("sky"), true);
  assert.equal(isCategoryColor("sky bg-red-500"), false);
});
