const fs = require("fs");
const dotenv = require("dotenv");
const path = require("path");
const { v4: uuidv4 } = require("uuid");
const {
  connect,
  statement,
  transaction,
  closeDb,
} = require("../database/connection");
const {
  projectParams,
  featureParams,
  changelogParams,
  categoryParams,
  INSERT_PROJECT,
  INSERT_CATEGORY,
  INSERT_FEATURE,
  INSERT_CHANGELOG,
} = require("../database/mappers");
const { resolvePaths, screenshotsUrl } = require("../utils/paths");
const { slugBase, nextFreeSlug } = require("../utils/slug");
const { CHANGELOG_TYPE_NAMES } = require("../utils/changelogTypes");
const { todayIso } = require("../utils/dates");
const { randomSource, createPicker } = require("./demo/random");
const { demoPng } = require("./demo/png");
const {
  ADJECTIVES,
  NOUNS,
  CATEGORIES,
  PURPOSES,
  FEATURE_TITLES,
  FEATURE_POINTS,
  CHANGE_TITLES,
  CHANGE_POINTS,
  PALETTE,
} = require("./demo/words");

const DEMO_PREFIX = "demo-";
const DEFAULT_COUNT = 50;
const MAX_COUNT = 500;
const RANDOM_SEED = 20261202;
const UNPUBLISHED_EVERY = 17;
const NO_FEATURES_EVERY = 9;
const NO_CATEGORY_EVERY = 6;
const FEATURED_INDEXES = [2, 8, 14];
const DEMO_SCREENSHOT_MAX = 4;
const SCREENSHOT_WIDTH = 640;
const SCREENSHOT_HEIGHT = 400;
const DAY_MS = 24 * 60 * 60 * 1000;
const CHANGE_TYPE_WEIGHTS = Object.freeze({ New: 1, Improved: 1, Fixed: 2 });
const WEIGHTED_CHANGE_TYPES = CHANGELOG_TYPE_NAMES.flatMap((name) =>
  Array.from({ length: CHANGE_TYPE_WEIGHTS[name] ?? 1 }, () => name),
);

const isNth = (index, every) => index % every === every - 1;

