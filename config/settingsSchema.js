const { CATEGORY_ICONS, isCategoryIcon } = require("../utils/categoryIcons");

const DEFAULT_APP_NAME = "Project Hub";

const SETTINGS = [
  {
    key: "APP_NAME",
    label: "Site name",
    kind: "text",
    max: 80,
    group: "Site",
    fallback: DEFAULT_APP_NAME,
  },
  {
    key: "FOOTER_TEXT",
    label: "Footer text",
    kind: "text",
    max: 200,
    group: "Site",
    fallback: "© {year} {name}. All rights reserved.",
  },
  {
    key: "LOGO_ICON",
    label: "Logo icon",
    kind: "icon",
    group: "Site",
    fallback: "cubes",
    options: CATEGORY_ICONS.map((icon) => ({
      value: icon.name,
      label: icon.label,
    })),
  },
  {
    key: "HOME_TITLE",
    label: "Home title",
    kind: "text",
    max: 80,
    group: "Page text",
    fallbackFrom: "APP_NAME",
  },
  {
    key: "HOME_SUBTITLE",
    label: "Home subtitle",
    kind: "text",
    max: 200,
    group: "Page text",
    fallback: "Pick a project to see its features and full version history.",
  },
  {
    key: "CATEGORIES_SUBTITLE",
    label: "Categories subtitle",
    kind: "text",
    max: 200,
    group: "Page text",
    fallback: "Browse projects by what they help you do.",
  },
  {
    key: "FEATURED_SUBTITLE",
    label: "Featured subtitle",
    kind: "text",
    max: 200,
    group: "Page text",
    fallback: "Hand-picked projects worth a look.",
  },
  {
    key: "MORE_PROJECTS",
    label: "More projects",
    kind: "number",
    min: 0,
    max: 12,
    group: "Lists",
    fallback: 4,
  },
  {
    key: "PER_PAGE",
    label: "Projects per page",
    kind: "number",
    min: 1,
    max: 100,
    group: "Lists",
    fallback: 12,
  },
  {
    key: "ADMIN_PER_PAGE",
    label: "Projects per admin page",
    kind: "number",
    min: 1,
    max: 200,
    group: "Lists",
    fallback: 25,
  },
  {
    key: "CARD_CATEGORY_POSITION",
    label: "Card category position",
    kind: "choice",
    group: "Appearance",
    fallback: "bottom-left",
    options: [
      { value: "bottom-left", label: "Below the title" },
      { value: "top-left", label: "Top left of the card" },
    ],
    note: "On phones the category always stays under the title.",
  },
];

const GROUPS = ["Site", "Page text", "Lists", "Appearance"];

const limitsOf = (key) => {
  const { min, max } = SETTINGS.find((setting) => setting.key === key);
  return { min, max };
};

const isChoiceKind = (setting) =>
  setting.kind === "choice" || setting.kind === "icon";

const isAllowed = (setting, value) =>
  setting.kind === "icon"
    ? isCategoryIcon(value)
    : setting.options.some((option) => option.value === value);

const choiceProblem = (setting, name = setting.label) =>
  setting.kind === "icon"
    ? `${name} must be one of the listed icons.`
    : `${name} must be one of: ${setting.options.map((option) => option.value).join(", ")}.`;

const optionLabel = (setting, value) =>
  (setting.options.find((option) => option.value === value) || { label: value })
    .label;

const readChoice = (raw, key) => {
  const setting = SETTINGS.find((s) => s.key === key);
  const value = String(raw ?? "").trim();
  if (value === "") return { value: undefined, problem: null };
  if (isAllowed(setting, value)) return { value, problem: null };
  return { value: undefined, problem: choiceProblem(setting, key) };
};

module.exports = {
  SETTINGS,
  GROUPS,
  limitsOf,
  isChoiceKind,
  isAllowed,
  choiceProblem,
  optionLabel,
  readChoice,
};
