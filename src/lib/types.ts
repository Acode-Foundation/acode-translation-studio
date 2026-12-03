export type Strings = Record<string, string>;

export type LangFile = {
	/** File name without extension, e.g. `hi-in`. */
	code: string;
	/** File name, e.g. `hi-in.json`. */
	file: string;
	/** Absolute file url (device source only). */
	url?: string;
};

export type SourceKind = "github" | "device";

export type Settings = {
	source: SourceKind;
	owner: string;
	repo: string;
	branch: string;
	path: string;
	token: string;
	deviceFolder: string;
};

export type LangStats = {
	name: string;
	total: number;
	todo: number;
};

export type SubmittedPr = {
	url: string;
	number: number;
	count: number;
	date: number;
};
