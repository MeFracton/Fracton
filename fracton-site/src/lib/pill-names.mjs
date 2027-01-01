import { PHOTO_NAMES } from './pill-photo-names.mjs';

/**
 * One name per pill design. Labs write the same logo in their own language or spelling
 * ("Punisher", "The Punisher", "Punsiher"; "Faraón", "Pharao", "Pharaoh"). Names are only put together here
 * after comparing the labs' photos: "Trip Advisor" and "Eule / Panama" are the same owl, but Kim Jong-Il is not Kim Jong Un.
 * The first name is the one shown. Take it from the labs, in English where one has it; don't invent one.
 */
const SAME_DESIGN = {
	'2CB': '2BC/TRIP',
	'2K Games': '2K|23',
	'500 Euro Note': 'Billete 500€',
	'69 / Tekashi': 'Sixty Nine/69|Tekashi 69|Tekashi69/6ix9ine|6i × 9ine / Tekashi 69|6ix9ine / 69',
	'9 Ball': 'Bola 9',
	'9 mm Bullet': 'Bala 9mm',
	'Abbott': 'Abbot',
	'Ace of Spades': 'As|Ace|Pica|Pik-Ass',
	'Alien': 'Marciano',
	'AMG': 'Mercedes / AMG',
	'Andrew Tate': 'A. Tate',
	'Angel': 'Ángel',
	'Angry Birds': 'Angry Bird|Pájaro',
	'Antifa': 'Antifa / No Cops No Nazis',
	'Apple': 'Apple / Apfel',
	'Armani': 'EA7',
	'Atom': 'Átomo Bitcoin',
	'Audi': 'Audi RS',
	'Bear': 'Oso',
	'Berghain': 'Berghain 2.0|Berghain / 2.0|Berghain/3.0',
	'Big cat with hat': 'Raubkatze mit Hut',
	'BMW': 'BMW M5',
	'Bob-omb': 'Bomb-omb|Supermario bomb',
	'Buddha': 'Buda',
	'Bulbasaur': 'Bulbosaur',
	'Bullet Bill': 'Bala Mario',
	'Bulma / Dragon Ball': 'Bulma / Dragonball',
	'Burger King': 'Burguer King',
	'Bust': 'Busto',
	'Butterfly': 'Mariposa',
	'Cannabis Leaf': 'Marihuana',
	'Capricorn': 'Capricornio',
	'Captain America': 'Capitán América',
	'Cat': 'Gato',
	'Chanel': 'Chanel-Logo',
	'Charmander': 'Glumanda',
	'Chinese Character': 'Letra China',
	'Clouds': 'Cloud',
	'Clover': 'Trebol|Trébol de 4 hojas|Four-leaf clover|Kleeblatt',
	'Coca-Cola': 'Coca-Cola bottle',
	'Cookie Monster / Frog': 'Cookie Monster|Krümelmonster|Monstruo Galletas|Frog|Rana|Frosch',
	'Cross': 'Cruz',
	'Cupid': 'Cupido',
	'Dagobert Duck': 'Dagobert Dollar|Scrooge McDuck',
	'Defqon.1': 'Defqon|Defqon1',
	'DHL': 'DHL Truck|DHL Van',
	'Diamond': 'Diamante|Diamant',
	'Dice': 'Dado|Dados',
	'Dior': 'Christian Dior|Dior/CD',
	'Dog with crown': 'Hund mit Krone',
	'Dolce & Gabbana': 'D & G|Dolce Gabbana',
	'Dollar': 'Dolar',
	'Dolphin': 'Delfin|Dolphin Head',
	'Dom Pérignon': 'Botella de Champagne|M Shield',
	'Donald Duck': 'Pato Donald',
	'Doraemon': 'Doraimon',
	'Dragon Ball': 'Dragonball',
	'Ducati': 'Ducatti',
	'Duracell': 'Batterie',
	'Eagle': 'Águila',
	'Elephant': 'Elefante|Elefant',
	'F1': 'Formula 1',
	'Face': 'Cara',
	'Fanta': 'Fanta / Stern',
	'FC Barcelona': 'Barça',
	'Female Symbol': 'Simbolo femenino',
	'Fendi': 'Fendi Roma',
	'FIFA World': 'FIA World',
	'Flugel': 'Wings',
	'Freezer / Dragon Ball': 'Dragon Ball - Freezer|Freezer|Freezer Dragonball',
	'Gas Mask': 'Gasmaske|Gas mask / Skull|Gasmaske / Skull|F-Zero',
	'Gecko': 'Gecko / Eidechse',
	'Ghost': 'Fantasma|Geist|Spirit',
	'Goku / Dragon Ball': 'Dragon Ball - Goku',
	'Goomba / 1UP': 'Goomba|Gumba / 1UP|Goomba / 1 Up|Goomba / 1-UP',
	'Grenade': 'Granada|Handgranate',
	'Grim Reaper': 'Reaper|Sensenmann|Totenkopf / Reaper',
	'Guy Fawkes / Anonymous': 'Anonymous|Anonymous mask|Guy Fawkes mask|V de vendetta|Guy Fawkes|Máscara',
	'Hand': 'Mano|Manos',
	'Heart': 'Corazón|Love|Herz',
	'Heineken': 'Heinken|Heinecken',
	'Heisenberg': 'Heissenberg',
	'Hello Kitty': 'Kitty',
	'Hermès': 'Hermes|Hermès Paris',
	'Hexagon': 'Héxagono',
	'Homer Simpson': 'Homer',
	'I Love Ibiza': 'We love Ibiza- Amnesia|We love Ibiza- Ushuaia',
	'Illuminati': 'Iluminati|Gorka.in',
	'Inner Sinner / Cerberus': 'Inner/Sinner Cerberus|Cerberus',
	'Iron Man': 'Ironman',
	'Jack Skellington': 'Nightmare before Christmas',
	'Jean Paul Gaultier': 'Jean Paul Gautier',
	'Just Eat': 'Lieferando',
	'Kangaroo': 'Canguro',
	'Kenzo / Tiger': 'Kenzo|Kenzo lion|Tiger/Kenzo|Tiger|Tigre',
	'Kim Jong Un': 'Kim Jong Un / K-J-U',
	'La Casa de Papel': 'La casa del papel|Casa de Papel Mask|Mask from Money Heist|Casa de papel|Casa del Papel',
	'Ladybug': 'Mariquita',
	'Lego': 'Lego / 0937',
	'Levi’s': 'Levis',
	'Li-Ion': 'Li-Ion +',
	'Lightning': 'Rayo',
	'Lion': 'León',
	'Lips': 'Labios',
	'Louis Vuitton': 'Louis Vuitton LV|Luis Vuitton|Louis Vuitton Pattern/Plugs|Louis Vuitton Logo',
	'M&M’s': 'M&M|M&MS|MM\'s',
	'Majin Boo / Dragon Ball': 'Majin Boo',
	'Majora’s Mask / Zelda': 'Zelda|Majora\'s Mask / Zelda|Majoras Mask / Zelda',
	'Maple Leaf / Dsquared': 'Ahornblatt / D2',
	'Marshmello': 'Marshmellow|Marshmello / Apple|Marshmellow / Apple',
	'Marvel': 'Marvel - Black widow|Marvel - Bucky|Marvel - Elektra|Marvel - Marvel|Marvel - Nick Fury|Marvel - Wolverine|Marvel -Shocker|Marvel / Beast|Marvel / Captain America|Marvel / Carnage|Marvel / Cyclops|Marvel / Daredevil|Marvel / DR. OCTOPUS|Marvel / Hawkeye|Marvel / Juggernaut|Marvel / Scorpion|MARVEL / SHE HULK|Marvel / Thanos|MARVEL / THING|Marvel/ Amsterdam|Marvel/MS Marvel|Marvel / Nightcrawler|Marvel / Ant-Man|Marvel Hammerhead|Marcel/Beast',
	'Maserati': 'Masserati|Maserati „300 mg“|Maseratti',
	'McDonald’s': 'McDonalds|McDonalds fries',
	'Mickey Mouse': 'Micky Mouse',
	'Moneybag': 'Doller',
	'Monkey with Headphones': 'Monkey with Headphone|Mono con auriculares|Mono con auricular',
	'Moon': 'Crescent moon',
	'Mortal Kombat': 'Mortal Combat',
	'Mushroom / 1UP': '1 UP|1up|Mushroom|Seta|Pilz|Toad|Super Mario Mushroom|Super Mario Pilz|Super Mario / Pilz',
	'Music On': 'Flecha',
	'Muten Roshi / Dragon Ball': 'Muten Roshi|Muten-Roshi|Muten-Roshi / Dragon Ball|Master Roshi|Master Roshi / Dragonball|Dragonball Z',
	'My Brand / Skull': 'My Brand|Skull / My Brand|Skull|Calavera|Totenkopf|Totenkopf / My Brand|Totenkopf / Mybrand|Totenkopf / Mb Mybrand',
	'NASA': 'Nasa / Trip|NASA / 2C8|Trip / 2BC|Trip',
	'Nespresso': 'Nespresso / Ristretto|Nespresso / Roma',
	'New York Yankees': 'NY Yankees',
	'Nike': 'Nike Air|Nike Dunk',
	'Octopus': 'Pulpo',
	'Off-Road Car': 'Coche todoterreno',
	'One Million': 'From zero to 1 million',
	'Onlyfans': 'Only Fans',
	'Owl / Panama': 'Búho-Panama|Panama|Owl|Búho|Eule|Eule / Panama|Eule / Panama 2.0|Eule / Panama Stern|Eule / Panama, Stern|Trip Advisor',
	'Pac-Man': 'ComeCocos',
	'Pacha / Cherry': 'Cherry|Cherries|Cereza|Pacha|Pacha Ibiza',
	'Palm Tree': 'Palmera',
	'Panther': 'Pantera',
	'Patek Philippe': 'Patek Philippe Geneve|Patek Phiippe|Patek Phillipe',
	'Pegasus': 'Horse head|Pferd / Pegasus',
	'Pharaoh': 'Pharoah|Faraón|Pharao|Pharaoh / Warning Pharaoh',
	'Philipp Plein': 'Philip Plein|Phillip Plein|Philipp Plein / Skull|Skull / Philipp Plein|Philipp Pein|Philipp Plein / Totenkopf',
	'Pineapple': 'Piña|Ananas',
	'Pink Panther': 'Pantera rosa',
	'Pistol': 'Pistola|Pistole',
	'Plata o Plomo': 'Plata y Plomo|Plata-Plomo|Silver or Lead',
	'Plusle': 'Picachu|Plulse|Plusle / Pokemon',
	'Poledance': 'Poledance / fuck me',
	'Poop Emoji': 'Emoji Kothaufen',
	'Pop Smoke': 'Shooting Star/Pop Smoke Logo',
	'Prada': 'Prada Holland',
	'Punisher': 'Punsiher|Phunisher',
	'Pyramid': 'Pirámide',
	'Q-Dance': 'QDance|Dance',
	'Question Mark': 'Interrogante',
	'Rabbit': 'Hase',
	'Radioactive': 'Radioactividad',
	'Red Bull': 'Redull|Redbull/broken piece back Red Bull|Red Buli|Red Bull / Your energy tonight',
	'Reichsadler': 'III Reich|Imperial Eagle|Reichsadler with Hakenkreuz',
	'Rhombus': 'Rombo',
	'Rick and Morty': 'Multicoloured Rick and Morty|Morty|Rick Sanchez',
	'Rocket': 'Rakete',
	'Rockstar Energy': 'Rock Star|Rockstar',
	'Rolex': 'Rolex grey: Rolex|Rolex-Crown|Corona',
	'Rooster': 'Gallo / Rooster',
	'Route 66': 'Ruta 66',
	'Santa Claus': 'Samichlaus|Weihnachtsmann',
	'Satan Sinner': 'Satan-Sinner|Búfalo',
	'Saw': 'Saw-mask|Jigsaw',
	'Seashell': 'Concha',
	'Sesame Street': 'Barrio Sésamo',
	'Shark': 'Tiburón',
	'Shield': 'Escudo',
	'Shy Guy': 'Shyguy',
	'Signal / Callsecure': 'Signal|Call Secure / Signal',
	'Smiley': 'Emoticono',
	'Smurf': 'Pitufo',
	'Snake': 'Serpiente',
	'Snorlax': 'Pokemon Relaxo|Relaxo',
	'Soundcloud': 'Nube|Sound Cloud',
	'SpaceX': 'Space X',
	'Spartan': 'Espartano|Gladiator',
	'SpongeBob': 'Bob Esponja|SpongeBob Schwammkopf',
	'Squid Game': 'El juego del calamar',
	'Squirtle': 'Pokemon Shiggy|Shiggy',
	'Star': 'Estrella|Stern|Gelber Stern',
	'Stewie Griffin': 'Stewie',
	'Stormtrooper': 'Tropper',
	'Strawberry': 'Fresa|Erdbeere',
	'Sun': 'Sol',
	'Sunrise': 'Amanecer',
	'Super Mario': 'Mario|Mario Bros',
	'Tasmanian Devil': 'Tasmaniac',
	'Teletubby': 'Teletubi',
	'The North Face': 'North Face|THE 2C-B FACE / 10',
	'The Simpsons': 'Simpson',
	'Three Wise Monkeys': 'Three Wise Monkeys / No Speak|Monkey / no hear|Monkey No See|Mono de Whatsapp|Affe No See|Three Wise Monkeys no hear|Three Wise Monkeys no see|Three Wise Monkeys no speak|Three Wise Monkeys / No Hear|Three Wise Monkeys / No See',
	'Tingle / Zelda': 'Tingle / Zelda Triforce|Zelda Tingle|Triforce Zelda|The Legend of Zelda/Deku',
	'Tomorrowland': 'Tomorrow Land',
	'Transformers': 'Transformer',
	'Transformers Monkey': 'Transformers Affe|Black Bananas',
	'Triangle': 'Triángulo',
	'Trump': 'Donald Trump|Trump 2024',
	'Tulip': 'Tulipán|Tulpe',
	'Turntable': 'Tocadiscos',
	'Turtle': 'Tortuga',
	'Uber': 'Uber eats',
	'Under Armour': 'Underarmour',
	'Unicorn': 'Unicornio',
	'Vienna Coat of Arms': 'Vienna Oida',
	'Viking': 'Wikinger',
	'Virgin Galactic': 'Virgin|Galactic',
	'Vodafone SIM': 'SIM Card|SIM|Tarjeta Sim|Vodafone|SIM-Karte',
	'Volkswagen': 'VW',
	'VW Bus': 'VW Bulli',
	'Warner Bros': 'Warner Brothers|Warner Bros Logo',
	'Wednesday': 'Miércoles',
	'Wickr': 'Wickr / Signal|Wickr - Telegram',
	'Windmill': 'Molino de Viento',
	'Wolf': 'Lobo|Purple Wolf',
	'Xanax': 'XANAX',
	'XXX Amsterdammertje': 'Faro',
	'Yin Yang': 'Ying Yang',
	'Yu-Gi-Oh': 'Yugioh|Millennium Puzzle',
	'Zebra': 'Cebra',
	'Zelda Moon': 'Luna|The Legend Of Zelda/Luna|The Legend of Zelda/Majora\'s mask|Moon / Zelda|Zelda Moon Face|Zelda Mondgesicht',
};

