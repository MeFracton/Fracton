const option = (value, label = value) => Object.freeze({ value, label });

export const DOSE_UNIT_GROUPS = Object.freeze([
	{
		label: 'Mass',
		options: Object.freeze([
			option('pg', 'pg — picograms'),
			option('ng', 'ng — nanograms'),
			option('µg', 'µg — micrograms'),
			option('mg', 'mg — milligrams'),
			option('g', 'g — grams'),
			option('kg', 'kg — kilograms'),
		]),
	},
	{
		label: 'Mass per body weight',
		options: Object.freeze([
			option('pg/kg of body weight'),
			option('ng/kg of body weight'),
			option('µg/kg of body weight'),
			option('mg/kg of body weight'),
			option('g/kg of body weight'),
		]),
	},
	{
		label: 'Volume',
		options: Object.freeze([
			option('nL', 'nL — nanolitres'),
			option('µL', 'µL — microlitres'),
			option('mL', 'mL — millilitres'),
			option('L', 'L — litres'),
		]),
	},
	{
		label: 'Mass per volume',
		options: Object.freeze([
			option('ng/mL'),
			option('µg/mL'),
			option('mg/mL'),
			option('g/mL'),
			option('ng/L'),
			option('µg/L'),
			option('mg/L'),
			option('g/L'),
		]),
	},
	{
		label: 'Per dose form',
		options: Object.freeze([
			option('ng/drop'),
			option('µg/drop'),
			option('mg/drop'),
			option('ng/actuation'),
			option('µg/actuation'),
			option('mg/actuation'),
			option('ng/tablet'),
			option('µg/tablet'),
			option('mg/tablet'),
			option('ng/capsule'),
			option('µg/capsule'),
			option('mg/capsule'),
			option('ng/seed'),
			option('µg/seed'),
			option('mg/seed'),
		]),
	},
	{
		label: 'Count and dose forms',
		options: Object.freeze([
			option('drops'),
			option('sprays'),
			option('puffs'),
			option('hits'),
			option('actuations'),
			option('tablets'),
			option('capsules'),
			option('seeds'),
			option('units'),
			option('IU', 'IU — international units'),
		]),
	},
	{
		label: 'Amount of substance',
		options: Object.freeze([
			option('nmol'),
			option('µmol'),
			option('mmol'),
			option('mol'),
		]),
	},
	{
		label: 'Other',
		options: Object.freeze([
			option('%', '% — percentage'),
			option('ratio'),
		]),
	},
]);

export const DOSE_UNIT_OPTIONS = Object.freeze(
	DOSE_UNIT_GROUPS.flatMap(({ options }) => options),
);

const compactUnit = (value) => String(value || '')
	.trim()
	.toLowerCase()
	.replace(/[μµ]/g, 'u')
	.replace(/[\s_-]+/g, '');

const MASS_FACTORS_MG = Object.freeze({
	pg: 1e-9,
	picogram: 1e-9,
	picograms: 1e-9,
	ng: 1e-6,
	nanogram: 1e-6,
	nanograms: 1e-6,
	ug: 1e-3,
	mcg: 1e-3,
	microgram: 1e-3,
	micrograms: 1e-3,
	mg: 1,
	milligram: 1,
	milligrams: 1,
	g: 1e3,
	gram: 1e3,
	grams: 1e3,
	kg: 1e6,
	kilogram: 1e6,
	kilograms: 1e6,
});

const VOLUME_FACTORS_ML = Object.freeze({
	nl: 1e-6,
	nanolitre: 1e-6,
	nanolitres: 1e-6,
	ul: 1e-3,
	microlitre: 1e-3,
	microlitres: 1e-3,
	ml: 1,
	millilitre: 1,
	millilitres: 1,
	l: 1e3,
	litre: 1e3,
	litres: 1e3,
});

const AMOUNT_FACTORS_MOL = Object.freeze({
	nmol: 1e-9,
	nanomole: 1e-9,
	nanomoles: 1e-9,
	umol: 1e-6,
	micromole: 1e-6,
	micromoles: 1e-6,
	mmol: 1e-3,
	millimole: 1e-3,
	millimoles: 1e-3,
	mol: 1,
	mole: 1,
	moles: 1,
});

const DISCRETE_UNITS = Object.freeze({
	drop: 'drop',
	drops: 'drop',
	spray: 'spray',
	sprays: 'spray',
	puff: 'puff',
	puffs: 'puff',
	hit: 'hit',
	hits: 'hit',
	actuation: 'actuation',
	actuations: 'actuation',
	tablet: 'tablet',
	tablets: 'tablet',
	capsule: 'capsule',
	capsules: 'capsule',
	seed: 'seed',
	seeds: 'seed',
	unit: 'unit',
	units: 'unit',
	iu: 'iu',
});

