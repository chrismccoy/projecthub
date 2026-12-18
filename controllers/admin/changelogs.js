const projectService = require("../../services/projectService");
const changelogService = require("../../services/changelogService");
const { adminPaths } = require("../../utils/adminPaths");
const { orNotFound, tryForm } = require("../../utils/httpError");
const { todayIso } = require("../../utils/dates");

const SUBMITTED_FIELDS = ["version", "type", "date", "title", "content"];

const submittedFields = (body) => {
  const fields = Object.fromEntries(
    SUBMITTED_FIELDS.filter((key) => typeof body[key] === "string").map(
      (key) => [key, body[key]],
    ),
  );
  if (projectService.projectExists(body.projectId))
    fields.projectId = body.projectId;
  return fields;
};

const findProject = (id) =>
  orNotFound(projectService.getProjectById(id), "Project not found.");

const findChangelog = (id) =>
  orNotFound(
    changelogService.getChangelogById(id),
    "Changelog entry not found.",
  );

const emptyDraft = () => ({
  version: "",
  type: "",
  date: todayIso(),
  title: "",
  content: "",
});

const renderManager = (
  res,
  project,
  { status = 200, error = null, typed = {} } = {},
) => {
  res.status(status).render("admin/manage-project-changelogs", {
    project,
    changelogs: changelogService.getChangelogsByProjectId(project.id),
    draft: { ...emptyDraft(), ...typed },
    error,
  });
};

const renderEditForm = (
  res,
  changelog,
  { status = 200, error = null } = {},
) => {
  res.status(status).render("admin/edit-changelog", {
    changelog,
    project: projectService.getProjectById(changelog.projectId),
    projects: projectService.getAllProjects(),
    error,
  });
};

const showChangelogManager = (req, res) => {
  renderManager(res, findProject(req.params.id));
};

const handleAddChangelog = (req, res) => {
  const body = req.body ?? {};
  let changelog;
  const saved = tryForm(
    () => {
      changelog = changelogService.createChangelog({
        ...body,
        projectId: req.params.id,
      });
    },
    (err) =>
      renderManager(res, findProject(req.params.id), {
        status: err.statusCode,
        error: err.message,
        typed: submittedFields(body),
      }),
  );
  if (saved) res.redirect(adminPaths.changelogs(changelog.projectId));
};

const showEditChangelogForm = (req, res) => {
  renderEditForm(res, findChangelog(req.params.id));
};

const handleUpdateChangelog = (req, res) => {
  const body = req.body ?? {};
  let changelog;
  const saved = tryForm(
    () => {
      changelog = changelogService.updateChangelog(req.params.id, body);
    },
    (err) =>
      renderEditForm(
        res,
        { ...findChangelog(req.params.id), ...submittedFields(body) },
        { status: err.statusCode, error: err.message },
      ),
  );
  if (saved) res.redirect(adminPaths.changelogs(changelog.projectId));
};

const handleDeleteChangelog = (req, res) => {
  const changelog = changelogService.deleteChangelog(req.params.id);
  res.redirect(adminPaths.changelogs(changelog.projectId));
};

module.exports = {
  showChangelogManager,
  handleAddChangelog,
  showEditChangelogForm,
  handleUpdateChangelog,
  handleDeleteChangelog,
};
