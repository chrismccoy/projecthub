const { createHttpError } = require("./httpError");

const requiredText = (value, label, max = Infinity) => {
  if (typeof value !== "string" || !value.trim()) {
    throw createHttpError(400, `${label} is required.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw createHttpError(400, `${label} must be at most ${max} characters.`);
  }
  return trimmed;
};

const stringOrEmpty = (value) => (typeof value === "string" ? value : "");

const pickAllowed = (value, fallback, isAllowed, message) => {
  if (value === undefined || value === null || value === "") return fallback;
  if (!isAllowed(value)) throw createHttpError(400, message);
  return value;
};

module.exports = { requiredText, pickAllowed, stringOrEmpty };
