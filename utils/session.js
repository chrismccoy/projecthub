const sessionCall = (session, method) =>
  new Promise((resolve, reject) => {
    session[method]((err) => {
      if (err) {
        console.error(`Error during session ${method}:`, err);
        return reject(err);
      }
      resolve();
    });
  });

const regenerateSession = (req) => sessionCall(req.session, 'regenerate');

const destroySession = (req) => sessionCall(req.session, 'destroy');

module.exports = { regenerateSession, destroySession };
