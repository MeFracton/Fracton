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


// Panels of the More page that open from inside a section (phones): Back returns to that section.
// The desktop pop-up shows them together on the section's own page instead.
export const MORE_SECTION_PARENT: Record<string, string> = { 'start-screen': 'appearance', theme: 'appearance', motion: 'appearance' };

// The desktop pop-up's side list. Journal is a section of its own there, with its pages under it;
// on phones it is a page inside Customisability. The floating widget is Android's, so it isn't here.
export type MorePageItem = { value: string; title: string; href: string };
const JOURNAL_HREF = '/more/journal-appearance/';
export const DESKTOP_JOURNAL_PAGES: MorePageItem[] = [
	{ value: 'active-now', title: 'Active now', href: `${JOURNAL_HREF}active-now/` },
	{ value: 'bar', title: 'Sidebar', href: `${JOURNAL_HREF}bar/` },
	{ value: 'timeline', title: 'Experience timeline', href: `${JOURNAL_HREF}timeline/` },
	{ value: 'calendar', title: 'Calendar', href: `${JOURNAL_HREF}calendar/` },
];
export const DESKTOP_MORE_GROUPS = MORE_GROUPS.map((group, index) => index ? group : [
	group[0],
	{ value: 'journal', title: 'Journal', icon: svg('<path d="M6 4h11a1 1 0 0 1 1 1v15H7a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1Z"/><path d="M5 18a2 2 0 0 1 2-2h11"/><path d="M9 8h5"/>') },
	...group.slice(1),
]);

// The Journal page an address belongs to. The phone's list of Journal pages (and pages desktop
// doesn't have) open on the first one.
export const desktopJournalPage = (path: string): MorePageItem | null => {
	const clean = `${path.replace(/index\.html$/, '').replace(/\/+$/, '')}/`;
	if (!clean.startsWith(JOURNAL_HREF)) return null;
	return DESKTOP_JOURNAL_PAGES.find((page) => clean.startsWith(page.href)) || DESKTOP_JOURNAL_PAGES[0];
};
