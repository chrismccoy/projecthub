(() => {
  const TOP_LINKS = [
    'header a[href^="/admin"]:not([target="_blank"])',
    'aside a[href^="/admin"]:not([target="_blank"])',
    'header a[href="/"]:not([target="_blank"])',
  ];
  const MAX_THRESHOLD = 600;
  window.backToTopLinks = TOP_LINKS;
  const button = document.querySelector(".back-to-top");
  if (!button) return;
  let queued = false;

  const update = () => {
    queued = false;
    button.classList.toggle(
      "is-visible",
      window.scrollY > Math.min(window.innerHeight, MAX_THRESHOLD),
    );
  };

  const schedule = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(update);
  };

  const focusTop = () => {
    for (const selector of TOP_LINKS) {
      const link = document.querySelector(selector);
      if (!link) continue;
      link.focus({ preventScroll: true });
      if (document.activeElement === link) return;
    }
  };

  button.hidden = false;
  window.addEventListener("scroll", schedule, { passive: true });
  button.addEventListener("click", () => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    focusTop();
  });
  update();
})();
