const path = require("path");

const rootDir = path.join(__dirname, "..");

const uploadsUrl = "/uploads";
const screenshotsUrl = `${uploadsUrl}/screenshots/`;
const videosUrl = `${uploadsUrl}/videos/`;

const resolvePaths = (env = {}) => {
  const dbPath = path.resolve(
    rootDir,
    env.DB_PATH || path.join("db", "projecthub.sqlite"),
  );
  const uploadsDir = path.resolve(
    rootDir,
    env.UPLOADS_DIR || path.join("public", "uploads"),
  );
  return {
    dbPath,
    uploadsDir,
    screenshotsDir: path.join(uploadsDir, "screenshots"),
    videosDir: path.join(uploadsDir, "videos"),
  };
};

let uploadDirs = null;

const configureUploads = ({ uploadsDir, screenshotsDir, videosDir }) => {
  uploadDirs = { uploadsDir, screenshotsDir, videosDir };
};

const uploadPaths = () => {
  if (!uploadDirs)
    throw new Error(
      "Upload folders are not configured. Call configureUploads first.",
    );
  return uploadDirs;
};

module.exports = {
  resolvePaths,
  configureUploads,
  uploadPaths,
  uploadsUrl,
  screenshotsUrl,
  videosUrl,
};
