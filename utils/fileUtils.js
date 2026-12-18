const fs = require("fs/promises");
const path = require("path");
const { uploadPaths } = require("./paths");
const { isLocalVideoFile } = require("./urlUtils");

const IMAGE_TYPES = Object.freeze({
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
});

const VIDEO_TYPES = Object.freeze({
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/ogg": ".ogv",
});

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const startsWith = (buffer, bytes, offset = 0) =>
  buffer.length >= offset + bytes.length &&
  bytes.every((byte, i) => buffer[offset + i] === byte);

const hasValidSignature = async (filePath, mimetype) => {
  const handle = await fs.open(filePath, "r");
  let header;
  try {
    const buffer = Buffer.alloc(16);
    const { bytesRead } = await handle.read(buffer, 0, 16, 0);
    header = buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }

  const ascii = (text) => [...Buffer.from(text, "ascii")];
  switch (mimetype) {
    case "image/png":
      return startsWith(header, PNG_SIGNATURE);
    case "image/jpeg":
      return startsWith(header, [0xff, 0xd8, 0xff]);
    case "image/gif":
      return (
        startsWith(header, ascii("GIF87a")) ||
        startsWith(header, ascii("GIF89a"))
      );
    case "image/webp":
      return (
        startsWith(header, ascii("RIFF")) &&
        startsWith(header, ascii("WEBP"), 8)
      );
    case "video/mp4":
      return startsWith(header, ascii("ftyp"), 4);
    case "video/webm":
      return startsWith(header, [0x1a, 0x45, 0xdf, 0xa3]);
    case "video/ogg":
      return startsWith(header, ascii("OggS"));
    default:
      return false;
  }
};

const unlinkIfPresent = async (filePath) => {
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
};

const deleteFromDir = async (dir, filePath) => {
  if (typeof filePath !== "string") return;
  const filename = path.basename(filePath);
  if (!filename || filename === "." || filename === "..") return;

  const fullPath = path.join(dir, filename);
  if (path.dirname(fullPath) !== dir) return;

  await unlinkIfPresent(fullPath);
};

const deleteMediaQuietly = async ({ screenshots = [], videos = [] }) => {
  const { screenshotsDir, videosDir } = uploadPaths();
  const results = await Promise.allSettled([
    ...screenshots.map((filePath) => deleteFromDir(screenshotsDir, filePath)),
    ...videos.map((filePath) => deleteFromDir(videosDir, filePath)),
  ]);
  results
    .filter((r) => r.status === "rejected")
    .forEach((r) =>
      console.error("Leftover media file could not be deleted:", r.reason),
    );
};

const featureMedia = (features) => ({
  screenshots: features.flatMap((feature) => feature.screenshots || []),
  videos: features.map((feature) => feature.videoUrl).filter(isLocalVideoFile),
});

const cleanupUploadedFiles = async (files) => {
  if (!files) return;

  const saved = [...(files.newScreenshots || []), ...(files.newVideo || [])];
  await Promise.all(
    saved.map((file) =>
      unlinkIfPresent(file.path).catch((err) => {
        console.error("Failed to delete uploaded file:", file.path, err);
      }),
    ),
  );
};

module.exports = {
  PNG_SIGNATURE,
  IMAGE_TYPES,
  VIDEO_TYPES,
  hasValidSignature,
  unlinkIfPresent,
  deleteMediaQuietly,
  featureMedia,
  cleanupUploadedFiles,
};