const parseArgs = (argv) => {
  const args = { count: DEFAULT_COUNT, force: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--force") args.force = true;
    else if (arg === "--count") args.count = Number(argv[++i]);
    else if (arg.startsWith("--count=")) args.count = Number(arg.slice(8));
    else if (arg === "--help" || arg === "-h") args.help = true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (
    !Number.isInteger(args.count) ||
    args.count < 1 ||
    args.count > MAX_COUNT
  ) {
    throw new Error(`--count must be a whole number from 1 to ${MAX_COUNT}.`);
  }
  return args;
};

const slugify = (name, taken) => {
  const slug = nextFreeSlug(slugBase(name), taken);
  taken.add(slug);
  return slug;
};

const removeOldDemoScreenshots = (screenshotsDir) => {
  if (!fs.existsSync(screenshotsDir)) return 0;
  let removed = 0;
  for (const file of fs.readdirSync(screenshotsDir)) {
    if (file.startsWith(DEMO_PREFIX)) {
      fs.rmSync(path.join(screenshotsDir, file), { force: true });
      removed++;
    }
  }
  return removed;
};

const buildDemo = (count, { int, pick, sample, chance }) => {
  const demo = { categories: [], projects: [], features: [], changelogs: [] };
  const combos = ADJECTIVES.flatMap((adjective) =>
    NOUNS.map((noun) => `${adjective} ${noun}`),
  );
  const names = sample(combos, combos.length);
  const slugs = new Set();
  const categorySlugs = new Set();
  for (const { name: categoryName, icon, description, color } of CATEGORIES) {
    demo.categories.push({
      id: uuidv4(),
      name: categoryName,
      slug: slugify(categoryName, categorySlugs),
      icon,
      description,
      color,
    });
  }
  const screenshots = [];
  const today = new Date(
    Date.UTC(
      new Date().getUTCFullYear(),
      new Date().getUTCMonth(),
      new Date().getUTCDate(),
    ),
  );

  for (let i = 0; i < count; i++) {
    const name =
      i < names.length
        ? names[i]
        : `${names[i % names.length]} ${Math.floor(i / names.length) + 1}`;

    const categoryId = isNth(i, NO_CATEGORY_EVERY)
      ? null
      : pick(demo.categories).id;
    const project = {
      id: uuidv4(),
      name,
      slug: slugify(name, slugs),
      categoryId,
      featured: FEATURED_INDEXES.includes(i),
    };
    demo.projects.push(project);

    if (isNth(i, UNPUBLISHED_EVERY)) continue;

    const purpose = pick(PURPOSES);
    if (!isNth(i, NO_FEATURES_EVERY)) {
      const shots = [];
      const shotCount = int(0, DEMO_SCREENSHOT_MAX);
      for (let s = 0; s < shotCount; s++) {
        const file = `${DEMO_PREFIX}${project.slug}-${s + 1}.png`;
        screenshots.push({ file, from: pick(PALETTE), to: pick(PALETTE) });
        shots.push(`${screenshotsUrl}${file}`);
      }
      const points = sample(FEATURE_POINTS, int(4, 7));
      demo.features.push({
        id: uuidv4(),
        projectId: project.id,
        title: pick(FEATURE_TITLES),
        content: [
          `## ${name}`,
          "",
          `${name} is ${purpose}.`,
          "",
          ...points.map((point) => `- ${point}`),
          "",
          `Built for people who want **${purpose}** without the extra setup.`,
        ].join("\n"),
        screenshots: shots,
        videoUrl: null,
        projectLink: chance(0.8) ? `https://example.com/${project.slug}` : null,
        purchaseLink: chance(0.4)
          ? `https://example.com/${project.slug}/buy`
          : null,
      });
    }

    const releases = int(1, 8);
    let major = 1;
    let minor = 0;
    let patch = 0;
    let day = int(releases * 12, releases * 30);
    const entries = [];
    for (let r = 0; r < releases; r++) {
      const type =
        r === 0 ? CHANGELOG_TYPE_NAMES[0] : pick(WEIGHTED_CHANGE_TYPES);
      if (r > 0) {
        if (type === "Fixed") patch++;
        else if (chance(0.15)) {
          major++;
          minor = 0;
          patch = 0;
        } else {
          minor++;
          patch = 0;
        }
      }
      const date = new Date(today.getTime() - day * DAY_MS);
      day = Math.max(0, day - int(7, 45));
      entries.push({
        id: uuidv4(),
        projectId: project.id,
        version: `${major}.${minor}.${patch}`,
        type,
        date: todayIso(date),
        title: r === 0 ? "First release" : pick(CHANGE_TITLES[type]),
        content: sample(CHANGE_POINTS, int(1, 4))
          .map((point) => `- ${point}`)
          .join("\n"),
      });
    }
    demo.changelogs.push(...entries);
  }

  return { data: demo, screenshots };
};

const writeDemo = (data) =>
  transaction(() => {
    statement("DELETE FROM projects").run();
    statement("DELETE FROM categories").run();
    data.categories.forEach((category) =>
      statement(INSERT_CATEGORY).run(categoryParams(category)),
    );
    data.projects.forEach((project, i) =>
      statement(INSERT_PROJECT).run(projectParams(project, i + 1)),
    );
    data.features.forEach((feature) =>
      statement(INSERT_FEATURE).run(featureParams(feature)),
    );
    data.changelogs.forEach((log) =>
      statement(INSERT_CHANGELOG).run(changelogParams(log)),
    );
  });

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: npm run seed:demo -- [--count 50] [--force]");
    console.log(
      "Fills the database with demo projects, feature lists, changelogs and screenshots.",
    );
    console.log(
      "--force replaces the projects and categories already in the database.",
    );
    return;
  }

  dotenv.config({ quiet: true });
  const { dbPath, screenshotsDir } = resolvePaths(process.env);
  connect(dbPath);
  const { n: projectCount } = statement(
    "SELECT COUNT(*) AS n FROM projects",
  ).get();
  const { n: categoryCount } = statement(
    "SELECT COUNT(*) AS n FROM categories",
  ).get();
  if (projectCount + categoryCount > 0 && !args.force) {
    closeDb();
    console.error(
      `The database at ${dbPath} already has ${projectCount} projects and ${categoryCount} categories. ` +
        "Run again with --force to replace them with demo data.",
    );
    process.exitCode = 1;
    return;
  }

  const picker = createPicker(randomSource(RANDOM_SEED));
  const { data, screenshots } = buildDemo(args.count, picker);

  const removed = removeOldDemoScreenshots(screenshotsDir);
  fs.mkdirSync(screenshotsDir, { recursive: true });
  for (const shot of screenshots) {
    fs.writeFileSync(
      path.join(screenshotsDir, shot.file),
      demoPng(SCREENSHOT_WIDTH, SCREENSHOT_HEIGHT, shot.from, shot.to),
    );
  }

  writeDemo(data);
  closeDb();

  const published = new Set(
    [...data.features, ...data.changelogs].map((item) => item.projectId),
  ).size;
  console.log(`Wrote ${data.projects.length} demo projects to ${dbPath}`);
  console.log(
    `  ${published} shown on the public site, ${data.projects.length - published} only in the admin panel`,
  );
  console.log(
    `  ${data.features.length} feature lists, ${data.changelogs.length} changelog entries`,
  );
  console.log(
    `  ${screenshots.length} screenshots in ${screenshotsDir}${removed ? ` (${removed} old demo files removed)` : ""}`,
  );
};

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, buildDemo };
