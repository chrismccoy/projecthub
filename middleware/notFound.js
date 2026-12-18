const { renderNotFound } = require("../utils/responses");

const notFoundHandler = (req, res) => renderNotFound(res);

module.exports = { notFoundHandler };
