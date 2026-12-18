const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const h = require("./helpers");
const { statement } = require("../database/connection");
const { openDatabase } = require("../database/open");
const { SCHEMA_VERSION } = require("../database/migrations");
const settingsService = require("../services/settingsService");
const { applySettings } = require("../config/runtimeSettings");
const { readChoice } = require("../config/settingsSchema");
const { CATEGORY_ICONS } = require("../utils/categoryIcons");

beforeEach(() => {
  statement("DELETE FROM settings").run();
});

test("a version 4 database upgrades to version 5 with an empty settings table", () => {
  const file = path.join(
    h.tmpDir,
    `settings-${Math.random().toString(36).slice(2)}.sqlite`,
  );
  const first = openDatabase(file);
  first.exec("DROP TABLE settings");
  first.pragma("user_version = 4");
  first
    .prepare(
      "INSERT INTO projects (id, name, slug, position) VALUES (?, ?, ?, ?)",
    )
    .run("p1", "One", "one", 1);
  first.close();
  const db = openDatabase(file);
  try {
    assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM settings").get().n, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM projects").get().n, 1);
    db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run(
      "APP_NAME",
      "X",
    );
    assert.throws(() =>
      db
        .prepare("INSERT INTO settings (key, value) VALUES (?, ?)")
        .run("APP_NAME", "Y"),
    );
    assert.throws(() =>
      db
        .prepare("INSERT INTO settings (key, value) VALUES (?, NULL)")
        .run("PER_PAGE"),
    );
  } finally {
    db.close();
  }
});

test("saved values come back as a map and empty values are removed", () => {
  settingsService.saveSettings({
    APP_NAME: "  Acme  ",
    PER_PAGE: "20",
    FOOTER_TEXT: "Hi {name}",
  });
  assert.deepEqual(settingsService.getSettings(), {
    APP_NAME: "Acme",
    PER_PAGE: "20",
    FOOTER_TEXT: "Hi {name}",
  });
  settingsService.saveSettings({ APP_NAME: "   ", PER_PAGE: "" });
  assert.deepEqual(settingsService.getSettings(), { FOOTER_TEXT: "Hi {name}" });
});

test("unknown and secret keys are ignored and never stored", () => {
  settingsService.saveSettings({
    APP_NAME: "Acme",
    SESSION_SECRET: "x",
    ADMIN_PASSWORD: "y",
    PORT: "1",
    nope: "z",
  });
  assert.deepEqual(settingsService.getSettings(), { APP_NAME: "Acme" });
});

test("keys missing from the input keep their saved value", () => {
  settingsService.saveSettings({ APP_NAME: "Acme", PER_PAGE: "5" });
  settingsService.saveSettings({ PER_PAGE: "6" });
  assert.deepEqual(settingsService.getSettings(), {
    APP_NAME: "Acme",
    PER_PAGE: "6",
  });
});

const rejects = (input, message) => {
  assert.throws(
    () => settingsService.saveSettings(input),
    (error) => error.statusCode === 400 && error.message === message,
  );
};

test("text and number rules give a message naming the field", () => {
  rejects(
    { APP_NAME: "a".repeat(81) },
    "Site name must be at most 80 characters.",
  );
  rejects(
    { HOME_TITLE: "a".repeat(81) },
    "Home title must be at most 80 characters.",
  );
  rejects(
    { HOME_SUBTITLE: "a".repeat(201) },
    "Home subtitle must be at most 200 characters.",
  );
  rejects(
    { CATEGORIES_SUBTITLE: "a".repeat(201) },
    "Categories subtitle must be at most 200 characters.",
  );
  rejects(
    { FEATURED_SUBTITLE: "a".repeat(201) },
    "Featured subtitle must be at most 200 characters.",
  );
  rejects(
    { FOOTER_TEXT: "a".repeat(201) },
    "Footer text must be at most 200 characters.",
  );
  rejects(
    { MORE_PROJECTS: "13" },
    "More projects must be a whole number from 0 to 12.",
  );
  rejects(
    { PER_PAGE: "0" },
    "Projects per page must be a whole number from 1 to 100.",
  );
  rejects(
    { PER_PAGE: "101" },
    "Projects per page must be a whole number from 1 to 100.",
  );
  rejects(
    { PER_PAGE: "2.5" },
    "Projects per page must be a whole number from 1 to 100.",
  );
  rejects(
    { PER_PAGE: "two" },
    "Projects per page must be a whole number from 1 to 100.",
  );
  rejects(
    { ADMIN_PER_PAGE: "201" },
    "Projects per admin page must be a whole number from 1 to 200.",
  );
  rejects({ APP_NAME: ["a"] }, "Site name must be text.");
});

