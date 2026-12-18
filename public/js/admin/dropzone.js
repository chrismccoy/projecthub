const toFileList = (files) => {
  const transfer = new DataTransfer();
  files.forEach((file) => transfer.items.add(file));
  return transfer.files;
};

const setupDropzone = ({ dropzone, input, preview, kind, multiple }) => {
  const prefix = `${kind}/`;
  let selected = [];

  const render = () => {
    preview.querySelectorAll("[data-object-url]").forEach((element) => {
      URL.revokeObjectURL(element.dataset.objectUrl);
    });
    preview.replaceChildren();

    selected.forEach((file, index) => {
      const objectUrl = URL.createObjectURL(file);
      const item = document.createElement("div");
      item.classList.add("file-item");

      const media = document.createElement(kind === "image" ? "img" : "video");
      media.src = objectUrl;
      media.dataset.objectUrl = objectUrl;
      if (kind === "image") media.alt = file.name;
      else media.controls = true;

      const name = document.createElement("span");
      name.className = "file-name";
      name.textContent = file.name;

      const remove = document.createElement("button");
      remove.type = "button";
      remove.classList.add("remove-file");
      remove.dataset.index = String(index);
      remove.textContent = "×";

      item.append(media, name, remove);
      preview.appendChild(item);
    });
  };

  const add = (fileList) => {
    let incoming = Array.from(fileList);
    if (!multiple && incoming.length > 1) {
      alert(`Only one ${kind} file can be uploaded. Taking the first one.`);
      incoming = incoming.slice(0, 1);
    }
    const accepted = incoming.filter((file) => {
      if (file.type.startsWith(prefix)) return true;
      alert(
        `File "${file.name}" is not a valid ${kind} and will not be uploaded.`,
      );
      return false;
    });
    selected = multiple ? [...selected, ...accepted] : accepted;
    render();
  };

  const clear = () => {
    selected = [];
    input.value = "";
    render();
  };

  dropzone.addEventListener("click", () => input.click());
  dropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropzone.classList.add("hover");
  });
  dropzone.addEventListener("dragleave", () =>
    dropzone.classList.remove("hover"),
  );
  dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    dropzone.classList.remove("hover");
    add(event.dataTransfer.files);
  });
  input.addEventListener("change", (event) => add(event.target.files));

  preview.addEventListener("click", (event) => {
    if (!event.target.classList.contains("remove-file")) return;
    selected.splice(Number(event.target.dataset.index), 1);
    if (!multiple) input.value = "";
    render();
  });

  return { clear, applyToInput: () => (input.files = toFileList(selected)) };
};
