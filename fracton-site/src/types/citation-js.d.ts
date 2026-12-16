declare module 'citation-js' {
	type BibliographyOptions = {
		format: 'html' | 'text';
		template?: string;
		lang?: string;
		asEntryArray?: boolean;
	};

	type CitationTemplateRegistry = {
		has(name: string): boolean;
		add(name: string, template: string): void;
	};

	export default class Cite {
		static plugins: {
			config: {
				get(name: '@csl'): { templates: CitationTemplateRegistry };
			};
		};

		constructor(data?: unknown);
		format(type: 'bibliography', options: BibliographyOptions): unknown;
	}
}
