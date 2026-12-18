const { v4: uuidv4 } = require("uuid");
const { statement, transaction } = require("../database/connection");
const {
  toFeature,
  featureParams,
  INSERT_FEATURE,
} = require("../database/mappers");
const { createHttpError } = require("../utils/httpError");
const { deleteMediaQuietly, featureMedia } = require("../utils/fileUtils");
const {
  isLocalVideoFile,
  isEmbedUrl,
  convertToEmbedUrl,
  normalizeHttpUrl,
} = require("../utils/urlUtils");
const { requiredText } = require("../utils/validate");
const projectService = require("./projectService");

const videoOptionFor = (feature) => {
  if (feature && isEmbedUrl(feature.videoUrl)) return "embed";
  if (feature && isLocalVideoFile(feature.videoUrl)) return "upload";
  return "none";
};

const fileNameOf = (url) => url.split("/").pop();

const featureFormFor = (feature) => {
  const keptVideo =
    feature && isLocalVideoFile(feature.videoUrl) ? feature.videoUrl : null;
  return {
    currentVideoOption: videoOptionFor(feature),
    keptVideo: keptVideo
      ? { url: keptVideo, name: fileNameOf(keptVideo) }
      : null,
    screenshotFiles: (feature?.screenshots || []).map((url) => ({
      url,
      name: fileNameOf(url),
    })),
  };
};

const getFeatureById = (id) =>
  toFeature(statement("SELECT * FROM features WHERE id = ?").get(id));

const getFeatureByProjectId = (projectId) =>
  toFeature(
    statement("SELECT * FROM features WHERE project_id = ?").get(projectId),
  );

const getFeatureManagerData = (projectId) => {
  const project = projectService.getProjectById(projectId);
  if (!project) return null;
  const feature = getFeatureByProjectId(projectId);
  return { project, feature, ...featureFormFor(feature) };
};

const getEditFeatureFormData = (featureId) => {
  const feature = getFeatureById(featureId);
  if (!feature) return null;
  const project = projectService.getProjectById(feature.projectId);
  return { project, feature, ...featureFormFor(feature) };
};

const stringsOf = (value) =>
  Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];

const parseEmbedUrl = (videoOption, videoUrl) => {
  if (
    videoOption !== "embed" ||
    typeof videoUrl !== "string" ||
    !videoUrl.trim()
  ) {
    return null;
  }
  const embedUrl = convertToEmbedUrl(videoUrl);
  if (!embedUrl)
    throw createHttpError(
      400,
      "Video link must be a YouTube or Vimeo video URL.",
    );
  return embedUrl;
};

const parseFeatureInput = (input) => {
  const body = input || {};
  const title = requiredText(body.title, "Feature title");

  const projectLink = normalizeHttpUrl(body.projectLink);
  const purchaseLink = normalizeHttpUrl(body.purchaseLink);
  if (projectLink === undefined || purchaseLink === undefined) {
    throw createHttpError(
      400,
      "Project and purchase links must be http(s) URLs.",
    );
  }

  return {
    featureId: body.featureId,
    title,
    content: typeof body.content === "string" ? body.content : "",
    projectLink,
    purchaseLink,
    videoOption: body.videoOption,
    embedUrl: parseEmbedUrl(body.videoOption, body.videoUrl),
    keptVideoPath: body.keptVideo,
    keptScreenshots: stringsOf(body.keptScreenshots),
    uploadedVideo:
      typeof body.uploadedVideo === "string" ? body.uploadedVideo : null,
    uploadedScreenshots: stringsOf(body.uploadedScreenshots),
  };
};

const findFeatureToSave = (projectId, featureId) => {
  projectService.assertProjectExists(projectId);
  if (typeof featureId === "string" && featureId) {
    const existing = getFeatureById(featureId);
    if (!existing || existing.projectId !== projectId) {
      throw createHttpError(404, "Feature not found for this project.");
    }
    return existing;
  }
  if (featureId !== undefined && featureId !== "") {
    throw createHttpError(400, "Invalid feature ID.");
  }
  if (getFeatureByProjectId(projectId)) {
    throw createHttpError(409, "This project already has a feature list.");
  }
  return null;
};

const resolveScreenshots = (stored, kept, added) => [
  ...new Set([...kept.filter((path) => stored.includes(path)), ...added]),
];

const resolveVideo = ({
  videoOption,
  embedUrl,
  uploadedVideo,
  keptVideoPath,
  existing,
}) => {
  if (embedUrl) return embedUrl;
  if (videoOption !== "upload") return null;
  if (uploadedVideo) return uploadedVideo;
  const keepsExisting =
    existing &&
    isLocalVideoFile(existing.videoUrl) &&
    keptVideoPath === existing.videoUrl;
  return keepsExisting ? existing.videoUrl : null;
};

const unusedMedia = (existing, saved, uploadedVideo) => {
  const videos = [];
  if (
    existing &&
    isLocalVideoFile(existing.videoUrl) &&
    existing.videoUrl !== saved.videoUrl
  ) {
    videos.push(existing.videoUrl);
  }
  if (uploadedVideo && saved.videoUrl !== uploadedVideo)
    videos.push(uploadedVideo);
  const screenshots = existing
    ? (existing.screenshots || []).filter(
        (path) => !saved.screenshots.includes(path),
      )
    : [];
  return { screenshots, videos };
};

const writeFeature = (existing, feature) => {
  if (!existing) {
    statement(INSERT_FEATURE).run(featureParams(feature));
    return;
  }
  statement(
    "UPDATE features SET title = @title, content = @content, screenshots = @screenshots, " +
      "video_url = @video_url, project_link = @project_link, purchase_link = @purchase_link " +
      "WHERE id = @id",
  ).run(featureParams(feature));
};

const saveFeature = async (projectId, input) => {
  const form = parseFeatureInput(input);

  const { feature, unused } = transaction(() => {
    const existing = findFeatureToSave(projectId, form.featureId);
    const saved = {
      id: existing ? existing.id : uuidv4(),
      projectId,
      title: form.title,
      content: form.content,
      screenshots: resolveScreenshots(
        existing ? existing.screenshots || [] : [],
        form.keptScreenshots,
        form.uploadedScreenshots,
      ),
      videoUrl: resolveVideo({ ...form, existing }),
      projectLink: form.projectLink,
      purchaseLink: form.purchaseLink,
    };
    writeFeature(existing, saved);
    return {
      feature: saved,
      unused: unusedMedia(existing, saved, form.uploadedVideo),
    };
  });

  await deleteMediaQuietly(unused);
  return feature;
};

const deleteFeature = async (featureId) => {
  const feature = transaction(() => {
    const found = getFeatureById(featureId);
    if (!found) throw createHttpError(404, "Feature not found.");
    statement("DELETE FROM features WHERE id = ?").run(featureId);
    return found;
  });
  await deleteMediaQuietly(featureMedia([feature]));
  return feature;
};

module.exports = {
  getFeatureById,
  getFeatureByProjectId,
  getFeatureManagerData,
  getEditFeatureFormData,
  featureFormFor,
  saveFeature,
  deleteFeature,
};
