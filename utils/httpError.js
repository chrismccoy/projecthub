const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.expose = true;
  return error;
};

const orNotFound = (value, message) => {
  if (!value) throw createHttpError(404, message);
  return value;
};

const FORM_ERROR_STATUSES = [400, 409];

const isFormError = (err) =>
  Boolean(err) && FORM_ERROR_STATUSES.includes(err.statusCode);

const tryForm = (action, onFormError) => {
  try {
    action();
  } catch (err) {
    if (!isFormError(err)) throw err;
    onFormError(err);
    return false;
  }
  return true;
};

module.exports = { createHttpError, orNotFound, isFormError, tryForm };
