const express = require("express");
const router = express.Router();
const noStore = require("../middleware/noStore");
const pages = require("../controllers/public/pages");
const search = require("../controllers/public/search");

router.get(
  ["/", "/page/:page", "/category/:category", "/category/:category/page/:page"],
  pages.showHomePage,
);

router.get("/categories", pages.showCategoriesPage);

router.get(["/featured", "/featured/page/:page"], pages.showFeaturedPage);

router.get(
  "/updates{/category/:category}{/type/:type}{/page/:page}",
  pages.showUpdatesPage,
);

router.get("/search.json", noStore, search.searchJson);
router.get("/random/term", noStore, search.randomSearchTerm);
router.get("/search{/:term}", search.showSearchPage);
router.get("/random", noStore, search.randomProject);

router.get("/project/:slug", pages.showProjectPage);

module.exports = router;
