const setupMarkdownLoader = (trigger, picker, textarea) => {
  if (!trigger || !picker || !textarea) return;
  trigger.addEventListener("click", () => picker.click());
  picker.addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (
      !file.name.toLowerCase().endsWith(".md") &&
      file.type !== "text/markdown"
    ) {
      alert("Please select a valid Markdown (.md) file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (loaded) => {
      textarea.value = loaded.target.result;
    };
    reader.readAsText(file);
  });
};

const initFeatureForm = (form) => {
  const part = (role) => form.querySelector(`[data-role="${role}"]`);
  const savedOption = form.getAttribute("data-video-option");
  const savedUrl = form.getAttribute("data-video-url");

  setupMarkdownLoader(part("md-trigger"), part("md-input"), part("content"));

  const existingScreenshots = part("existing-screenshots");
  if (existingScreenshots) {
    existingScreenshots.addEventListener("click", (event) => {
      if (event.target.classList.contains("remove-existing-file")) {
        event.target.closest(".existing-file-item")?.remove();
      }
    });
  }

  const dropzoneFor = (name, kind, multiple) => {
    const dropzone = part(`${name}-dropzone`);
    const input = part(`${name}-input`);
    const preview = part(`${name}-preview`);
    if (!dropzone || !input || !preview) return null;
    return setupDropzone({ dropzone, input, preview, kind, multiple });
  };
  const screenshots = dropzoneFor("screenshot", "image", true);
  const video = dropzoneFor("video", "video", false);

  const embedSection = part("embed-section");
  const embedInput = part("embed-input");
  const uploadSection = part("upload-section");
  const keptVideo = part("kept-video");
  const keptVideoInput = part("kept-video-input");

  const showVideoOption = () => {
    const chosen = form.querySelector(
      'input[name="videoOption"]:checked',
    )?.value;
    embedSection?.classList.toggle("hidden", chosen !== "embed");
    uploadSection?.classList.toggle("hidden", chosen !== "upload");
    if (embedInput)
      embedInput.value =
        chosen === "embed" && savedOption === "embed" ? savedUrl : "";
    video?.clear();

    const keepSaved = chosen === "upload" && savedOption === "upload";
    keptVideo?.classList.toggle("hidden", !keepSaved);
    if (keptVideoInput) keptVideoInput.disabled = !keepSaved;
  };
  form.querySelectorAll('input[name="videoOption"]').forEach((radio) => {
    radio.addEventListener("change", showVideoOption);
  });
  showVideoOption();

  form.addEventListener("submit", () => {
    screenshots?.applyToInput();
    video?.applyToInput();
  });
};

document.addEventListener("DOMContentLoaded", () => {
  document
    .querySelectorAll('[data-role="feature-form"]')
    .forEach(initFeatureForm);
});
