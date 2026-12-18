const assert = require("node:assert/strict");

const getPage = async (
  base,
  urlPath,
  { redirect = "manual", raw = false, expect } = {},
) => {
  const res = await fetch(base + urlPath, { redirect });
  if (raw) return res;
  const page = {
    status: res.status,
    headers: res.headers,
    text: await res.text(),
  };
  if (expect !== undefined) assert.equal(page.status, expect, urlPath);
  return page;
};

module.exports = { getPage };
