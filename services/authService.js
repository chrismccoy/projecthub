const crypto = require("crypto");
const { rotateCsrfToken } = require("../utils/csrf");

const safeEqual = (a, b) => {
  const hash = (v) => crypto.createHash("sha256").update(v, "utf8").digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
};

const credentialsMatch = (username, password, expected) => {
  const { user, password: expectedPassword } = expected ?? {};
  if (!user || !expectedPassword) return false;
  if (typeof username !== "string" || typeof password !== "string")
    return false;
  if (!username || !password) return false;
  const userOk = safeEqual(username, user);
  const passwordOk = safeEqual(password, expectedPassword);
  return userOk && passwordOk;
};

const isAuthenticated = (session) => Boolean(session && session.isLoggedIn);

const markLoggedIn = (session) => {
  session.isLoggedIn = true;
  rotateCsrfToken(session);
};

module.exports = {
  isAuthenticated,
  credentialsMatch,
  markLoggedIn,
};
