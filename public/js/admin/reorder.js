(() => {
  const LOAD_FAILED_TEXT = "Could not load the projects. Try again.";
  const HINT_TEXT =
    "Drag a project by its handle, or focus the handle and press Alt with the Up or Down arrow.";
  const SAVED_TEXT = "Order saved";
  const FAILED_TEXT =
    "Could not save the order. Reload the page and try again.";
  const EDGE_ZONE = 48;
  const SCROLL_STEP = 12;
  const SETTLE_MS = 150;
  const LIFT_SCALE = 1.02;
  const STATUS_DELAY_MS = 50;
  const MIN_SHIFT_PX = 0.5;

  const initReorderList = (list, { status, csrf, saveUrl }) => {
    const rowIds = () =>
      Array.from(list.children)
        .filter((row) => row.dataset.id !== undefined)
        .map((row) => row.dataset.id);

    let saved = rowIds();
    let saving = false;
    let pending = false;

    let statusTimer = null;
    const showStatus = (text) => {
      if (!status) return;
      clearTimeout(statusTimer);
      status.textContent = "";
      if (text) {
        statusTimer = setTimeout(() => {
          status.textContent = text;
        }, STATUS_DELAY_MS);
      }
    };

    const restore = (order) => {
      const rows = new Map(
        Array.from(list.children).map((row) => [row.dataset.id, row]),
      );
      order.forEach((id) => list.insertBefore(rows.get(id), null));
    };

    const post = async (order) => {
      try {
        const response = await fetch(saveUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "application/json",
          },
          body: new URLSearchParams({
            _csrf: csrf,
            order: order.join(","),
          }).toString(),
        });
        if (!response.ok) return false;
        const data = await response.json();
        return Boolean(data && data.ok === true);
      } catch {
        return false;
      }
    };

    let running = Promise.resolve();

    const save = () => {
      pending = true;
      if (saving) return running;
      saving = true;
      running = drain();
      return running;
    };

    const drain = async () => {
      while (pending) {
        pending = false;
        const order = rowIds();
        if (order.join(",") === saved.join(",")) continue;
        const ok = await post(order);
        if (ok) {
          saved = order;
          showStatus(SAVED_TEXT);
        } else {
          pending = false;
          if (active) {
            active.startOrder = saved;
            stopDrag(null, true);
          } else {
            finishSettle();
            restore(saved);
          }
          showStatus(FAILED_TEXT);
        }
      }
      saving = false;
    };

    const reducedMotion = () =>
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const flash = (row) => {
      row.classList.remove("reorder-flash");
      void row.offsetWidth;
      row.classList.add("reorder-flash");
    };

    const moveByKey = (row, handle, step) => {
      const rows = Array.from(list.children);
      const target = rows[rows.indexOf(row) + step];
      if (!target) return;
      list.insertBefore(
        row,
        step > 0 ? rows[rows.indexOf(target) + 1] || null : target,
      );
      flash(row);
      handle.focus();
      save();
    };

    const listTop = () => list.getBoundingClientRect().top + list.clientTop;

    const lift = (shift) => `translateY(${shift}px) scale(${LIFT_SCALE})`;

    const slide = (row, move) => {
      const items = Array.from(list.children).filter((child) => child !== row);
      if (reducedMotion()) {
        move();
        return;
      }
      const top = listTop();
      const first = new Map(
        items.map((item) => [item, item.getBoundingClientRect().top - top]),
      );
      move();
      const shifted = items.filter((item) => {
        const delta = first.get(item) - item.offsetTop;
        if (Math.abs(delta) < MIN_SHIFT_PX) return false;
        item.style.transition = "none";
        item.style.transform = `translateY(${delta}px)`;
        return true;
      });
      if (shifted.length === 0) return;
      list.getBoundingClientRect();
      shifted.forEach((item) => {
        item.style.transition = "";
        item.style.transform = "";
      });
    };

    const movePlaceholder = ({ row, placeholder }, before) => {
      const others = Array.from(list.children).filter((child) => child !== row);
      if ((others[others.indexOf(placeholder) + 1] || null) === before) return;
      slide(row, () => list.insertBefore(placeholder, before));
    };

    const follow = () => {
      const {
        row,
        placeholder,
        pointerY,
        startY,
        startTop,
        startOffset,
        height,
      } = active;
      const shift = pointerY - startY + startTop - listTop();
      row.style.transform = lift(shift);
      const centre = startOffset + shift + height / 2;
      const siblings = Array.from(list.children).filter(
        (child) => child !== row && child !== placeholder,
      );
      const before = siblings.find(
        (child) => child.offsetTop + child.offsetHeight / 2 > centre,
      );
      movePlaceholder(active, before || null);
    };

    const edgeStep = (pointerY) => {
      if (pointerY < EDGE_ZONE) return -SCROLL_STEP;
      if (pointerY > window.innerHeight - EDGE_ZONE) return SCROLL_STEP;
      return 0;
    };

    let active = null;
    let settling = null;

    const finishSettle = () => {
      if (settling) settling();
    };

    const tick = () => {
      if (!active) return;
      const step = edgeStep(active.pointerY);
      if (step !== 0) window.scrollBy(0, step);
      follow();
      active.frame = requestAnimationFrame(tick);
    };

    const onMove = (event) => {
      if (!active || event.pointerId !== active.pointerId) return;
      if (event.pointerType === "mouse" && event.buttons === 0) {
        stopDrag(null, true);
        return;
      }
      active.pointerY = event.clientY;
      if (active.frame === null) active.frame = requestAnimationFrame(tick);
    };
    const onUp = (event) => stopDrag(event, false);
    const onCancel = (event) => stopDrag(event, true);
    const onAbort = () => stopDrag(null, true);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") stopDrag(null, true);
    };
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      stopDrag(null, true);
    };
    const onTouchMove = (event) => {
      if (event.cancelable) event.preventDefault();
    };

    const settle = (drag, cancelled) => {
      const { row, placeholder, startOrder, startOffset } = drag;
      if (cancelled) {
        const id = row.dataset.id;
        const byId = new Map(
          Array.from(list.children)
            .filter((child) => child !== row)
            .map((child) => [child.dataset.id, child]),
        );
        const nextId = startOrder
          .slice(startOrder.indexOf(id) + 1)
          .find((other) => byId.has(other));
        movePlaceholder(drag, nextId ? byId.get(nextId) : null);
      }
      const done = () => {
        if (settling !== done) return;
        settling = null;
        list.insertBefore(row, placeholder);
        placeholder.remove();
        row.classList.remove("reorder-dragging", "reorder-settling");
        list.classList.remove("reorder-list-dragging");
        Array.from(list.children).forEach((child) => {
          child.style.transition = "";
          child.style.transform = "";
        });
        row.style.top = "";
        if (cancelled) restore(startOrder);
        else if (rowIds().join(",") !== startOrder.join(",")) save();
      };
      settling = done;
      if (reducedMotion()) {
        done();
        return;
      }
      row.classList.add("reorder-settling");
      row.style.transform = `translateY(${placeholder.offsetTop - startOffset}px) scale(1)`;
      setTimeout(done, SETTLE_MS);
    };

    const listen = (on) => {
      const method = on ? "addEventListener" : "removeEventListener";
      document[method]("pointermove", onMove);
      document[method]("pointerup", onUp);
      document[method]("pointercancel", onCancel);
      document[method]("keydown", onKey);
      document[method]("touchmove", onTouchMove, { passive: false });
      document[method]("visibilitychange", onVisibility);
      window[method]("blur", onAbort);
    };

    function stopDrag(event, cancelled) {
      if (!active) return;
      if (event && event.pointerId !== active.pointerId) return;
      if (!cancelled) follow();
      const drag = active;
      const { handle, pointerId, frame } = drag;
      active = null;
      if (frame !== null) cancelAnimationFrame(frame);
      listen(false);
      document.documentElement.classList.remove("reorder-grabbing");
      if (handle.releasePointerCapture) {
        try {
          handle.releasePointerCapture(pointerId);
        } catch {}
      }
      settle(drag, cancelled);
    }

    const startDrag = (row, handle, event) => {
      const startOffset = row.offsetTop;
      const height = row.offsetHeight;
      const placeholder = document.createElement("li");
      placeholder.className = "reorder-placeholder";
      placeholder.setAttribute("aria-hidden", "true");
      placeholder.style.height = `${height}px`;
      active = {
        row,
        handle,
        placeholder,
        startOrder: rowIds(),
        pointerId: event.pointerId,
        pointerY: event.clientY,
        startY: event.clientY,
        startTop: listTop(),
        startOffset,
        height,
        frame: null,
      };
      list.insertBefore(placeholder, row);
      row.style.top = `${startOffset}px`;
      row.style.transform = lift(0);
      list.classList.add("reorder-list-dragging");
      row.classList.add("reorder-dragging");
      document.documentElement.classList.add("reorder-grabbing");
    };

    Array.from(list.children).forEach((row) => {
      const handle = row.querySelector('[data-role="drag-handle"]');
      if (!handle) return;

      row.addEventListener("animationend", () =>
        row.classList.remove("reorder-flash"),
      );
      handle.addEventListener("pointerdown", (event) => {
        if (active) return;
        if (event.button !== undefined && event.button !== 0) return;
        finishSettle();
        startDrag(row, handle, event);
        if (handle.setPointerCapture) handle.setPointerCapture(event.pointerId);
        listen(true);
        event.preventDefault();
      });
      handle.addEventListener("keydown", (event) => {
        if (!event.altKey) return;
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        if (active) return;
        finishSettle();
        moveByKey(row, handle, event.key === "ArrowDown" ? 1 : -1);
      });
    });

    return {
      settled: () => {
        stopDrag(null, true);
        finishSettle();
        return running;
      },
    };
  };

  const buildRow = (project) => {
    const row = document.createElement("li");
    row.dataset.id = project.id;
    row.className = "reorder-row";
    const handle = document.createElement("button");
    handle.setAttribute("type", "button");
    handle.setAttribute("data-role", "drag-handle");
    handle.setAttribute("aria-label", `Move ${project.name}`);
    handle.className = "reorder-handle touch-none";
    const icon = document.createElement("i");
    icon.className = "fa-solid fa-grip-vertical";
    icon.setAttribute("aria-hidden", "true");
    handle.appendChild(icon);
    const name = document.createElement("span");
    name.setAttribute("data-role", "project-name");
    name.className = "reorder-name";
    name.textContent = project.name;
    row.append(handle, name);
    if (project.featured) {
      const badge = document.createElement("span");
      badge.className = "badge-featured";
      const pin = document.createElement("i");
      pin.className = "fa-solid fa-thumbtack text-[10px]";
      pin.setAttribute("aria-hidden", "true");
      badge.append(pin, " Featured");
      row.appendChild(badge);
    }
    if (project.category) {
      const chip = document.createElement("span");
      chip.className = "chip shrink-0";
      chip.textContent = project.category;
      row.appendChild(chip);
    }
    return row;
  };

  const initReorderMode = (root) => {
    const button = root.querySelector('[data-action="toggle-reorder"]');
    const label = root.querySelector('[data-role="reorder-label"]');
    const status = root.querySelector('[data-role="reorder-status"]');
    const panel = root.querySelector('[data-role="reorder-panel"]');
    const table = root.querySelector('[data-role="project-table"]');
    const footer = root.querySelector('[data-role="project-footer"]');
    if (!button || !label || !panel || !table) return;

    let reordering = false;
    let controller = null;

    const loadOrder = async () => {
      try {
        const response = await fetch(root.dataset.orderUrl, {
          headers: { Accept: "application/json" },
        });
        if (!response.ok) return null;
        const data = await response.json();
        return data && Array.isArray(data.projects) ? data.projects : null;
      } catch {
        return null;
      }
    };

    const start = async () => {
      button.disabled = true;
      if (status) status.textContent = "";
      const projects = await loadOrder();
      button.disabled = false;
      if (!projects) {
        if (status) status.textContent = LOAD_FAILED_TEXT;
        button.focus();
        return;
      }
      const hint = document.createElement("p");
      hint.className = "px-4 pt-3 text-sm text-slate-500";
      hint.textContent = HINT_TEXT;
      const list = document.createElement("ol");
      list.setAttribute("data-role", "reorder-list");
      list.className = "reorder-list mt-3";
      projects.forEach((project) => list.appendChild(buildRow(project)));
      panel.replaceChildren(hint, list);
      controller = initReorderList(list, {
        status,
        csrf: root.dataset.csrf || "",
        saveUrl: root.dataset.saveUrl,
      });
      table.hidden = true;
      if (footer) footer.hidden = true;
      panel.hidden = false;
      label.textContent = "Done";
      reordering = true;
      const first = list.querySelector('[data-role="drag-handle"]');
      if (first) first.focus();
    };

    const finish = async () => {
      button.disabled = true;
      await controller.settled();
      button.focus();
      window.location.reload();
    };

    button.hidden = false;
    button.addEventListener("click", () => {
      if (button.disabled) return;
      if (reordering) finish();
      else start();
    });
  };

  document.addEventListener("DOMContentLoaded", () => {
    document
      .querySelectorAll('[data-role="reorder-root"]')
      .forEach(initReorderMode);
  });
})();
