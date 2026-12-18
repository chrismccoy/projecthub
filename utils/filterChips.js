const ALL_ICON = "fa-solid fa-border-all";

const categoryChips = (categories, activeCategory, hrefFor) => {
  if (categories.length === 0) return [];
  return [
    {
      label: "All",
      icon: ALL_ICON,
      href: hrefFor(undefined),
      active: !activeCategory,
    },
    ...categories.map((category) => ({
      label: category.name,
      icon: `fa-solid fa-${category.icon}`,
      href: hrefFor(category.slug),
      active: Boolean(activeCategory) && activeCategory.id === category.id,
    })),
  ];
};

const typeChips = (types, activeType, hrefFor) => [
  { label: "All", href: hrefFor(undefined), active: !activeType },
  ...types.map((type) => ({
    label: type,
    href: hrefFor(type),
    active: activeType === type,
  })),
];

const featuredChips = (featuredOnly, { allHref, featuredHref }) => [
  { label: "All", href: allHref, active: !featuredOnly },
  { label: "Featured", href: featuredHref, active: featuredOnly },
];

module.exports = { categoryChips, typeChips, featuredChips };
