// Only reviewed identifiers may inherit a class. A search alias, class tag or
// new drug with a familiar suffix is insufficient. See docs/combination-classes.md.
type Mapping = { key: string; warningsOnly: boolean };
const mappings = new Map<string, Mapping>();
const register = (key: string, ids: string[], warningsOnly = false) => {
	for (const id of ids) {
		if (mappings.has(id)) throw new Error(`Duplicate combination class for ${id}`);
		mappings.set(id, { key, warningsOnly });
	}
};

register('benzodiazepines', [
	'alprazolam', 'bromazepam', 'clonazepam', 'diazepam', 'etizolam', 'flunitrazepam', 'lorazepam',
	'midazolam', 'temazepam', 'bentazepam', 'brotizolam', 'camazepam', 'clobazam', 'clorazepate',
	'clotiazepam', 'delorazepam', 'estazolam', 'flurazepam', 'flutazolam', 'flutoprazepam', 'halazepam',
	'librium', 'lormetazepam', 'medazepam', 'nimetazepam', 'nitrazepam', 'nordazepam', 'oxazepam',
	'phenazepam', 'pinazepam', 'prazepam', 'quazepam', 'tetrazepam', 'triazolam', 'alprazolam-xanax',
	'clonazepam-klonopin', 'diazepam-valium', 'lorazepam-ativan', 'chlordiazepoxide',
]);
register('benzodiazepines', [
	'clonazolam', 'deschloroetizolam', 'diclazepam', 'flualprazolam', 'flubromazepam', 'flubromazolam',
	'flunitrazolam', 'metizolam', 'nifoxipam', 'pyrazolam', '3-oh-phenazepam', 'bromazolam', 'cloniprazepam',
	'desmethylflunitrazepam', 'fluclotizolam', 'meclonazepam', 'nitemazepam', 'nitrazolam', 'norflurazepam',
	'rilmazafone', 'zolazepam', 'avizafone', 'clobromazolam', 'flubrotizolam', 'fluetizolam', 'fosazepam',
	'gidazepam', 'phenazolam', 'adinazolam', 'cinolazepam', 'cloxazolam', 'ketazolam', 'loprazolam',
	'metaclazepam', 'mexazolam', 'oxazolam', 'ronlax', 'ethyl-loflazepate',
], true);
register('opioids', [
	'buprenorphine', 'codeine', 'dihydrocodeine', 'ethylmorphine', 'heroin', 'hydrocodone', 'hydromorphone',
	'morphine', 'oxycodone', 'oxymorphone', 'heroin-diamorphine', 'diamorphine',
]);
register('opioids', [
	'acetylfentanyl', 'desomorphine', 'dextropropoxyphene', 'fentanyl', 'kratom', 'methadone',
	'o-desmethyltramadol', 'pethidine', 'sufentanil', 'tapentadol', 'tianeptine', 'u-47700',
	'parafluorobutyrfentanyl', '4-meo-butryfentanyl', '6-mddm', 'acryl-fentanyl', 'ah-7921',
	'benzodioxole-fentanyl', 'bromadol', 'butyrfentanyl', 'clonitazene', 'cyclopentyl-fentanyl', 'palfium',
	'dipipanone', 'furanylfentanyl', 'isomethadone', 'ketobemidone', 'ic-26', 'methoxyacetyl-fentanyl',
	'morpheridine', 'mt-45', 'nicomorphine', 'opium', 'parafluorofentanyl', 'pentazocine', 'pst',
	'tetrahydrofuran-fentanyl', 'tilidine', 'u-49900', 'u-51754', 'valerylfentanyl',
	'4-methoxybutyrfentanyl', '4cl-ibf-p-chloro-isobutyrylfentanyl', '6-monoacetylmorphine',
	'7-hydroxymitragynine-7-oh', 'acetorphine', 'acetyldihydrocodeine', 'alfentanil', 'beta-meprodine',
	'bezitramide-burgodin', 'butorphanol', 'carfentanil', 'cychlorphine', 'etonitazene', 'isotonitazene',
	'isotonitazepyne-n-pyrrolidino-isotonitazene-iso-pyne', 'lean', 'levomethorphan', 'lofentanil', 'mgm-15',
	'metonitazene', 'mitragynine', 'n-desethylprotonitazene-ndp', 'protonitazene', 'remifentanil-ultiva',
	'sr-14968', 'sr-17018', 'spirochlorphine-r-6890-spc', 'dipyanone', 'dpp-26', 'etodesnitazene', 'etazene',
	'meperidine', 'remifentanil', '7-hydroxymitragynine',
], true);
register('maois', ['moclobemide', 'phenelzine', 'tranylcypromine', 'isocarboxazid']);
register('maois', [
	'selegiline', 'ayahuasca', 'changa', 'harmaline', 'harmine', 'harmala', 'rasagiline', 'safinamide',
	'linezolid', 'methylene-blue', 'syrian-rue', 'banisteriopsis-caapi',
], true);
register('ssris', ['citalopram', 'escitalopram', 'fluoxetine', 'fluvoxamine', 'paroxetine', 'sertraline']);
register('ssris', ['vilazodone'], true);
register('amphetamines', [
	'amphetamine', 'dextroamphetamine', 'lisdexamfetamine', 'methamphetamine', 'adderall', 'amfetamine',
	'dexamphetamine', 'dexamfetamine', 'dexedrine', 'levoamphetamine', 'metamfetamine', 'vyvanse',
	'adderall-mixed-amphetamine-salts',
]);
register('ghb/gbl', ['ghb', 'gbl', 'ghb-gbl']);
register('ghb/gbl', ['1-4-butanediol', '1-4-bd', '14bd'], true);
register('nbomes', [
	'25b-nbome', '25c-nbome', '25d-nbome', '25i-nbome', '25n-nbome', '25e-nbome', '25g-nbome', '25h-nbome',
	'25ip-nbome', '25p-nbome', '25t-2-nbome', '25t-4-nbome', '2c-b-fly-nbome', '25t-nbome', '2c-t-4-nbome',
	'2c-t-7-nbome',
], true);
register('2c-x', ['2c-b', '2c-c', '2c-d', '2c-e', '2c-i', '2c-p']);
register('2c-x', ['2c-g', '2c-g-5', '2c-ip', '2c-n', '2c-ef', '2c-f-2-5-dimethoxy-4-fluorophenethylamine', '2c-f'], true);
register('2c-t-x', ['2c-t', '2c-t-2', '2c-t-21', '2c-t-7', '2c-t-4'], true);
register('5-meo-xxt', [
	'5-meo-dalt', '5-meo-dipt', '5-meo-dmt', '5-meo-mipt', '5-meo-dpt', '5-meo-eipt', '5-meo-malt',
	'5-meo-met', '5-meo-nipt', '5-meo-pyr-t', 'indapex', '5-meo-tmt',
], true);
register('dox', ['dob', 'doc', 'doi', 'dom', 'doet', 'doip', 'don', 'dopr', 'doef'], true);
register('ketamine', ['esketamine', 's-ketamine'], true);
register('mushrooms', ['truffles', 'psilocybin', 'psilocybin-mushrooms']);
register('mushrooms', ['psilocin'], true);
register('cocaine', ['crack', 'crack-cocaine', 'freebase-cocaine']);
register('cannabis', ['marinol', 'cannabis-thc', 'marijuana', 'thc', 'dronabinol']);
register('dextromethorphan', ['dxm-polistirex', 'dxm', 'dextromethorphan-polistirex']);
register('nitrous', ['nitrous-oxide', 'n2o']);
register('snris', ['venlafaxine', 'desvenlafaxine', 'duloxetine', 'milnacipran', 'levomilnacipran']);
register('first-generation-antihistamines', [
	'diphenhydramine', 'promethazine', 'cyclizine', 'dramamine', 'doxylamine', 'hydroxyzine',
	'chlorpheniramine-chlorpheniramine-maleate', 'meclizine', 'dimenhydrinate', 'chlorpheniramine',
]);
register('first-generation-antihistamines', ['cyproheptadine'], true);
register('tricyclic-antidepressants', ['amitriptyline', 'imipramine', 'clomipramine', 'nortriptyline', 'desipramine', 'doxepin', 'trimipramine']);

