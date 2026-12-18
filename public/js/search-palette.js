(() => {
  const STORAGE_KEY = "projecthub.recentSearches";
  const MAX_RECENT = 5;
  const TYPING_PAUSE = 150;
  const UNAVAILABLE = "Search is not available right now";

  const readRecent = () => {
    try {
      const list = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
      if (!Array.isArray(list)) return [];
      return list
        .filter((q) => typeof q === "string" && q.trim() !== "")
        .slice(0, MAX_RECENT);
    } catch {
      return [];
    }
  };

  const writeRecent = (list) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {}
  };

  const recent = {
    load: readRecent,
    save(q) {
      const query = String(q || "").trim();
      if (!query) return;
      const lower = query.toLowerCase();
      writeRecent(
        [
          query,
          ...readRecent().filter((item) => item.toLowerCase() !== lower),
        ].slice(0, MAX_RECENT),
      );
    },
    remove(q) {
      writeRecent(readRecent().filter((item) => item !== q));
    },
    clear() {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {}
    },
  };

  const dialog = document.getElementById("search-palette");
  const input = document.getElementById("search-input");
  const results = document.getElementById("search-results");
  if (!dialog || !input || !results || typeof dialog.showModal !== "function")
    return;

  const recentBox = dialog.querySelector("[data-search-recent]");
  const recentList = dialog.querySelector("[data-search-recent] ul");
  const clearButton = dialog.querySelector("[data-search-clear]");
  const hint = dialog.querySelector("[data-search-hint]");
  const status = dialog.querySelector("[data-search-status]");
  const message = dialog.querySelector("[data-search-message]");
  const closeButton = dialog.querySelector("[data-search-close]");
  const randomButton = dialog.querySelector("[data-search-random]");
  const { jsonUrl, termUrl, searchUrl } = dialog.dataset;

  let opener = null;
  let timer = null;
  let requestId = 0;
  let options = [];
  let active = -1;
  let shownQuery = null;

  const isPlainClick = (e) =>
    !e.button && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
  const seeAllUrl = (q) =>
    `${searchUrl.replace(/\/+$/, "")}/${encodeURIComponent(q)}`;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const icon = (className) => {
    const node = el("i", className);
    node.setAttribute("aria-hidden", "true");
    return node;
  };

  const setStatus = (text) => {
    if (status) status.textContent = text;
  };

  const setMessage = (nodes) => {
    if (!message) return;
    message.replaceChildren(...nodes);
    message.hidden = nodes.length === 0;
  };

  const resetResults = () => {
    results.replaceChildren();
    options = [];
    active = -1;
    shownQuery = null;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  };

  const hideIdle = () => {
    if (recentBox) recentBox.hidden = true;
    if (hint) hint.hidden = true;
  };

  const renderRecent = () => {
    const list = recent.load();
    if (recentList) {
      recentList.replaceChildren(
        ...list.map((q) => {
          const item = el("li", "search-recent-item");
          const pick = el("button", "search-recent-btn");
          pick.setAttribute("type", "button");
          pick.append(
            icon("fa-solid fa-clock-rotate-left search-recent-icon"),
            el("span", "search-recent-text", q),
          );
          pick.addEventListener("click", () => {
            input.value = q;
            input.focus();
            runSearch(q);
          });
          const remove = el("button", "search-recent-remove");
          remove.setAttribute("type", "button");
          remove.setAttribute("aria-label", `Remove ${q}`);
          remove.append(icon("fa-solid fa-xmark"));
          remove.addEventListener("click", () => {
            recent.remove(q);
            showIdle();
            input.focus();
          });
          item.append(pick, remove);
          return item;
        }),
      );
    }
    return list.length > 0;
  };

  const showIdle = () => {
    clearTimeout(timer);
    requestId += 1;
    resetResults();
    setMessage([]);
    setStatus("");
    const hasRecent = renderRecent();
    if (recentBox) recentBox.hidden = !hasRecent;
    if (hint) hint.hidden = hasRecent;
  };

  const showProblem = (text) => {
    resetResults();
    hideIdle();
    setMessage([el("p", null, text)]);
    setStatus(text);
  };

  const highlight = (index) => {
    active = index;
    options.forEach((option, i) =>
      option.setAttribute("aria-selected", i === index ? "true" : "false"),
    );
    const option = options[index];
    if (!option) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    input.setAttribute("aria-activedescendant", option.id);
    if (typeof option.scrollIntoView === "function")
      option.scrollIntoView({ block: "nearest" });
  };

  const openResult = (url, q) => {
    recent.save(q);
    close();
    window.location.href = url;
  };

  const makeOption = (url, className, q) => {
    const option = el("a", className);
    option.href = url;
    option.id = `search-opt-${options.length}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.setAttribute("tabindex", "-1");
    option.addEventListener("mousemove", () => {
      const index = options.indexOf(option);
      if (index !== active) highlight(index);
    });
    option.addEventListener("click", (e) => {
      if (!isPlainClick(e)) {
        recent.save(q);
        return;
      }
      e.preventDefault();
      openResult(url, q);
    });
    options.push(option);
    return option;
  };

  const makeGroup = (key, title) => {
    const group = el("div", "search-group");
    group.setAttribute("role", "group");
    group.setAttribute("aria-labelledby", `search-group-${key}`);
    const heading = el("div", "search-heading search-group-title", title);
    heading.id = `search-group-${key}`;
    heading.setAttribute("role", "presentation");
    group.append(heading);
    return group;
  };

  const projectOption = (project, q) => {
    const option = makeOption(project.url, "search-option", q);
    option.append(el("span", "search-option-name", project.name));
    if (project.featured) {
      const badge = el("span", "badge-featured");
      badge.append(icon("fa-solid fa-thumbtack text-[10px]"), " Featured");
      option.append(badge);
    }
    if (project.category) {
      const label = el("span", "search-label");
      if (project.category.colorClass)
        label.classList.add(
          ...String(project.category.colorClass).split(/\s+/).filter(Boolean),
        );
      if (project.category.iconClass)
        label.append(icon(project.category.iconClass));
      label.append(el("span", "search-label-text", project.category.name));
      option.append(label);
    }
    return option;
  };

  const categoryOption = (category, q) => {
    const option = makeOption(category.url, "search-option", q);
    const tile = el("span", "search-cat-icon");
    if (category.colorClass)
      tile.classList.add(
        ...String(category.colorClass).split(/\s+/).filter(Boolean),
      );
    tile.setAttribute("aria-hidden", "true");
    if (category.iconClass) tile.append(icon(category.iconClass));
    const count = Number(category.count) || 0;
    option.append(
      tile,
      el("span", "search-option-name", category.name),
      el(
        "span",
        "search-count",
        `${count} ${count === 1 ? "project" : "projects"}`,
      ),
    );
    return option;
  };

  const render = (q, data) => {
    const projects = Array.isArray(data && data.projects) ? data.projects : [];
    const categories = Array.isArray(data && data.categories)
      ? data.categories
      : [];
    resetResults();
    hideIdle();
    shownQuery = q;
    const total = projects.length + categories.length;
    if (total === 0) {
      const text = `No projects or categories match '${q}'`;
      const link = el("a", "search-message-link", "See all results");
      link.href = seeAllUrl(q);
      link.addEventListener("click", () => recent.save(q));
      setMessage([el("p", null, text), link]);
      setStatus(text);
      return;
    }
    setMessage([]);
    if (projects.length > 0) {
      const group = makeGroup("projects", "Projects");
      projects.forEach((project) => group.append(projectOption(project, q)));
      results.append(group);
    }
    if (categories.length > 0) {
      const group = makeGroup("categories", "Categories");
      categories.forEach((category) =>
        group.append(categoryOption(category, q)),
      );
      results.append(group);
    }
    results.append(makeOption(seeAllUrl(q), "search-option search-see-all", q));
    options[options.length - 1].textContent = "See all results";
    input.setAttribute("aria-expanded", "true");
    setStatus(`${total} ${total === 1 ? "result" : "results"}`);
  };

  const getJson = async (url) => {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  };

  const runSearch = async (q) => {
    clearTimeout(timer);
    const id = ++requestId;
    let data;
    try {
      data = await getJson(`${jsonUrl}?q=${encodeURIComponent(q)}`);
    } catch {
      if (id === requestId) showProblem(UNAVAILABLE);
      return;
    }
    if (id === requestId) render(q, data);
  };

  const randomSearch = async () => {
    const id = ++requestId;
    clearTimeout(timer);
    let data;
    try {
      data = await getJson(termUrl);
    } catch {
      if (id === requestId) showProblem(UNAVAILABLE);
      return;
    }
    if (id !== requestId) return;
    if (!data || typeof data.term !== "string" || data.term === "") {
      if (randomButton) randomButton.hidden = true;
      input.focus();
      return;
    }
    input.value = data.term;
    input.focus();
    runSearch(data.term);
  };

  const open = (from) => {
    if (dialog.open) {
      input.focus();
      return;
    }
    opener = from || document.activeElement;
    input.value = "";
    showIdle();
    dialog.showModal();
    input.focus();
  };

  const close = () => {
    if (dialog.open) dialog.close();
  };

  dialog.addEventListener("close", () => {
    clearTimeout(timer);
    requestId += 1;
    const target = opener;
    opener = null;
    if (target && typeof target.focus === "function") target.focus();
  });

  window.addEventListener("pagehide", close);

  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });

  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) close();
  });

  if (closeButton) closeButton.addEventListener("click", close);

  if (clearButton) {
    clearButton.addEventListener("click", () => {
      recent.clear();
      showIdle();
      input.focus();
    });
  }

  if (randomButton) randomButton.addEventListener("click", randomSearch);

  input.addEventListener("input", () => {
    requestId += 1;
    const q = input.value.trim();
    if (!q) {
      showIdle();
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => runSearch(q), TYPING_PAUSE);
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (e.isComposing) return;
      e.preventDefault();
      close();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (options.length === 0) return;
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const start = active < 0 && step < 0 ? options.length : active;
      highlight((start + step + options.length) % options.length);
      return;
    }
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    if (shownQuery === q && options.length > 0) {
      openResult(options[active >= 0 ? active : 0].href, q);
      return;
    }
    openResult(seeAllUrl(q), q);
  });

  document.querySelectorAll("[data-search-open]").forEach((trigger) => {
    trigger.addEventListener("click", (e) => {
      if (!isPlainClick(e)) return;
      e.preventDefault();
      open(trigger);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (
      !(e.ctrlKey || e.metaKey) ||
      typeof e.key !== "string" ||
      e.key.toLowerCase() !== "k"
    )
      return;
    e.preventDefault();
    open();
  });

  const nav = window.navigator || {};
  const platform =
    (nav.userAgentData && nav.userAgentData.platform) || nav.platform || "";
  const key = document.querySelector("[data-search-key]");
  if (key && /mac/i.test(platform)) key.textContent = "⌘K";

  window.searchPalette = { open: () => open(), close, recent };
})();
