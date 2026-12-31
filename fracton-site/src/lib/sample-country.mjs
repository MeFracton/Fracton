export const sampleLocationKey = (value) => String(value || '')
	.replace(/\s+/g, ' ')
	.trim()
	.toLowerCase();

/* Countries: a country named in the location wins, otherwise the lab's country.
   Unknown places keep their own label. */
const COUNTRY_NAMES = [
	['Germany', /\b(germany|deutschland|allemagne)\b/i],
	['France', /\b(france)\b/i],
	['Spain', /\b(spain|españa|espagne)\b/i],
	['Switzerland', /\b(switzerland|schweiz|suisse|svizzera)\b/i],
	['Netherlands', /\b(netherlands|nederland|pays-bas)\b|\bNL\)/i],
	['Austria', /\b(austria|österreich|autriche)\b/i],
	['Poland', /\b(poland|polska|pologne)\b/i],
	['Belgium', /\b(belgium|belgique|belgië)\b/i],
	['Italy', /\b(italy|italia|italie)\b/i],
	['Portugal', /\b(portugal)\b/i],
	['United Kingdom', /\b(united kingdom|england|scotland|wales)\b/i],
	['New Zealand', /\b(new zealand|aotearoa)\b/i],
	['Australia', /\b(australia)\b/i],
	['Canada', /\b(canada)\b/i],
	['United States', /\b(united states|usa)\b/i],
];
const SOURCE_COUNTRIES = {
	'drugchecking-berlin': 'Germany',
	checkit: 'Austria',
	dims: 'Netherlands',
	druglab: 'France',
	drugsdata: 'United States',
	energycontrol: 'Spain',
	gydt: 'Canada',
	'knowyourstuff-pill-library': 'New Zealand',
	saferparty: 'Switzerland',
	trimbos: 'Netherlands',
	triptalks: 'Austria',
};
const countryCache = new WeakMap();
/** { key, label } of the country a sample was tested in. */
export const sampleCountry = (record) => {
	if (record && countryCache.has(record)) return countryCache.get(record);
	const text = String(record?.location || '').replace(/\s+/g, ' ').trim();
	const named = COUNTRY_NAMES.find(([, pattern]) => pattern.test(text))?.[0];
	const label = named || SOURCE_COUNTRIES[record?.sourceId] || text || 'Unknown';
	const result = { key: sampleLocationKey(label), label };
	if (record && typeof record === 'object') countryCache.set(record, result);
	return result;
};
