const { adminAllowList } = require("./adminAllowList");
const noStore = require("./noStore");
const { wantsJson } = require("../utils/wantsJson");

const refuseAdmin = (req, res) => {
  if (wantsJson(req)) return res.json({ error: "Forbidden" });
  return res.render("admin/forbidden");
};

const refuseEveryone = (req, res) => {
  res.status(403);
  return noStore(req, res, () => refuseAdmin(req, res));
};

const createAdminGuard = (adminAccess) =>
  adminAccess.problem
    ? refuseEveryone
    : adminAllowList(adminAccess.entries, { refuse: refuseAdmin });

module.exports = { createAdminGuard };