/** Not a design: "other", powder, a shape without a logo, or just what the lab found. */
const NO_DESIGN = new Set('otros|other|vorhanden|brokenpiece|polvo|pill|shape|square|noactivesubstance|registrada|new|ribbon|pimple|oxycodone|m30oxycodone|rilmazafon|2cbpill|amphetamineinxtc|amphetamineandcaffeine|odesmethyltramadol|flualprazolamandmeclonazepam'.split('|'));

const COLOUR = /^(?:(?:pale|light|dark|blue|green|pink|yellow|orange|purple|white|grey|gray|brown|roze|multicoloured)\s+(?:(?:and|&)\s+)?)+(?=\S)/iu;
const keyOf = (name) => name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/gu, '')
	.replace(/^(?:the|el|la)\s+/u, '').replace(/\blogo\b/gu, '').replace(/&/gu, 'and').replace(/[^a-z0-9]+/gu, '');
const slugOf = (name) => name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f’']/gu, '').replace(/&/gu, ' and ').replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');

const nameByKey = new Map();
for (const [name, others] of Object.entries(SAME_DESIGN)) for (const other of [name, ...others.split('|')]) nameByKey.set(keyOf(other), name);

/** What a lab adds to a logo that says nothing about the logo: "/ NL", "/ 2cb", "/ 200 mg", "/broken piece". */
const EXTRA = /^(?:nl\*?|broken piece.*|2[\s-]?c-?\s?b|cb|(?:nl\s+)?\d+\s*mg)$/iu;

