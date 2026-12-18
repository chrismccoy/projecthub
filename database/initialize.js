const fs = require("fs/promises");
const { connect } = require("./connection");

const initializeDatabase = async ({ dbPath, screenshotsDir, videosDir }) => {
  await Promise.all(
    [screenshotsDir, videosDir].map((dir) =>
      fs.mkdir(dir, { recursive: true }),
    ),
  );
  const { n } = connect(dbPath)
    .prepare("SELECT COUNT(*) AS n FROM projects")
    .get();
  console.log(`Database ready at ${dbPath} (${n} projects).`);
};

module.exports = { initializeDatabase };
