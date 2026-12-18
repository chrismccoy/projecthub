const { publicPaths } = require("./publicPaths");
const { renderMarkdown, htmlToText } = require("./markdown");
const { isoDate } = require("./dates");

const DESCRIPTION_LIMIT = 200;

const serializeJsonLd = (data) =>
  JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

const compact = (object) =>
  Object.fromEntries(
    Object.entries(object).filter(
      ([, value]) => value !== undefined && value !== null && value !== "",
    ),
  );

const graph = (nodes) => ({
  "@context": "https://schema.org",
  "@graph": nodes,
});

const projectItem = (origin, project, position) => ({
  position,
  url: `${origin}${publicPaths.project(project.slug)}`,
  name: project.name,
});

const absoluteUrl = (origin, url) =>
  /^https?:\/\//i.test(url) ? url : `${origin}${url}`;

const websiteNode = ({ origin, appName, subtitle }) =>
  compact({
    "@type": "WebSite",
    "@id": `${origin}/#website`,
    name: appName,
    url: `${origin}/`,
    description: subtitle,
  });

const breadcrumbNode = (items) => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map((item, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: item.name,
    item: item.url,
  })),
});

const collectionGraph = ({
  origin,
  appName,
  subtitle,
  pageName,
  canonicalPath,
  description,
  items,
}) => {
  const pageUrl = `${origin}${canonicalPath}`;
  const website = websiteNode({ origin, appName, subtitle });
  const collection = compact({
    "@type": "CollectionPage",
    "@id": pageUrl,
    url: pageUrl,
    name: pageName,
    description,
    isPartOf: { "@id": website["@id"] },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: items.map((item) => ({
        "@type": "ListItem",
        position: item.position,
        url: item.url,
        name: item.name,
      })),
    },
  });
  return { website, collection };
};

const listGraph = ({
  origin,
  appName,
  subtitle,
  pageName,
  canonicalPath,
  pinned = [],
  projects,
  offset = 0,
  category,
}) => {
  const { website, collection } = collectionGraph({
    origin,
    appName,
    subtitle,
    pageName,
    canonicalPath,
    items: [
      ...pinned.map((project, index) => ({ project, position: index + 1 })),
      ...projects.map((project, index) => ({
        project,
        position: pinned.length + offset + index + 1,
      })),
    ].map(({ project, position }) => projectItem(origin, project, position)),
  });
  const nodes = [website, collection];
  if (category) {
    nodes.push(
      breadcrumbNode([
        { name: appName, url: `${origin}/` },
        {
          name: category.name,
          url: `${origin}${publicPaths.home({ category: category.slug })}`,
        },
      ]),
    );
  }
  return graph(nodes);
};

const featuredGraph = ({
  origin,
  appName,
  subtitle,
  pageName,
  canonicalPath,
  description,
  projects,
  offset = 0,
}) => {
  const { website, collection } = collectionGraph({
    origin,
    appName,
    subtitle,
    pageName,
    canonicalPath,
    description,
    items: projects.map((project, index) =>
      projectItem(origin, project, offset + index + 1),
    ),
  });
  return graph([website, collection]);
};

const categoriesGraph = ({
  origin,
  appName,
  subtitle,
  description,
  pageName,
  canonicalPath,
  categories,
}) => {
  const { website, collection } = collectionGraph({
    origin,
    appName,
    subtitle,
    pageName,
    canonicalPath,
    description,
    items: categories.map((category, index) => ({
      position: index + 1,
      url: `${origin}${publicPaths.home({ category: category.slug })}`,
      name: category.name,
    })),
  });
  return graph([website, collection]);
};

const trimAtWord = (text, limit) => {
  if (text.length <= limit) return text;
  if (text[limit] === " ") return text.slice(0, limit);
  const head = text.slice(0, limit);
  const cut = head.lastIndexOf(" ");
  return (cut > 0 ? head.slice(0, cut) : head).trim();
};

const describe = (content) => {
  for (const paragraph of renderMarkdown(content).matchAll(
    /<p>([\s\S]*?)<\/p>/g,
  )) {
    const text = htmlToText(paragraph[1]);
    if (text) return trimAtWord(text, DESCRIPTION_LIMIT);
  }
  return "";
};

const projectGraph = ({
  origin,
  appName,
  project,
  category,
  feature,
  changelogs,
}) => {
  const projectUrl = `${origin}${publicPaths.project(project.slug)}`;
  const latest = changelogs && changelogs[0];
  const screenshots = ((feature && feature.screenshots) || []).map((shot) =>
    absoluteUrl(origin, shot),
  );
  const software = compact({
    "@type": "SoftwareApplication",
    "@id": `${projectUrl}#software`,
    name: project.name,
    url: projectUrl,
    softwareVersion: latest && latest.version,
    dateModified: latest && isoDate(latest.date),
    applicationCategory: category && category.name,
    image: screenshots.length ? screenshots : undefined,
    sameAs: feature && feature.projectLink,
    description: feature && describe(feature.content),
  });
  const crumbs = [{ name: appName, url: `${origin}/` }];
  if (category)
    crumbs.push({
      name: category.name,
      url: `${origin}${publicPaths.home({ category: category.slug })}`,
    });
  crumbs.push({ name: project.name, url: projectUrl });
  return graph([software, breadcrumbNode(crumbs)]);
};

module.exports = {
  serializeJsonLd,
  listGraph,
  categoriesGraph,
  featuredGraph,
  projectGraph,
  describe,
};
