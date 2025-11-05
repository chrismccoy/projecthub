const wantsJson = (req) => req.accepts(['html', 'json']) === 'json';

module.exports = { wantsJson };
