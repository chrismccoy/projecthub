const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const ejs = require("ejs");
const { paginate, pageNumbers } = require("../utils/pagination");
const { publicPaths } = require("../utils/publicPaths");
const { icon } = require("../utils/viewHelpers");

const file = path.join(
  __dirname,
  "..",
  "views",
  "partials",
  "shared",
  "pager.ejs",
);
const pathFor = (n) => publicPaths.home({ page: n });
const render = (total, page) =>
  ejs.renderFile(file, {
    pagination: paginate(total, page, 10),
    pathFor,
    pageNumbers,
    icon,
  });

test("pager renders nothing for a single page", async () => {
  assert.equal((await render(5, 1)).trim(), "");
});

test("pager on a middle page has both arrows, current marker and gaps", async () => {
  const html = await render(100, 5);
  assert.match(
    html,
    /<a [^>]*href="\/page\/4"[^>]*rel="prev"|<a [^>]*rel="prev"[^>]*href="\/page\/4"/,
  );
  assert.match(
    html,
    /<a [^>]*href="\/page\/6"[^>]*rel="next"|<a [^>]*rel="next"[^>]*href="\/page\/6"/,
  );
  assert.match(
    html,
    /aria-current="page"[^>]*><span class="sr-only">Page <\/span>5</,
  );
  assert.equal(html.match(/aria-current="page"/g).length, 1);
  assert.equal(html.match(/…/g).length, 2);
  assert.match(html, /href="\/"[^>]*><span class="sr-only">Page <\/span>1</);
  assert.match(html, /href="\/page\/10"/);
  assert.match(html, /Previous/);
  assert.match(html, /Next/);
});

test("pager shows a single skipped page instead of a gap mark", async () => {
  const html = await render(100, 4);
  assert.equal(html.match(/…/g).length, 1);
  assert.match(
    html,
    /href="\/page\/2"[^>]*><span class="sr-only">Page <\/span>2</,
  );
  assert.match(
    html,
    /aria-current="page"[^>]*><span class="sr-only">Page <\/span>4</,
  );
});

test("pager on the first page has no Previous link", async () => {
  const html = await render(100, 1);
  assert.doesNotMatch(html, /rel="prev"/);
  assert.match(html, /rel="next"/);
});

test("pager on the last page has no Next link", async () => {
  const html = await render(100, 10);
  assert.doesNotMatch(html, /rel="next"/);
  assert.match(html, /rel="prev"/);
});