const DISCRETE_DENOMINATORS = Object.freeze({
	drop: 'drop',
	drops: 'drop',
	spray: 'spray',
	sprays: 'spray',
	puff: 'puff',
	puffs: 'puff',
	hit: 'hit',
	hits: 'hit',
	actuation: 'actuation',
	actuations: 'actuation',
	tablet: 'tablet',
	tablets: 'tablet',
	capsule: 'capsule',
	capsules: 'capsule',
	seed: 'seed',
	seeds: 'seed',
	unit: 'unit',
	units: 'unit',
});

export const doseUnitComparisonFactors = Object.freeze({
	mass: MASS_FACTORS_MG,
	volume: VOLUME_FACTORS_ML,
	amount: AMOUNT_FACTORS_MOL,
	count: DISCRETE_UNITS,
	denominator: DISCRETE_DENOMINATORS,
});

const CANONICAL_BY_COMPACT = new Map(
	DOSE_UNIT_OPTIONS.map(({ value }) => [compactUnit(value), value]),
);

for (const [alias, value] of Object.entries({
	ug: 'µg',
	mcg: 'µg',
	microgram: 'µg',
	micrograms: 'µg',
	ul: 'µL',
	microliter: 'µL',
	microliters: 'µL',
	microlitre: 'µL',
	microlitres: 'µL',
	mgperkg: 'mg/kg of body weight',
	mgperkilogram: 'mg/kg of body weight',
})) CANONICAL_BY_COMPACT.set(alias, value);

const massFactor = (value) => MASS_FACTORS_MG[compactUnit(value)] ?? null;
const volumeFactor = (value) => VOLUME_FACTORS_ML[compactUnit(value)] ?? null;

export const canonicalDoseUnit = (value) => {
	const raw = String(value || '').trim();
	const compact = compactUnit(raw);
	const bodyWeight = compact.match(/^(.+?)(?:\/|per)(?:kg|kilogram)s?(?:ofbodyweight|bodyweight)?$/);
	if (bodyWeight && massFactor(bodyWeight[1]) !== null) {
		const massUnit = CANONICAL_BY_COMPACT.get(bodyWeight[1]);
		if (massUnit && massFactor(massUnit) !== null) return `${massUnit}/kg of body weight`;
	}
	return CANONICAL_BY_COMPACT.get(compact) || raw;
};

/* A comparable unit family and a multiplier to its base unit: mg, mL or mol. */
export const normalizeDoseUnit = (value) => {
	const raw = String(value || '').trim();
	const unit = compactUnit(raw);
	if (!unit) return null;

	const bodyWeight = unit.match(/^(.+?)(?:\/|per)(?:kg|kilogram)s?(?:ofbodyweight|bodyweight)?$/);
	if (bodyWeight) {
		const factor = massFactor(bodyWeight[1]);
		if (factor !== null) return { family: 'mass-per-body-weight', factor };
	}

	const doseForm = unit.match(/^(.+?)(?:\/|per)(.+)$/);
	if (doseForm) {
		const numerator = massFactor(doseForm[1]);
		const denominator = DISCRETE_DENOMINATORS[doseForm[2]];
		if (numerator !== null && denominator) {
			return { family: `mass-per-${denominator}`, factor: numerator };
		}
	}

	const concentration = unit.match(/^(.+?)(?:\/|per)(.+)$/);
	if (concentration) {
		const numerator = massFactor(concentration[1]);
		const denominator = volumeFactor(concentration[2]);
		if (numerator !== null && denominator !== null) {
			return { family: 'mass-per-volume', factor: numerator / denominator };
		}
	}

	const mass = massFactor(unit);
	if (mass !== null) return { family: 'mass', factor: mass };
	const volume = volumeFactor(unit);
	if (volume !== null) return { family: 'volume', factor: volume };
	const amount = AMOUNT_FACTORS_MOL[unit];
	if (amount !== undefined) return { family: 'amount', factor: amount };
	if (unit === '%') return { family: 'percentage', factor: 1 };
	if (unit === 'ratio') return { family: 'ratio', factor: 1 };
	if (DISCRETE_UNITS[unit]) return { family: `count:${DISCRETE_UNITS[unit]}`, factor: 1 };
	return { family: `unit:${unit}`, factor: 1 };
};

/* The same amount in another unit (1 g -> 1000 mg), or null when the units measure
   different things (mg and mL) and no conversion is possible. */
export const convertDoseAmount = (value, fromUnit, toUnit) => {
	const amount = Number(value);
	if (!Number.isFinite(amount)) return null;
	const from = normalizeDoseUnit(fromUnit);
	const to = normalizeDoseUnit(toUnit);
	if (!from || !to || from.family !== to.family) return null;
	// toPrecision drops float noise such as 0.3 g -> 300.00000000000006 mg.
	return Number((amount * from.factor / to.factor).toPrecision(12));
};
