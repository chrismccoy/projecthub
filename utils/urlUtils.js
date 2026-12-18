const { videosUrl } = require("./paths");

const YOUTUBE_ID = /^[\w-]{11}$/;
const VIMEO_ID = /^\d+$/;

const parseHttpUrl = (value) => {
  if (typeof value !== "string" || !value) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(value)
    ? value
    : `https://${value}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  return url.protocol === "http:" || url.protocol === "https:" ? url : null;
};

const isLocalVideoFile = (url) =>
  typeof url === "string" && url.startsWith(videosUrl);

const isEmbedUrl = (url) => {
  if (typeof url !== "string") return false;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parsed.hostname === "www.youtube.com") {
    return (
      parts.length === 2 && parts[0] === "embed" && YOUTUBE_ID.test(parts[1])
    );
  }
  if (parsed.hostname === "player.vimeo.com") {
    return (
      parts.length === 2 && parts[0] === "video" && VIMEO_ID.test(parts[1])
    );
  }
  return false;
};

const convertToEmbedUrl = (input) => {
  const url = parseHttpUrl(typeof input === "string" ? input.trim() : input);
  if (!url) return null;

  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
  const parts = url.pathname.split("/").filter(Boolean);

  let youtubeId = null;
  if (host === "youtu.be") {
    youtubeId = parts[0];
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (parts[0] === "watch") youtubeId = url.searchParams.get("v");
    else if (["embed", "v", "shorts", "live"].includes(parts[0]))
      youtubeId = parts[1];
  }
  if (youtubeId && YOUTUBE_ID.test(youtubeId)) {
    return `https://www.youtube.com/embed/${youtubeId}`;
  }

  let vimeoId = null;
  if (host === "vimeo.com") vimeoId = parts[0];
  else if (host === "player.vimeo.com" && parts[0] === "video")
    vimeoId = parts[1];
  if (vimeoId && VIMEO_ID.test(vimeoId)) {
    return `https://player.vimeo.com/video/${vimeoId}`;
  }

  return null;
};

const normalizeHttpUrl = (input) => {
  if (input === undefined || input === null) return null;
  if (typeof input !== "string") return undefined;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const url = parseHttpUrl(trimmed);
  return url ? url.href : undefined;
};

module.exports = {
  isLocalVideoFile,
  isEmbedUrl,
  convertToEmbedUrl,
  normalizeHttpUrl,
};