test("the limits themselves are accepted", () => {
  settingsService.saveSettings({
    APP_NAME: "a".repeat(80),
    HOME_SUBTITLE: "b".repeat(200),
    MORE_PROJECTS: "0",
    PER_PAGE: "100",
    ADMIN_PER_PAGE: "200",
  });
  const saved = settingsService.getSettings();
  assert.equal(saved.APP_NAME.length, 80);
  assert.equal(saved.MORE_PROJECTS, "0");
  assert.equal(saved.ADMIN_PER_PAGE, "200");
});

test("one bad value saves and deletes nothing", () => {
  settingsService.saveSettings({ APP_NAME: "Keep", PER_PAGE: "7" });
  rejects(
    {
      APP_NAME: "",
      PER_PAGE: "9",
      HOME_SUBTITLE: "New",
      ADMIN_PER_PAGE: "999",
    },
    "Projects per admin page must be a whole number from 1 to 200.",
  );
  assert.deepEqual(settingsService.getSettings(), {
    APP_NAME: "Keep",
    PER_PAGE: "7",
  });
});

const ENV = {
  APP_NAME: "Env Name",
  HOME_TITLE: undefined,
  HOME_SUBTITLE: undefined,
  CATEGORIES_SUBTITLE: undefined,
  FEATURED_SUBTITLE: undefined,
  FOOTER_TEXT: undefined,
  MORE_PROJECTS: undefined,
  PER_PAGE: 30,
  ADMIN_PER_PAGE: undefined,
  CARD_CATEGORY_POSITION: undefined,
  LOGO_ICON: undefined,
};

test("effective values: saved beats env beats default", () => {
  const none = settingsService.effectiveValues(ENV, {});
  assert.equal(none.APP_NAME, "Env Name");
  assert.equal(none.PER_PAGE, 30);
  assert.equal(none.ADMIN_PER_PAGE, 25);
  assert.equal(none.MORE_PROJECTS, 4);
  assert.equal(
    none.HOME_SUBTITLE,
    "Pick a project to see its features and full version history.",
  );
  assert.equal(
    none.CATEGORIES_SUBTITLE,
    "Browse projects by what they help you do.",
  );
  assert.equal(none.FEATURED_SUBTITLE, "Hand-picked projects worth a look.");
  assert.equal(none.FOOTER_TEXT, "© {year} {name}. All rights reserved.");
  const saved = settingsService.effectiveValues(ENV, {
    APP_NAME: "Saved",
    PER_PAGE: "8",
    ADMIN_PER_PAGE: "50",
  });
  assert.equal(saved.APP_NAME, "Saved");
  assert.equal(saved.PER_PAGE, 8);
  assert.equal(saved.ADMIN_PER_PAGE, 50);
  settingsService.saveSettings({ APP_NAME: "Saved", PER_PAGE: "8" });
  const before = settingsService.effectiveValues(
    ENV,
    settingsService.getSettings(),
  );
  assert.equal(before.APP_NAME, "Saved");
  assert.equal(before.PER_PAGE, 8);
  settingsService.saveSettings({ APP_NAME: "", PER_PAGE: "" });
  const cleared = settingsService.effectiveValues(
    ENV,
    settingsService.getSettings(),
  );
  assert.equal(cleared.APP_NAME, "Env Name");
  assert.equal(cleared.PER_PAGE, 30);
});

