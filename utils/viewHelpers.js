const { escapeXML } = require("ejs");
const { isEmbedUrl, isLocalVideoFile } = require("./urlUtils");
const { formatDate } = require("./dates");
const { CHANGELOG_TYPES, changelogStyle } = require("./changelogTypes");
const { renderMarkdown } = require("./markdown");
const { adminPaths, adminNav } = require("./adminPaths");
const { publicPaths } = require("./publicPaths");
const { pageNumbers } = require("./pagination");
const { projectTint, projectInitial } = require("./projectTint");
const { categoryColorClasses } = require("./categoryIcons");
const { MAX_QUERY_LENGTH } = require("../services/searchService");

const icon = (classes, extraClasses) => {
  const className = extraClasses ? `${classes} ${extraClasses}` : classes;
  return `<i class="${escapeXML(className)}" aria-hidden="true"></i>`;
};

const plural = (count, singular, pluralWord = `${singular}s`) =>
  count === 1 ? singular : pluralWord;

const MARKDOWN_CLASS = "prose markdown-body";

const markdownClass = (extraClasses = "", { small = true } = {}) =>
  [MARKDOWN_CLASS, small ? "prose-sm" : "", extraClasses]
    .filter(Boolean)
    .join(" ");

module.exports = {
  isEmbedUrl,
  isLocalVideoFile,
  formatDate,
  changelogTypes: CHANGELOG_TYPES,
  changelogStyle,
  markdown: renderMarkdown,
  markdownClass,
  adminPaths,
  adminNav,
  publicPaths,
  pageNumbers,
  projectTint,
  categoryColorClasses,
  projectInitial,
  icon,
  plural,
  maxQueryLength: MAX_QUERY_LENGTH,
};