/** { key, slug, name, known, colour? } of the design a reported name means, or null. `colour` is "Pale green" of "Pale green Rolex". */
export const pillNameFor = (reported) => {
	const parts = String(reported || '').replace(/["“”„]/gu, '').split(/\s*[/|]\s*/u).map((part) => part.replace(/\s+/gu, ' ').trim()).filter((part) => part && !EXTRA.test(part));
	const text = parts.join(' / ').replace(/\s+(?:NL|\d+\s*mg)$/iu, '').replace(/(?<=\p{L}{3})\s+2-?C-?B$/iu, '');
	// "Pink Panther" is a name; "Blue Punisher" is a blue Punisher.
	const plain = text.replace(COLOUR, '');
	const whole = nameByKey.get(keyOf(text));
	const known = whole || nameByKey.get(keyOf(plain));
	const colour = whole || plain === text ? '' : text.slice(0, -plain.length).trim();
	const name = known || plain;
	const key = keyOf(name);
	const slug = slugOf(name);
	return key.length < 2 || !slug || (!known && (NO_DESIGN.has(key) || !/\p{L}.*\p{L}|\d{3}/u.test(name))) ? null : { key, slug: slug.slice(0, 60), name, known: Boolean(known), ...(colour ? { colour } : {}) };
};

/** Titles that say what was found, or that there was no logo to report. */
const NO_LOGO = /^(?:no|sin|without|kein)\s(?:logo|imprint)|^(?:logo|unknown|unidentified|round|tablets?|pills?|thai pill|untitled|xtc|mdma|synthesis)\b|[,+]|\bwith\b/iu;
/** The design in a report's title, plus what the lab wrote: "NASA / 2cb (2C-B)", "Punisher, MDMA contaminated with Caffeine", "XTC (Punisher)". */
export const logoInTitle = (title) => {
	const text = String(title || '');
	const reported = (/^(?:XTC|MDMA-pill)\s*\(([^)]+)\)/iu.exec(text)?.[1] || text)
		.replace(/\s+sold as\b.*$/iu, '')
		.replace(/,\s*(?:sold as|contaminated|(?:not )?high-dose|2C-?B|MDMA|warning)\b.*$/iu, '')
		.replace(/\s*\(.*$/u, '')
		.trim();
	const design = reported && reported.length <= 40 ? pillNameFor(reported) : null;
	return design && (design.known || !NO_LOGO.test(reported)) ? { ...design, reported } : null;
};

const photoNames = new Map(Object.entries(PHOTO_NAMES).flatMap(([name, codes]) => codes.split(' ').map((code) => [code, name])));
/**
 * The design of a sample by its share code and title; what a person read from the photo goes first. `photoLogo` is what
 * the server read from it (`pillLogo`), for when the lab gave no name.
 */
export const logoOf = (code, title, photoLogo = '') => {
	const name = photoNames.get(code) || photoLogo;
	return name ? { key: keyOf(name), slug: slugOf(name), name, known: true, reported: name, byPhoto: true } : logoInTitle(title);
};
