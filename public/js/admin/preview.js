(() => {
  const EMPTY_PREVIEW_TEXT = "Nothing to preview";
  const PREVIEW_ERROR_TEXT = "The preview could not be loaded.";

  const initMarkdownField = (field) => {
    const textarea = field.querySelector('[data-role="content"]');
    const preview = field.querySelector('[data-role="markdown-preview"]');
    const writeButton = field.querySelector('[data-action="show-write"]');
    const previewButton = field.querySelector('[data-action="show-preview"]');
    const form = field.closest("form");
    if (!textarea || !preview || !writeButton || !previewButton || !form)
      return;

    let latest = 0;

    const setView = (previewing) => {
      textarea.classList.toggle("hidden", previewing);
      preview.classList.toggle("hidden", !previewing);
      writeButton.setAttribute("aria-pressed", String(!previewing));
      previewButton.setAttribute("aria-pressed", String(previewing));
    };

    const showMessage = (text) => {
      preview.textContent = text;
    };

    const showPreview = async () => {
      const request = ++latest;
      setView(true);
      const content = textarea.value;
      if (!content.trim()) {
        showMessage(EMPTY_PREVIEW_TEXT);
        return;
      }
      showMessage("Loading preview...");
      const token = form.querySelector('input[name="_csrf"]');
      try {
        const response = await fetch(field.dataset.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "application/json",
          },
          body: new URLSearchParams({
            _csrf: token ? token.value : "",
            content,
          }).toString(),
        });
        if (!response.ok) throw new Error("Preview request failed");
        const data = await response.json();
        if (request !== latest) return;
        preview.innerHTML = data.html;
      } catch {
        if (request !== latest) return;
        showMessage(PREVIEW_ERROR_TEXT);
      }
    };

    writeButton.addEventListener("click", () => {
      latest++;
      setView(false);
    });
    previewButton.addEventListener("click", showPreview);
  };

  document.addEventListener("DOMContentLoaded", () => {
    document
      .querySelectorAll('[data-role="markdown-field"]')
      .forEach(initMarkdownField);
  });
})();
