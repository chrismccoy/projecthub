const { parseAllowedIps } = require("../utils/ipRange");
const { readWholeNumber } = require("../utils/wholeNumber");
const { resolvePaths } = require("../utils/paths");
const { readChoice, limitsOf } = require("./settingsSchema");

const DEFAULT_PORT = 3000;
const REQUIRED_SETTINGS = ["SESSION_SECRET", "ADMIN_USER", "ADMIN_PASSWORD"];
const MIN_SECRET_LENGTH = 32;
const EXAMPLE_VALUES = Object.freeze({
  ADMIN_PASSWORD: "password",
  SESSION_SECRET: "a_very_strong_and_long_random_string_for_security",
});

const readTrustProxy = (raw) => {
  const value = String(raw ?? "").trim();
  const lower = value.toLowerCase();
  if (["", "0", "false"].includes(lower)) return null;
  if (lower === "true") return true;
  return /^\d+$/.test(value) ? Number(value) : value;
};

const readAdminAccess = (raw, trustProxy) => {
  let entries;
  try {
    entries = parseAllowedIps(raw);
  } catch (error) {
    return { entries: [], problem: error.message };
  }
  if (entries.length && trustProxy === null) {
    return {
      entries,
      problem:
        "ADMIN_ALLOWED_IPS needs TRUST_PROXY set as well, or every request looks like it came from the proxy. " +
        "Use TRUST_PROXY=1 behind one reverse proxy.",
    };
  }
  return { entries, problem: null };
};

const readPublicOrigin = (raw) => {
  const value = String(raw ?? "").trim();
  if (value === "") return { value: null, problem: null };
  const problem =
    "PUBLIC_ORIGIN must be an http or https address with no path, for example https://example.com.";
  if (!/^https?:\/\/[^/?#\s]+\/?$/i.test(value))
    return { value: null, problem };
  let url;
  try {
    url = new URL(value);
  } catch {
    return { value: null, problem };
  }
  if (url.username || url.password) return { value: null, problem };
  return { value: url.origin, problem: null };
};

const credentialProblems = (env) => {
  const problems = [];
  const secret = env.SESSION_SECRET;
  if (secret === EXAMPLE_VALUES.SESSION_SECRET) {
    problems.push(
      "SESSION_SECRET is still the example value from .env.example. Set a long random value.",
    );
  } else if (secret && secret.length < MIN_SECRET_LENGTH) {
    problems.push(
      `SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`,
    );
  }
  if (env.ADMIN_PASSWORD === EXAMPLE_VALUES.ADMIN_PASSWORD) {
    problems.push(
      "ADMIN_PASSWORD is still the example value from .env.example. Set a strong, unique password.",
    );
  }
  return problems;
};

const readConfig = (env) => {
  const trustProxy = readTrustProxy(env.TRUST_PROXY);
  const adminAccess = readAdminAccess(env.ADMIN_ALLOWED_IPS, trustProxy);
  const moreProjects = readWholeNumber(env.MORE_PROJECTS, {
    name: "MORE_PROJECTS",
    ...limitsOf("MORE_PROJECTS"),
  });
  const perPage = readWholeNumber(env.PER_PAGE, {
    name: "PER_PAGE",
    ...limitsOf("PER_PAGE"),
  });
  const adminPerPage = readWholeNumber(env.ADMIN_PER_PAGE, {
    name: "ADMIN_PER_PAGE",
    ...limitsOf("ADMIN_PER_PAGE"),
  });
  const cardCategoryPosition = readChoice(
    env.CARD_CATEGORY_POSITION,
    "CARD_CATEGORY_POSITION",
  );
  const logoIcon = readChoice(env.LOGO_ICON, "LOGO_ICON");
  const publicOrigin = readPublicOrigin(env.PUBLIC_ORIGIN);
  const envText = (raw) => String(raw ?? "").trim() || undefined;
  const missing = REQUIRED_SETTINGS.filter((name) => !env[name]);
  const invalid = [
    adminAccess.problem,
    ...[
      moreProjects,
      perPage,
      adminPerPage,
      cardCategoryPosition,
      logoIcon,
    ].map((setting) => setting.problem),
    ...credentialProblems(env),
    publicOrigin.problem,
  ].filter(Boolean);
  return {
    port: env.PORT || DEFAULT_PORT,
    ...resolvePaths(env),
    envSettings: {
      APP_NAME: envText(env.APP_NAME),
      HOME_TITLE: envText(env.HOME_TITLE),
      HOME_SUBTITLE: envText(env.HOME_SUBTITLE),
      CATEGORIES_SUBTITLE: envText(env.CATEGORIES_SUBTITLE),
      FEATURED_SUBTITLE: envText(env.FEATURED_SUBTITLE),
      FOOTER_TEXT: envText(env.FOOTER_TEXT),
      MORE_PROJECTS: moreProjects.value,
      PER_PAGE: perPage.value,
      ADMIN_PER_PAGE: adminPerPage.value,
      CARD_CATEGORY_POSITION: cardCategoryPosition.value,
      LOGO_ICON: logoIcon.value,
    },
    publicOrigin: publicOrigin.value,
    trustProxy,
    adminAccess,
    sessionSecret: env.SESSION_SECRET,
    adminCredentials: { user: env.ADMIN_USER, password: env.ADMIN_PASSWORD },
    showErrorDetails: env.NODE_ENV === "development",
    problems: [
      ...(missing.length
        ? [
            `Missing required environment variables: ${missing.join(", ")}. See .env.example.`,
          ]
        : []),
      ...invalid.map((problem) => `Invalid configuration: ${problem}`),
    ],
  };
};

module.exports = { readConfig };