test("a stored value that fails validation is ignored", () => {
  const values = settingsService.effectiveValues(ENV, {
    APP_NAME: "a".repeat(500),
    PER_PAGE: "abc",
    MORE_PROJECTS: "99",
    ADMIN_PER_PAGE: "0",
  });
  assert.equal(values.APP_NAME, "Env Name");
  assert.equal(values.PER_PAGE, 30);
  assert.equal(values.MORE_PROJECTS, 4);
  assert.equal(values.ADMIN_PER_PAGE, 25);
});

test("the home title follows .env, else the effective site name", () => {
  assert.equal(settingsService.effectiveValues(ENV, {}).HOME_TITLE, "Env Name");
  assert.equal(
    settingsService.effectiveValues({ ...ENV, APP_NAME: undefined }, {})
      .HOME_TITLE,
    "Project Hub",
  );
  assert.equal(
    settingsService.effectiveValues(ENV, { APP_NAME: "Saved" }).HOME_TITLE,
    "Saved",
  );
  assert.equal(
    settingsService.effectiveValues(
      { ...ENV, HOME_TITLE: "Env Title" },
      { APP_NAME: "Saved" },
    ).HOME_TITLE,
    "Env Title",
  );
  assert.equal(
    settingsService.effectiveValues(
      { ...ENV, HOME_TITLE: "Env Title" },
      { HOME_TITLE: "Mine" },
    ).HOME_TITLE,
    "Mine",
  );
});

test("resolveSettings returns the site values and the list sizes", () => {
  const { site, ...lists } = settingsService.resolveSettings(ENV, {
    APP_NAME: "Acme",
    PER_PAGE: "9",
    MORE_PROJECTS: "0",
  });
  assert.equal(site.appName, "Acme");
  assert.equal(site.homeTitle, "Acme");
  assert.equal(
    site.homeSubtitle,
    "Pick a project to see its features and full version history.",
  );
  assert.equal(
    site.categoriesSubtitle,
    "Browse projects by what they help you do.",
  );
  assert.equal(site.footerText, "© {year} {name}. All rights reserved.");
  assert.equal(
    site.footerLine,
    `© ${new Date().getFullYear()} Acme. All rights reserved.`,
  );
  assert.deepEqual(lists, { moreProjects: 0, perPage: 9, adminPerPage: 25 });
  assert.equal(site.cardCategoryPosition, "bottom-left");
});

test("applySettings writes app.locals.site and the list sizes to app.locals.runtime", () => {
  const app = { locals: { runtime: { envSettings: ENV } } };
  applySettings(app, { APP_NAME: "Acme", PER_PAGE: "9", MORE_PROJECTS: "0" });
  assert.equal(app.locals.site.appName, "Acme");
  assert.deepEqual(app.locals.runtime, {
    envSettings: ENV,
    moreProjects: 0,
    perPage: 9,
    adminPerPage: 25,
  });
  assert.equal(app.locals.appName, undefined);
});

test("describeSettings shows saved values and names the fallback", () => {
  const fields = Object.fromEntries(
    settingsService
      .describeSettings(ENV, { PER_PAGE: "8" })
      .flatMap((group) => group.fields)
      .map((field) => [field.key, field]),
  );
  assert.equal(fields.PER_PAGE.value, "8");
  assert.equal(fields.APP_NAME.value, "");
  assert.equal(
    fields.APP_NAME.hint,
    "Leave empty to use the .env value: Env Name",
  );
  assert.equal(
    fields.ADMIN_PER_PAGE.hint,
    "Leave empty to use the default: 25",
  );
  assert.equal(fields.ADMIN_PER_PAGE.placeholder, "25");
  assert.equal(
    fields.HOME_TITLE.hint,
    "Leave empty to use the site name: Env Name",
  );
});

