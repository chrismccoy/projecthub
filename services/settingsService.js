const { statement, transaction } = require("../database/connection");
const { createHttpError } = require("../utils/httpError");
const { readWholeNumber, wholeNumberProblem } = require("../utils/wholeNumber");
const { CATEGORY_ICONS } = require("../utils/categoryIcons");
const {
  SETTINGS,
  GROUPS,
  isChoiceKind,
  isAllowed,
  choiceProblem,
  optionLabel,
} = require("../config/settingsSchema");

const normalize = (setting, raw) => {
  if (setting.kind === "number") {
    const text = typeof raw === "string" ? raw.trim() : null;
    if (text === null)
      throw createHttpError(
        400,
        wholeNumberProblem({ ...setting, name: setting.label }),
      );
    if (text === "") return "";
    const { value, problem } = readWholeNumber(text, {
      ...setting,
      name: setting.label,
    });
    if (problem) throw createHttpError(400, problem);
    return String(value);
  }
  if (typeof raw !== "string")
    throw createHttpError(400, `${setting.label} must be text.`);
  if (isChoiceKind(setting)) {
    const choice = raw.trim();
    if (choice !== "" && !isAllowed(setting, choice)) {
      throw createHttpError(400, choiceProblem(setting));
    }
    return choice;
  }
  const trimmed = raw.trim();
  if (trimmed.length > setting.max) {
    throw createHttpError(
      400,
      `${setting.label} must be at most ${setting.max} characters.`,
    );
  }
  return trimmed;
};

const parseValue = (setting, text) =>
  setting.kind === "number" ? Number(text) : text;

const getSettings = () => {
  const saved = {};
  for (const { key, value } of statement(
    "SELECT key, value FROM settings",
  ).all())
    saved[key] = value;
  return saved;
};

const saveSettings = (input) => {
  const source = input ?? {};
  const changes = [];
  for (const setting of SETTINGS) {
    if (source[setting.key] === undefined) continue;
    changes.push([setting.key, normalize(setting, source[setting.key])]);
  }
  transaction(() => {
    for (const [key, value] of changes) {
      if (value === "")
        statement("DELETE FROM settings WHERE key = ?").run(key);
      else
        statement(
          "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        ).run(key, value);
    }
  });
};

const usableSaved = (setting, saved) => {
  const raw = saved[setting.key];
  if (raw === undefined) return undefined;
  try {
    const text = normalize(setting, raw);
    return text === "" ? undefined : parseValue(setting, text);
  } catch {
    return undefined;
  }
};

const fallbackOf = (setting, envSettings, resolved) => {
  const fromEnv = envSettings[setting.key];
  if (fromEnv !== undefined) return { source: ".env value", value: fromEnv };
  if (setting.fallbackFrom) {
    const source = SETTINGS.find((s) => s.key === setting.fallbackFrom);
    return {
      source: source.label.toLowerCase(),
      value: resolved[setting.fallbackFrom].value,
    };
  }
  return { source: "default", value: setting.fallback };
};

const resolveFields = (envSettings, saved) => {
  const resolved = {};
  for (const setting of SETTINGS) {
    const own = usableSaved(setting, saved);
    const fallback = fallbackOf(setting, envSettings, resolved);
    resolved[setting.key] = {
      saved: own,
      fallback,
      value: own !== undefined ? own : fallback.value,
    };
  }
  return resolved;
};

const effectiveValues = (envSettings, saved) => {
  const resolved = resolveFields(envSettings, saved);
  return Object.fromEntries(
    Object.entries(resolved).map(([key, entry]) => [key, entry.value]),
  );
};

const footerLine = (footerText, { year, name }) =>
  footerText.replaceAll("{year}", String(year)).replaceAll("{name}", name);

const siteOf = (values) => ({
  appName: values.APP_NAME,
  homeTitle: values.HOME_TITLE,
  homeSubtitle: values.HOME_SUBTITLE,
  categoriesSubtitle: values.CATEGORIES_SUBTITLE,
  featuredSubtitle: values.FEATURED_SUBTITLE,
  footerText: values.FOOTER_TEXT,
  cardCategoryPosition: values.CARD_CATEGORY_POSITION,
  logoIcon: values.LOGO_ICON,
  get footerLine() {
    return footerLine(this.footerText, {
      year: new Date().getFullYear(),
      name: this.appName,
    });
  },
});

const resolveSettings = (envSettings, saved = {}) => {
  const values = effectiveValues(envSettings, saved);
  return {
    site: siteOf(values),
    perPage: values.PER_PAGE,
    adminPerPage: values.ADMIN_PER_PAGE,
    moreProjects: values.MORE_PROJECTS,
  };
};

const fieldHint = (setting, fallback) => {
  if (setting.kind === "icon") {
    return `Shown in the logo and on the home page project count button. Choose "Use default" to use the ${fallback.source}: ${optionLabel(setting, fallback.value)}.`;
  }
  if (setting.kind === "choice") {
    return `Choose "Use default" to use the ${fallback.source}: ${optionLabel(setting, fallback.value)}. ${setting.note}`;
  }
  return `Leave empty to use the ${fallback.source}: ${fallback.value}`;
};

const describeSettings = (envSettings, saved, typed) => {
  const resolved = resolveFields(envSettings, saved);
  return GROUPS.map((title) => ({
    title,
    fields: SETTINGS.filter((setting) => setting.group === title).map(
      (setting) => {
        const { fallback } = resolved[setting.key];
        const shown =
          typed && typeof typed[setting.key] === "string"
            ? typed[setting.key]
            : (saved[setting.key] ?? "");
        return {
          key: setting.key,
          label: setting.label,
          kind: setting.kind,
          min: setting.min,
          max: setting.max,
          value:
            isChoiceKind(setting) && !isAllowed(setting, shown) ? "" : shown,
          placeholder: isChoiceKind(setting)
            ? undefined
            : String(fallback.value),
          hint: fieldHint(setting, fallback),
          options: setting.options,
          icons: setting.kind === "icon" ? CATEGORY_ICONS : undefined,
        };
      },
    ),
  }));
};

module.exports = {
  getSettings,
  saveSettings,
  effectiveValues,
  resolveSettings,
  footerLine,
  describeSettings,
};
