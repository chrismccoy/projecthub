const CATEGORY_ICONS = Object.freeze(
  [
    ["folder", "Folder"],
    ["code", "Code"],
    ["laptop-code", "Laptop code"],
    ["terminal", "Terminal"],
    ["bug", "Bug"],
    ["gear", "Settings"],
    ["screwdriver-wrench", "Tools"],
    ["toolbox", "Toolbox"],
    ["cube", "Cube"],
    ["cubes", "Cubes"],
    ["box", "Box"],
    ["database", "Database"],
    ["server", "Server"],
    ["cloud", "Cloud"],
    ["globe", "Globe"],
    ["link", "Link"],
    ["rocket", "Rocket"],
    ["bolt", "Bolt"],
    ["wand-magic-sparkles", "Magic"],
    ["lightbulb", "Idea"],
    ["book", "Book"],
    ["book-open", "Open book"],
    ["pen-nib", "Writing"],
    ["newspaper", "News"],
    ["file-lines", "Document"],
    ["clipboard-list", "Checklist"],
    ["list-check", "Tasks"],
    ["calendar", "Calendar"],
    ["clock", "Clock"],
    ["chart-line", "Analytics"],
    ["chart-pie", "Reports"],
    ["coins", "Coins"],
    ["wallet", "Wallet"],
    ["credit-card", "Payments"],
    ["piggy-bank", "Savings"],
    ["briefcase", "Business"],
    ["building", "Company"],
    ["store", "Shop"],
    ["cart-shopping", "Shopping"],
    ["tag", "Tag"],
    ["image", "Image"],
    ["camera", "Photo"],
    ["video", "Video"],
    ["film", "Film"],
    ["music", "Music"],
    ["headphones", "Audio"],
    ["microphone", "Podcast"],
    ["gamepad", "Games"],
    ["palette", "Design"],
    ["paintbrush", "Paint"],
    ["envelope", "Email"],
    ["comments", "Chat"],
    ["users", "Team"],
    ["user", "Person"],
    ["shield-halved", "Security"],
    ["lock", "Lock"],
    ["key", "Key"],
    ["heart", "Health"],
    ["star", "Favorite"],
    ["graduation-cap", "Education"],
    ["flask", "Science"],
    ["microchip", "Hardware"],
    ["mobile-screen", "Mobile"],
    ["desktop", "Desktop"],
    ["plug", "Plugin"],
    ["puzzle-piece", "Extension"],
    ["leaf", "Nature"],
    ["bookmark", "Bookmark"],
  ].map(([name, label]) => Object.freeze({ name, label })),
);

const CATEGORY_COLORS = Object.freeze(
  [
    ["indigo", "Indigo", "bg-indigo-100 text-indigo-700"],
    ["sky", "Sky", "bg-sky-100 text-sky-700"],
    ["emerald", "Emerald", "bg-emerald-100 text-emerald-700"],
    ["amber", "Amber", "bg-amber-100 text-amber-800"],
    ["rose", "Rose", "bg-rose-100 text-rose-700"],
    ["violet", "Violet", "bg-violet-100 text-violet-700"],
  ].map(([name, label, classes]) => Object.freeze({ name, label, classes })),
);

const DEFAULT_ICON = "folder";
const DEFAULT_COLOR = "indigo";

const ICON_NAMES = new Set(CATEGORY_ICONS.map((icon) => icon.name));

const isCategoryIcon = (name) =>
  typeof name === "string" && ICON_NAMES.has(name);

const COLORS_BY_NAME = new Map(
  CATEGORY_COLORS.map((color) => [color.name, color]),
);

const isCategoryColor = (name) =>
  typeof name === "string" && COLORS_BY_NAME.has(name);

const categoryColorClasses = (name) =>
  (COLORS_BY_NAME.get(name) || COLORS_BY_NAME.get(DEFAULT_COLOR)).classes;

module.exports = {
  CATEGORY_ICONS,
  CATEGORY_COLORS,
  DEFAULT_ICON,
  DEFAULT_COLOR,
  isCategoryIcon,
  isCategoryColor,
  categoryColorClasses,
};
