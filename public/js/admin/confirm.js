document.addEventListener("click", (event) => {
  const button = event.target.closest(
    '[data-action="ask-delete"], [data-action="cancel-delete"]',
  );
  if (!button) return;
  const actions = button.closest(
    ".default-actions, .confirm-actions",
  )?.parentElement;
  if (!actions) return;
  const asking = button.dataset.action === "ask-delete";
  actions.querySelector(".default-actions")?.classList.toggle("hidden", asking);
  actions
    .querySelector(".confirm-actions")
    ?.classList.toggle("hidden", !asking);
});