export const tripSitMapping = (id: string) => mappings.get(id);

// PW targets are directional: a listing for "X + opioids" can apply to a
// reviewed opioid, but X's other interactions never transfer to a classmate.
const pwTargets = new Map<string, Set<string>>();
const addPwTargets = (target: string, ids: string[]) => {
	for (const id of ids) {
		const targets = pwTargets.get(id) ?? new Set<string>();
		targets.add(target);
		pwTargets.set(id, targets);
	}
};
addPwTargets('25x-nboh', ['25c-nboh', '25e-nboh', '25i-nboh', '25b-nboh', '25cn-nboh']);
addPwTargets('barbiturates', [
	'allobarbital', 'amobarbital', 'barbital', 'hexobarbital', 'pentobarbital', 'phenobarbital',
	'secobarbital', 'thiopental',
]);
addPwTargets('depressants', [
	'alcohol', 'ghb', 'gbl', '1-4-butanediol', 'baclofen', 'carisoprodol', 'eszopiclone', 'gabapentin',
	'pregabalin', 'phenibut', 'f-phenibut', 'methaqualone', 'sonata', 'zaleplon', 'zolpidem', 'zopiclone',
	'noctec', 'chloral-hydrate',
]);
addPwTargets('serotonin-releasers', [
	'mdma', 'mda', '5-apb', '6-apb', '5-mapb', 'mephedrone', 'methylone', 'fenfluramine',
	'phentermine-plus-fenfluramine-phen-fen-fen-phen', '4-mta', '5-it', 'pma', 'pmma', '4-fa', '4-fma',
	'4-cmc', '4-emc', '4-mec', '4-cec', 'methedrone', '4-chloroamphetamine-4-ca-pca', '5-meo-amt', 'mt',
	'amt',
]);
addPwTargets('opioids', ['tramadol']);
addPwTargets('antidepressants', ['bupropion', 'trazodone', 'mirtazapine', 'tianeptine', 'moclobemide', 'phenelzine', 'tranylcypromine']);

