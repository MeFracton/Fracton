const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const ADMINISTRATION_ROUTES = [
	{ id: 'oral', label: 'Oral' },
	{ id: 'sublingual', label: 'Sublingual' },
	{ id: 'insufflated', label: 'Insufflated (Nasal)' },
	{ id: 'inhaled', label: 'Inhaled' },
	{ id: 'smoked', label: 'Smoked' },
	{ id: 'vaporized', label: 'Vaporized' },
	{ id: 'rectal', label: 'Rectal (Plugging)' },
	{ id: 'intramuscular', label: 'Intramuscular (IM)' },
	{ id: 'intravenous', label: 'Intravenous (IV)' },
	{ id: 'subcutaneous', label: 'Subcutaneous' },
	{ id: 'transdermal', label: 'Transdermal' },
	{ id: 'iv', label: 'IV' },
	{ id: 'buccal', label: 'Buccal' },
] as const;

export const substanceKeyFor = (entry: { substanceSlug?: unknown; substance?: unknown } | null | undefined): string => {
	const explicit = String(entry?.substanceSlug || '').trim();
	if (explicit) return explicit;
	return String(entry?.substance || '').trim().toLowerCase().replace(/\s+/g, '-');
};

export const routeLabel = (routeId: unknown): string => {
	const id = String(routeId || '');
	const found = ADMINISTRATION_ROUTES.find((route) => route.id === id);
	return found?.label || (id ? id.charAt(0).toUpperCase() + id.slice(1) : id);
};

export const formatTimestamp = (isoString: unknown): string => {
	if (!isoString) return '';
	try {
		return new Date(String(isoString)).toLocaleString(undefined, {
			year: 'numeric',
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
		});
	} catch {
		return String(isoString);
	}
};

export const formatDateReadable = (isoDate: unknown): string => {
	if (!isoDate) return '';
	const value = String(isoDate);
	const [year, month, day] = value.split('-').map(Number);
	if (!year || !month || !day) return value;
	const date = new Date(year, month - 1, day);
	return `${DAYS[date.getDay()]} ${day} ${MONTHS[month - 1]} ${year}`;
};

export const localDateKey = (date: Date): string => {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const entryDateKey = (entry: { time?: unknown } | null | undefined): string => {
	if (!entry?.time) return '';
	const date = new Date(String(entry.time));
	return Number.isNaN(date.getTime()) ? '' : localDateKey(date);
};

export const formatMonthLabel = (date: Date): string => {
	try {
		return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
	} catch {
		return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
	}
};

export const journalPresentation = {
	routes: ADMINISTRATION_ROUTES,
	substanceKeyFor,
	routeLabel,
	formatTimestamp,
	formatDateReadable,
	localDateKey,
	entryDateKey,
	formatMonthLabel,
};
