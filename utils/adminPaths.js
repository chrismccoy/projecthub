const ADMIN = "/admin";

const adminPaths = Object.freeze({
  login: `${ADMIN}/login`,
  logout: `${ADMIN}/logout`,
  projects: `${ADMIN}/projects`,
  projectsPage: (page) =>
    page > 1 ? `${ADMIN}/projects/page/${page}` : `${ADMIN}/projects`,
  featuredProjects: `${ADMIN}/projects/featured`,
  featuredProjectsPage: (page) =>
    page > 1
      ? `${ADMIN}/projects/featured/page/${page}`
      : `${ADMIN}/projects/featured`,
  featuredOrder: `${ADMIN}/projects/featured/order`,
  reorderFeatured: `${ADMIN}/projects/featured/reorder`,
  projectOrder: `${ADMIN}/projects/order`,
  reorderProjects: `${ADMIN}/projects/reorder`,
  newProject: `${ADMIN}/projects/new`,
  addProject: `${ADMIN}/projects/add`,
  editProject: (id, { from } = {}) =>
    `${ADMIN}/projects/edit/${id}${from ? `?from=${encodeURIComponent(from)}` : ""}`,
  deleteProject: (id) => `${ADMIN}/projects/delete/${id}`,
  categories: `${ADMIN}/categories/manage`,
  newCategory: `${ADMIN}/categories/new`,
  addCategory: `${ADMIN}/categories/add`,
  editCategory: (id) => `${ADMIN}/categories/edit/${id}`,
  deleteCategory: (id) => `${ADMIN}/categories/delete/${id}`,
  features: (projectId) => `${ADMIN}/features/manage/${projectId}`,
  saveFeature: (projectId) => `${ADMIN}/features/save/${projectId}`,
  editFeature: (id) => `${ADMIN}/features/edit/${id}`,
  deleteFeature: (id) => `${ADMIN}/features/delete/${id}`,
  changelogs: (projectId) => `${ADMIN}/changelogs/manage/${projectId}`,
  addChangelog: (projectId) => `${ADMIN}/changelogs/add/${projectId}`,
  editChangelog: (id) => `${ADMIN}/changelogs/edit/${id}`,
  deleteChangelog: (id) => `${ADMIN}/changelogs/delete/${id}`,
  settings: `${ADMIN}/settings`,
  preview: `${ADMIN}/preview`,
});

const FEATURED_ORIGIN = /^\/admin\/projects\/featured(?:\/page\/([1-9]\d*))?$/;

const featuredOrigin = (value) => {
  if (
    typeof value !== "string" ||
    value.length > 60 ||
    !FEATURED_ORIGIN.test(value)
  )
    return null;
  return value;
};

const adminNav = (project) => [
  {
    key: "projects",
    label: "Projects",
    icon: "fa-solid fa-folder-open",
    href: adminPaths.projects,
    mobile: true,
  },
  {
    key: "categories",
    label: "Categories",
    icon: "fa-solid fa-tags",
    href: adminPaths.categories,
    mobile: true,
  },
  {
    key: "settings",
    label: "Settings",
    icon: "fa-solid fa-gear",
    href: adminPaths.settings,
    mobile: true,
  },
  ...(project && project.id
    ? [
        {
          key: "features",
          label: "Feature list",
          icon: "fa-solid fa-list-check",
          href: adminPaths.features(project.id),
          mobile: true,
          group: project.name,
        },
        {
          key: "changelogs",
          label: "Changelog",
          icon: "fa-solid fa-clock-rotate-left",
          href: adminPaths.changelogs(project.id),
          mobile: true,
          group: project.name,
        },
        {
          key: "edit-project",
          label: "Rename",
          icon: "fa-solid fa-pen",
          href: adminPaths.editProject(project.id),
          mobile: false,
          group: project.name,
        },
      ]
    : []),
];

module.exports = { adminPaths, adminNav, featuredOrigin };
