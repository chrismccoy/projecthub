const isPublished = (alias) =>
  `(EXISTS (SELECT 1 FROM features pub_f WHERE pub_f.project_id = ${alias}.id) OR ` +
  `EXISTS (SELECT 1 FROM changelogs pub_c WHERE pub_c.project_id = ${alias}.id))`;

module.exports = { isPublished };
