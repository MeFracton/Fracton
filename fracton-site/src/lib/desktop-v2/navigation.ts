export const DESKTOP_WORKSPACES = [
  { key: 'substances', href: '/substances/', label: 'Substances' },
  { key: 'samples', href: '/samples/', label: 'Samples' },
  { key: 'combinations', href: '/combinations/', label: 'Combinations' },
  { key: 'journal', href: '/journal/', label: 'Journal' },
  { key: 'more', href: '/more/', label: 'More' },
] as const;

export const DESKTOP_PRIMARY_WORKSPACES = DESKTOP_WORKSPACES.filter((item) => item.key !== 'more');
export const DESKTOP_MORE_WORKSPACE = DESKTOP_WORKSPACES.find((item) => item.key === 'more')!;
