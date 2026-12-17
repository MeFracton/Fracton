// The More sections, in the groups the settings list shows. Shared by the phone page
// (MorePage) and the desktop settings pop-up's side list.
const svg = (paths: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

export const MORE_GROUPS: { value: string; title: string; icon: string }[][] = [
	[
		{ value: 'appearance', title: 'Customisability', icon: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17Z" fill="currentColor"/>') },
		{ value: 'notifications', title: 'Notifications', icon: svg('<path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>') },
	],
	[
		{ value: 'privacy', title: 'Privacy', icon: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>') },
		{ value: 'backup', title: 'Backup & sync', icon: svg('<path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10a4 4 0 0 1-1 7.9"/><path d="m9 15 3-3 3 3M12 12v8"/>') },
		{ value: 'storage', title: 'Storage', icon: svg('<ellipse cx="12" cy="5.5" rx="7" ry="2.8"/><path d="M5 5.5v6.5c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8V5.5M5 12v6.2c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8V12"/>') },
	],
	[
		{ value: 'sources', title: 'Sources', icon: svg('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v18H6.5A2.5 2.5 0 0 1 4 18.5Z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v18h4.5a2.5 2.5 0 0 0 2.5-2.5Z"/>') },
		{ value: 'updates', title: 'Updates', icon: svg('<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>') },
	],
	[
		{ value: 'guides', title: 'Guides', icon: svg('<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6Z"/><path d="m9 12 2 2 4-4"/>') },
		{ value: 'contact', title: 'Contact', icon: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>') },
		{ value: 'donate', title: 'Donate', icon: svg('<path d="M20.8 8.8c0 5.5-8.8 10.4-8.8 10.4S3.2 14.3 3.2 8.8A4.8 4.8 0 0 1 12 6.1a4.8 4.8 0 0 1 8.8 2.7Z"/>') },
	],
];


// The pages inside a section, as the desktop pop-up lists them under it. Entries without href
// are panels of the More page itself; entries with href are pages of their own.
export type MorePageItem = { value: string; title: string; href?: string; children?: MorePageItem[] };
const JOURNAL_HREF = '/more/journal-appearance/';
export const MORE_SUBPAGES: Record<string, MorePageItem[]> = {
	appearance: [
		{ value: 'start-screen', title: 'Start screen' },
		{ value: 'theme', title: 'Theme & colour' },
		{
			value: 'journal', title: 'Journal', href: JOURNAL_HREF, children: [
				{ value: 'active-now', title: 'Active now', href: `${JOURNAL_HREF}active-now/` },
				{ value: 'timeline', title: 'Experience timeline', href: `${JOURNAL_HREF}timeline/` },
				{ value: 'calendar', title: 'Calendar', href: `${JOURNAL_HREF}calendar/` },
				{ value: 'bar', title: 'Bar on every page', href: `${JOURNAL_HREF}bar/` },
				{ value: 'widget', title: 'Floating widget', href: `${JOURNAL_HREF}widget/` },
			],
		},
		{ value: 'motion', title: 'Motion' },
	],
};

// More-page panels inside a section, by the section they belong to.
export const MORE_SECTION_PARENT: Record<string, string> = Object.fromEntries(
	Object.entries(MORE_SUBPAGES).flatMap(([section, items]) => items.filter((item) => !item.href).map((item) => [item.value, section])),
);

// Where a settings page outside the More page sits in that list: its section, page and inner page.
export const morePlaceForPath = (path: string): { section: string; sub: string; leaf: string } | null => {
	const clean = `${path.replace(/\/+$/, '')}/`;
	for (const [section, items] of Object.entries(MORE_SUBPAGES)) {
		for (const item of items) {
			if (!item.href || !clean.startsWith(item.href)) continue;
			const leaf = item.children?.find((child) => child.href && clean.startsWith(child.href))?.value || '';
			return { section, sub: item.value, leaf };
		}
	}
	return null;
};
