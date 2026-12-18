const CHANGELOG_TYPES = Object.freeze({
  New: Object.freeze({
    pill: "pill-green",
    icon: "fa-solid fa-wand-magic-sparkles",
    dot: "timeline-dot-green",
  }),
  Improved: Object.freeze({
    pill: "pill-indigo",
    icon: "fa-solid fa-arrow-trend-up",
    dot: "timeline-dot-indigo",
  }),
  Fixed: Object.freeze({
    pill: "pill-amber",
    icon: "fa-solid fa-wrench",
    dot: "timeline-dot-amber",
  }),
});

const FALLBACK_STYLE = Object.freeze({
  pill: "",
  icon: "fa-solid fa-tag",
  dot: "timeline-dot-slate",
});

const changelogStyle = (type) =>
  Object.hasOwn(CHANGELOG_TYPES, type) ? CHANGELOG_TYPES[type] : FALLBACK_STYLE;

const CHANGELOG_TYPE_NAMES = Object.freeze(Object.keys(CHANGELOG_TYPES));

const typeList = `${CHANGELOG_TYPE_NAMES.slice(0, -1).join(", ")} or ${CHANGELOG_TYPE_NAMES.at(-1)}`;

const typeSlug = (name) => name.toLowerCase();

const typeFromSlug = (slug) =>
  CHANGELOG_TYPE_NAMES.find((name) => typeSlug(name) === slug) || null;

module.exports = {
  CHANGELOG_TYPES,
  CHANGELOG_TYPE_NAMES,
  changelogStyle,
  typeList,
  typeSlug,
  typeFromSlug,
};
