const NOT_FOUND_TITLE = "404 - Page Not Found";
const NOT_FOUND_MESSAGE = "The page you are looking for does not exist.";

const renderNotFound = (
  res,
  { title = NOT_FOUND_TITLE, message = NOT_FOUND_MESSAGE } = {},
) => res.status(404).render("public/404", { noindex: true, title, message });

module.exports = { renderNotFound };
