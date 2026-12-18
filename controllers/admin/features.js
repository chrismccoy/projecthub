const featureService = require("../../services/featureService");
const { cleanupUploadedFiles } = require("../../utils/fileUtils");
const { orNotFound, isFormError } = require("../../utils/httpError");
const { adminPaths } = require("../../utils/adminPaths");
const { screenshotsUrl, videosUrl } = require("../../utils/paths");
const { UPLOAD_LIMITS } = require("../../middleware/upload");

const asStringArray = (value) =>
  (Array.isArray(value) ? value : value === undefined ? [] : [value]).filter(
    (v) => typeof v === "string",
  );

const featureInput = (body, files) => {
  const video = files?.newVideo?.[0];
  return {
    featureId: body.featureId,
    title: body.title,
    content: body.content,
    projectLink: body.projectLink,
    purchaseLink: body.purchaseLink,
    videoOption: body.videoOption,
    videoUrl: body.videoEmbedUrl,
    keptVideo: body.existingVideoPath,
    keptScreenshots: asStringArray(body.existingScreenshots),
    uploadedVideo: video ? `${videosUrl}${video.filename}` : null,
    uploadedScreenshots: (files?.newScreenshots || []).map(
      (file) => `${screenshotsUrl}${file.filename}`,
    ),
  };
};

const showFeatureManager = (req, res) => {
  const pageData = orNotFound(
    featureService.getFeatureManagerData(req.params.id),
    "Project not found.",
  );
  res.render("admin/manage-project-features", {
    ...pageData,
    uploadLimits: UPLOAD_LIMITS,
    error: null,
  });
};

const showEditFeatureForm = (req, res) => {
  const pageData = orNotFound(
    featureService.getEditFeatureFormData(req.params.id),
    "Feature not found.",
  );
  res.render("admin/edit-feature", {
    ...pageData,
    uploadLimits: UPLOAD_LIMITS,
    error: null,
  });
};

const handleSaveFeature = async (req, res) => {
  const feature = await featureService.saveFeature(
    req.params.id,
    featureInput(req.body ?? {}, req.files),
  );
  res.redirect(adminPaths.features(feature.projectId));
};

const renderFeatureFormError = (req, res, error) => {
  const projectId = req.params.id;
  const { featureId } = req.body ?? {};

  if (typeof featureId === "string" && featureId) {
    const editPage = featureService.getEditFeatureFormData(featureId);
    if (editPage && editPage.feature.projectId === projectId) {
      return res.status(error.statusCode).render("admin/edit-feature", {
        ...editPage,
        uploadLimits: UPLOAD_LIMITS,
        error: error.message,
      });
    }
  }

  const managerPage = orNotFound(
    featureService.getFeatureManagerData(projectId),
    "Project not found.",
  );
  res.status(error.statusCode).render("admin/manage-project-features", {
    ...managerPage,
    uploadLimits: UPLOAD_LIMITS,
    error: error.message,
  });
};

const handleFeatureFormError = async (error, req, res, next) => {
  await cleanupUploadedFiles(req.files);
  if (!isFormError(error)) return next(error);
  renderFeatureFormError(req, res, error);
};

const handleDeleteFeature = async (req, res) => {
  const feature = await featureService.deleteFeature(req.params.id);
  res.redirect(adminPaths.features(feature.projectId));
};

module.exports = {
  showFeatureManager,
  showEditFeatureForm,
  handleSaveFeature,
  handleFeatureFormError,
  handleDeleteFeature,
};
