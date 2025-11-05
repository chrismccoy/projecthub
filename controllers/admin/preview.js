const { renderMarkdown } = require('../../utils/markdown');

const handlePreview = (req, res) => {
  const content = (req.body ?? {}).content;
  if (typeof content !== 'string') {
    return res.status(400).json({ error: 'Content must be text.' });
  }
  res.json({ html: renderMarkdown(content) });
};

module.exports = { handlePreview };
