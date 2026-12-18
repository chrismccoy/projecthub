const fs = require("fs");
const path = require("path");

const builtCss = () =>
  fs.readFileSync(
    path.join(__dirname, "..", "..", "public", "css", "app.css"),
    "utf8",
  );

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const cssRule = (className) => {
  const match = builtCss().match(
    new RegExp(`\\.${escapeRegExp(className)}\\{([^}]*)\\}`),
  );
  return match ? match[1] : "";
};

module.exports = { builtCss, cssRule };
