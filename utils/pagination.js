const parsePage = (raw) => {
  if (raw === undefined) return 1;
  if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) return null;
  const n = Number(raw);
  return n <= Number.MAX_SAFE_INTEGER ? n : null;
};

const offsetOf = (page, perPage) => (page - 1) * perPage;

const paginate = (total, page, perPage) => {
  const pageCount = Math.max(1, Math.ceil(total / perPage));
  const offset = offsetOf(page, perPage);
  return {
    page,
    perPage,
    total,
    pageCount,
    offset,
    from: total ? offset + 1 : 0,
    to: Math.min(offset + perPage, total),
    hasPrev: page > 1,
    hasNext: page < pageCount,
  };
};

const pageNumbers = (page, pageCount) => {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1]);
  const sorted = [...wanted]
    .filter((n) => n >= 1 && n <= pageCount)
    .sort((a, b) => a - b);
  const out = [];
  sorted.forEach((n, i) => {
    if (i > 0) {
      const skipped = n - sorted[i - 1] - 1;
      if (skipped === 1) out.push(n - 1);
      else if (skipped > 1) out.push("gap");
    }
    out.push(n);
  });
  return out;
};

const pageOf = (fetch, page, perPage) => {
  const result = fetch({ limit: perPage, offset: offsetOf(page, perPage) });
  const pagination = paginate(result.total, page, perPage);
  return page > pagination.pageCount ? null : { ...result, pagination };
};

const pageParam = (req) => ({
  page: parsePage(req.params.page),
  isFirstPageAlias: req.params.page === "1",
});

module.exports = {
  parsePage,
  paginate,
  pageNumbers,
  offsetOf,
  pageOf,
  pageParam,
};