test("describeSettings groups the fields and keeps typed values", () => {
  const groups = settingsService.describeSettings(
    ENV,
    {},
    { APP_NAME: "Typed <b>" },
  );
  assert.deepEqual(
    groups.map((g) => g.title),
    ["Site", "Page text", "Lists", "Appearance"],
  );
  assert.deepEqual(
    groups.map((g) => g.fields.map((f) => f.key)),
    [
      ["APP_NAME", "FOOTER_TEXT", "LOGO_ICON"],
      [
        "HOME_TITLE",
        "HOME_SUBTITLE",
        "CATEGORIES_SUBTITLE",
        "FEATURED_SUBTITLE",
      ],
      ["MORE_PROJECTS", "PER_PAGE", "ADMIN_PER_PAGE"],
      ["CARD_CATEGORY_POSITION"],
    ],
  );
  assert.equal(groups[0].fields[0].value, "Typed <b>");
});

test("CARD_CATEGORY_POSITION: saved beats .env beats default", () => {
  const key = "CARD_CATEGORY_POSITION";
  assert.equal(settingsService.effectiveValues(ENV, {})[key], "bottom-left");
  assert.equal(
    settingsService.effectiveValues({ ...ENV, [key]: "top-left" }, {})[key],
    "top-left",
  );
  assert.equal(
    settingsService.effectiveValues(ENV, { [key]: "top-left" })[key],
    "top-left",
  );
  assert.equal(
    settingsService.effectiveValues(
      { ...ENV, [key]: "top-left" },
      { [key]: "bottom-left" },
    )[key],
    "bottom-left",
  );
});

test("an invalid saved CARD_CATEGORY_POSITION is ignored", () => {
  const key = "CARD_CATEGORY_POSITION";
  assert.equal(
    settingsService.effectiveValues(ENV, { [key]: "middle" })[key],
    "bottom-left",
  );
  assert.equal(
    settingsService.effectiveValues(
      { ...ENV, [key]: "top-left" },
      { [key]: "TOP-LEFT" },
    )[key],
    "top-left",
  );
});

test("readChoice trims, is case sensitive and names the allowed values", () => {
  const key = "CARD_CATEGORY_POSITION";
  const message = `${key} must be one of: bottom-left, top-left.`;
  assert.deepEqual(readChoice(undefined, key), {
    value: undefined,
    problem: null,
  });
  assert.deepEqual(readChoice("", key), { value: undefined, problem: null });
  assert.deepEqual(readChoice("   ", key), { value: undefined, problem: null });
  assert.deepEqual(readChoice("top-left", key), {
    value: "top-left",
    problem: null,
  });
  assert.deepEqual(readChoice("  bottom-left ", key), {
    value: "bottom-left",
    problem: null,
  });
  assert.deepEqual(readChoice("middle", key), {
    value: undefined,
    problem: message,
  });
  assert.deepEqual(readChoice("TOP-LEFT", key), {
    value: undefined,
    problem: message,
  });
  rejects(
    { [key]: "TOP-LEFT" },
    "Card category position must be one of: bottom-left, top-left.",
  );
});

test("describeSettings drops the placeholder for choice fields and unchecks disallowed typed values", () => {
  const field = (typed) =>
    settingsService
      .describeSettings(ENV, {}, typed)
      .flatMap((g) => g.fields)
      .find((f) => f.key === "CARD_CATEGORY_POSITION");
  assert.equal(field().placeholder, undefined);
  assert.equal(field().defaultValue, undefined);
  assert.equal(field({ CARD_CATEGORY_POSITION: "middle" }).value, "");
  assert.equal(field({ CARD_CATEGORY_POSITION: "top-left" }).value, "top-left");
});

test("FEATURED_SUBTITLE: saved beats .env beats default, and reaches app.locals.site", () => {
  const key = "FEATURED_SUBTITLE";
  assert.equal(
    settingsService.effectiveValues(ENV, {})[key],
    "Hand-picked projects worth a look.",
  );
  assert.equal(
    settingsService.effectiveValues({ ...ENV, [key]: "From env" }, {})[key],
    "From env",
  );
  assert.equal(
    settingsService.effectiveValues(
      { ...ENV, [key]: "From env" },
      { [key]: "Saved" },
    )[key],
    "Saved",
  );
  assert.equal(
    settingsService.resolveSettings({ ...ENV, [key]: "From env" }, {}).site
      .featuredSubtitle,
    "From env",
  );
});