for (const [id, { key }] of mappings) {
	switch (key) {
		case 'nbomes':
			addPwTargets('25x-nbome', [id]);
			addPwTargets('nbome', [id]);
			break;
		case 'first-generation-antihistamines':
			addPwTargets('antihistamines', [id]);
			break;
		case 'benzodiazepines':
			addPwTargets('depressants', [id]);
			addPwTargets(key, [id]);
			break;
		case 'opioids':
		case 'amphetamines': case 'maois': case 'ssris': case 'snris': case 'tricyclic-antidepressants':
		case '2c-x': case '2c-t-x': case '5-meo-xxt': case 'dox':
			addPwTargets(key, [id]);
			break;
	}
}
for (const targets of pwTargets.values()) {
	if (targets.has('ssris')) targets.add('ssri');
	if (targets.has('ssris') || targets.has('snris') || targets.has('tricyclic-antidepressants')) targets.add('antidepressants');
	if (targets.has('barbiturates') || targets.has('opioids')) targets.add('depressants');
}

export const pwClassTargets = (id: string): ReadonlySet<string> | undefined => pwTargets.get(id);

// These keys describe families even when a source also lists one as a synonym.
export const classKeys = new Set([
	'stimulants', 'psychedelics', 'dissociatives', 'deliriants', 'antidepressants',
	'ghb/gbl', 'nbomes', 'first-generation-antihistamines',
	...[...pwTargets.values()].flatMap((set) => [...set]),
]);

export const permitsLowClassRating = (id: string, otherId: string, otherKey: string) => {
	const mapping = tripSitMapping(id);
	if (mapping?.warningsOnly) return false;
	// Serotonergic drug labels specifically flag these combinations.
	if (mapping?.key === 'amphetamines' && (otherKey === 'ssris' || otherKey === 'lithium')) return false;
	if (mapping?.key === 'ssris' && otherKey === 'lithium') return false;
	// Disposition of these individual drugs differs from the rest of the class.
	if (id === 'fluvoxamine' && ['caffeine', 'alprazolam', 'diazepam', 'midazolam', 'triazolam'].includes(otherId)) return false;
	if (id === 'fluoxetine' && ['alprazolam', 'diazepam'].includes(otherId)) return false;
	return true;
};
