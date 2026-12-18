const { marked } = require("marked");
const sanitizeHtml = require("sanitize-html");

const SANITIZE_OPTIONS = {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, "img"],
  allowedAttributes: {
    a: ["href", "name", "title"],
    img: ["src", "alt", "title", "width", "height"],
    code: ["class"],
    th: ["align"],
    td: ["align"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["http", "https"] },
  allowProtocolRelative: false,
};

const renderMarkdown = (markdown) => {
  if (typeof markdown !== "string" || !markdown) return "";
  return sanitizeHtml(marked.parse(markdown), SANITIZE_OPTIONS);
};

const HTML_ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

const htmlToText = (html) => {
  const stripped = html.replace(/<[^>]*>/g, " ");
  const decoded = stripped.replace(
    /&(?:amp|lt|gt|quot|#39|nbsp);/g,
    (entity) => HTML_ENTITIES[entity],
  );
  return decoded.replace(/\s+/g, " ").trim();
};

const markdownToText = (markdown) =>
  String(markdown ?? "")
    .replace(/\]\([^)]*\)/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[#*_`>![\]]/g, "");

module.exports = { renderMarkdown, htmlToText, markdownToText };
