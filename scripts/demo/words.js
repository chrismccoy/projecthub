const ADJECTIVES = [
  'Lumen', 'Cobalt', 'Quiet', 'Rapid', 'Amber', 'Northwind', 'Pixel', 'Atlas', 'Velvet', 'Orbit',
  'Cedar', 'Signal', 'Harbor', 'Echo', 'Granite', 'Nimbus', 'Copper', 'Willow', 'Vector', 'Polar',
  'Saffron', 'Tidal', 'Ember', 'Juniper', 'Onyx',
];
const NOUNS = [
  'Notes', 'Ledger', 'Studio', 'Tracker', 'Board', 'Forge', 'Pages', 'Inbox', 'Vault', 'Planner',
  'Sync', 'Metrics', 'Kit', 'Desk', 'Feed', 'Lens', 'Shelf', 'Relay', 'Canvas', 'Pilot',
];
const CATEGORIES = [
  { name: 'Developer Tools', color: 'indigo', icon: 'code', description: 'Utilities that help developers build, test and ship software faster.' },
  { name: 'Finance', color: 'emerald', icon: 'coins', description: 'Apps for invoicing, budgeting and keeping track of money.' },
  { name: 'Media', color: 'rose', icon: 'film', description: 'Tools for working with photos, video and audio.' },
  { name: 'Productivity', color: 'amber', icon: 'list-check', description: 'Simple helpers for planning work and getting things done.' },
  { name: 'Writing', color: 'violet', icon: 'pen-nib', description: 'Editors and publishing tools for writers and teams.' },
];
const PURPOSES = [
  'a lightweight way to keep team notes in one place',
  'simple invoicing for freelancers',
  'a habit tracker that stays out of your way',
  'a self hosted link shortener with stats',
  'a kanban board for small teams',
  'a markdown site builder',
  'a personal finance dashboard',
  'a photo gallery for clients',
  'uptime checks for your websites',
  'a recipe manager for home cooks',
  'shared shopping lists',
  'a booking page for appointments',
  'a changelog and roadmap page for products',
  'a quiz builder for classrooms',
  'a bookmark manager with tags',
];
const FEATURE_TITLES = ['Core Features', 'What It Does', 'Features', 'Highlights', 'Everything Included'];
const FEATURE_POINTS = [
  'Sign in with a single admin account',
  'Dark and light themes',
  'Search across everything you store',
  'Export your data as JSON or CSV',
  'Drag and drop to reorder items',
  'Keyboard shortcuts for common actions',
  'Share a read only link with anyone',
  'Automatic daily backups',
  'Works well on phones and tablets',
  'Tags and categories to stay organized',
  'Email alerts when something changes',
  'Runs on a small VPS with no database server',
  'Import from a CSV file',
  'Version history for every change',
  'Rate limiting and CSRF protection built in',
  'Upload images up to 5MB each',
];
const CHANGE_TITLES = {
  New: ['Collections', 'Public sharing', 'CSV export', 'Dark mode', 'Tags', 'Keyboard shortcuts', 'Backups', 'Search filters'],
  Improved: ['Faster pages', 'Better mobile layout', 'Clearer error messages', 'Smaller downloads', 'Quicker search', 'Tidier settings page'],
  Fixed: ['Search fixes', 'Upload fixes', 'Date display fix', 'Login redirect fix', 'Sorting fix', 'Export encoding fix'],
};
const CHANGE_POINTS = [
  'Pages load noticeably faster on slow connections',
  'Fixed a bug where long titles broke the layout',
  'Added a confirmation step before deleting',
  'Search now ignores letter case',
  'The settings page groups options by section',
  'Uploads show a progress bar',
  'Dates now show in your local format',
  'Fixed sorting when two items share a name',
  'Improved contrast for buttons and links',
  'Exports now include every field',
];
const PALETTE = [
  [99, 102, 241], [16, 185, 129], [245, 158, 11], [236, 72, 153], [14, 165, 233],
  [139, 92, 246], [34, 197, 94], [239, 68, 68], [20, 184, 166], [249, 115, 22],
];

module.exports = {
  CATEGORIES,
  ADJECTIVES,
  NOUNS,
  PURPOSES,
  FEATURE_TITLES,
  FEATURE_POINTS,
  CHANGE_TITLES,
  CHANGE_POINTS,
  PALETTE,
};
