const multer = require("multer");
const { v4: uuidv4 } = require("uuid");
const {
  IMAGE_TYPES,
  VIDEO_TYPES,
  hasValidSignature,
  cleanupUploadedFiles,
} = require("../utils/fileUtils");
const { uploadPaths } = require("../utils/paths");
const { isValidCsrfToken } = require("./csrf");
const { invalidCsrfError } = require("../utils/csrf");
const { createHttpError } = require("../utils/httpError");

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_SCREENSHOTS = 10;
const MAX_VIDEOS = 1;
const MAX_FIELDS = 50;
const MAX_FIELD_BYTES = 1024 * 1024;
const UPLOAD_LIMITS = Object.freeze({
  screenshots: MAX_SCREENSHOTS,
  fileMegabytes: MAX_FILE_BYTES / (1024 * 1024),
});

const FIELDS = {
  newScreenshots: {
    types: IMAGE_TYPES,
    folder: "screenshotsDir",
    maxCount: MAX_SCREENSHOTS,
    wrongType: "Screenshots must be PNG, JPEG, GIF or WebP images.",
  },
  newVideo: {
    types: VIDEO_TYPES,
    folder: "videosDir",
    maxCount: MAX_VIDEOS,
    wrongType: "Videos must be MP4, WebM or Ogg files.",
  },
};

const featureUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) =>
      cb(null, uploadPaths()[FIELDS[file.fieldname].folder]),
    filename: (req, file, cb) =>
      cb(null, `${uuidv4()}${FIELDS[file.fieldname].types[file.mimetype]}`),
  }),
  fileFilter: (req, file, cb) => {
    const field = FIELDS[file.fieldname];
    if (!field) return cb(new Error("Invalid field name for upload"), false);
    if (!Object.hasOwn(field.types, file.mimetype))
      return cb(new Error(field.wrongType), false);
    cb(null, true);
  },
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: MAX_SCREENSHOTS + MAX_VIDEOS,
    fields: MAX_FIELDS,
    fieldSize: MAX_FIELD_BYTES,
  },
}).fields(
  Object.entries(FIELDS).map(([name, { maxCount }]) => ({ name, maxCount })),
);

const parseUpload = (req, res) =>
  new Promise((resolve) => {
    featureUpload(req, res, (err) => resolve(err || null));
  });

const uploadedFiles = (files) =>
  Object.keys(FIELDS).flatMap((name) => files?.[name] || []);

const verifySignatures = async (files) => {
  for (const file of uploadedFiles(files)) {
    if (!(await hasValidSignature(file.path, file.mimetype))) {
      throw createHttpError(
        400,
        `"${file.originalname}" is not a valid ${file.mimetype} file.`,
      );
    }
  }
};

const withFeatureUpload = async (req, res, next) => {
  const uploadError = await parseUpload(req, res);
  try {
    if (!isValidCsrfToken(req)) throw invalidCsrfError();
    if (uploadError) {
      console.error("Multer Upload Error:", uploadError);
      throw createHttpError(
        400,
        uploadError.message ||
          "File upload failed. Please check file types and sizes.",
      );
    }
    await verifySignatures(req.files);
  } catch (error) {
    await cleanupUploadedFiles(req.files);
    return next(error);
  }
  next();
};

module.exports = { withFeatureUpload, UPLOAD_LIMITS };