test("LOGO_ICON: saved beats .env beats cubes, and reaches app.locals.site", () => {
  const key = "LOGO_ICON";
  assert.equal(settingsService.effectiveValues(ENV, {})[key], "cubes");
  assert.equal(
    settingsService.effectiveValues({ ...ENV, [key]: "rocket" }, {})[key],
    "rocket",
  );
  assert.equal(
    settingsService.effectiveValues(ENV, { [key]: "leaf" })[key],
    "leaf",
  );
  assert.equal(
    settingsService.effectiveValues(
      { ...ENV, [key]: "rocket" },
      { [key]: "leaf" },
    )[key],
    "leaf",
  );
  assert.equal(
    settingsService.resolveSettings({ ...ENV, [key]: "rocket" }, {}).site
      .logoIcon,
    "rocket",
  );
  assert.equal(settingsService.resolveSettings(ENV, {}).site.logoIcon, "cubes");
});

test("an invalid saved LOGO_ICON is ignored", () => {
  const key = "LOGO_ICON";
  for (const value of ["nope", "Rocket", "cubes fa-spin", 'cubes" onload="x']) {
    assert.equal(
      settingsService.effectiveValues(ENV, { [key]: value })[key],
      "cubes",
      value,
    );
    assert.equal(
      settingsService.effectiveValues(
        { ...ENV, [key]: "rocket" },
        { [key]: value },
      )[key],
      "rocket",
      value,
    );
  }
});

test("readChoice checks LOGO_ICON against the category icons without listing them", () => {
  const key = "LOGO_ICON";
  const message = "LOGO_ICON must be one of the listed icons.";
  assert.deepEqual(readChoice(undefined, key), {
    value: undefined,
    problem: null,
  });
  assert.deepEqual(readChoice("  ", key), { value: undefined, problem: null });
  assert.deepEqual(readChoice(" rocket ", key), {
    value: "rocket",
    problem: null,
  });
  assert.deepEqual(readChoice("cubes", key), { value: "cubes", problem: null });
  for (const value of ["nope", "Rocket", "cubes fa-spin", 'cubes"><script>']) {
    assert.deepEqual(
      readChoice(value, key),
      { value: undefined, problem: message },
      value,
    );
  }
  rejects({ [key]: "nope" }, "Logo icon must be one of the listed icons.");
  rejects({ [key]: ["rocket"] }, "Logo icon must be text.");
});

test("describeSettings shows the LOGO_ICON fallback label and unchecks disallowed typed values", () => {
  const field = (env, saved, typed) =>
    settingsService
      .describeSettings(env, saved, typed)
      .flatMap((g) => g.fields)
      .find((f) => f.key === "LOGO_ICON");
  const hint = (source, label) =>
    `Shown in the logo and on the home page project count button. Choose "Use default" to use the ${source}: ${label}.`;
  assert.equal(field(ENV, {}).hint, hint("default", "Cubes"));
  assert.equal(
    field({ ...ENV, LOGO_ICON: "gear" }, {}).hint,
    hint(".env value", "Settings"),
  );
  assert.equal(field(ENV, {}).placeholder, undefined);
  assert.equal(field(ENV, {}).value, "");
  assert.equal(field(ENV, { LOGO_ICON: "leaf" }).value, "leaf");
  assert.equal(field(ENV, { LOGO_ICON: "nope" }).value, "");
  assert.equal(
    field(ENV, { LOGO_ICON: "leaf" }, { LOGO_ICON: "nope" }).value,
    "",
  );
  assert.equal(field(ENV, {}, { LOGO_ICON: "rocket" }).value, "rocket");
  assert.deepEqual(field(ENV, {}).icons, CATEGORY_ICONS);
});
