const path = require("path");
const { matchesAny } = require("../utils/ipRange");
const noStore = require("./noStore");

const adminAllowList =
  (entries, { refuse }) =>
  (req, res, next) => {
    if (!entries.length || matchesAny(entries, req.ip)) return next();
    res.status(403);
    return noStore(req, res, () => refuse(req, res));
  };

const normalizePath = (urlPath) => {
  let normalized = path.posix.normalize(urlPath).toLowerCase();
  while (normalized.length > 1 && normalized.endsWith("/"))
    normalized = normalized.slice(0, -1);
  return normalized;
};

const guardPaths = (urls, guard) => {
  const files = new Set();
  const folders = [];
  urls.forEach((url) => {
    if (url.endsWith("/")) folders.push(normalizePath(url));
    else files.add(normalizePath(url));
  });
  const isGuarded = (urlPath) =>
    files.has(urlPath) ||
    folders.some(
      (folder) => urlPath === folder || urlPath.startsWith(`${folder}/`),
    );

  return (req, res, next) => {
    let decoded;
    try {
      decoded = decodeURIComponent(req.path);
    } catch {
      return next();
    }
    return isGuarded(normalizePath(decoded)) ? guard(req, res, next) : next();
  };
};

module.exports = { adminAllowList, guardPaths };
