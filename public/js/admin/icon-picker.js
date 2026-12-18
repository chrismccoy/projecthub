(() => {
  const grid = document.querySelector("[data-icon-picker]");
  if (!grid) return;
  const tiles = Array.from(
    grid.querySelectorAll(".icon-tile:not([data-keep])"),
  );
  const search = document.createElement("input");
  search.type = "search";
  search.className = "input mb-3";
  search.placeholder = "Search icons";
  search.setAttribute("aria-label", "Search icons");
  search.autocomplete = "off";
  const none = document.createElement("p");
  none.className = "help";
  none.setAttribute("role", "status");
  grid.before(search);
  grid.after(none);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });
  search.addEventListener("input", () => {
    const query = search.value.trim().toLowerCase();
    let shown = 0;
    tiles.forEach((tile) => {
      const match = !query || (tile.dataset.search || "").includes(query);
      tile.classList.toggle("hidden", !match);
      if (match) shown += 1;
    });
    none.textContent = shown > 0 ? "" : "No icons match your search.";
  });
})();
