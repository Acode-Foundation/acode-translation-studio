import type { Strings } from "./types";

export const SOURCE_CODE = "en-us";
export const PLACEHOLDER = /\{[A-Za-z0-9_]+\}/g;

export function placeholders(text: string): string[] {
	return [...new Set(text.match(PLACEHOLDER) ?? [])];
}

export type Row = {
	key: string;
	en: string;
	/** Value currently in the repository (falls back to English if missing). */
	base: string;
	/** Raw text the translator typed, or undefined if untouched. */
	draft: string | undefined;
	/** Value that will be written to the file. */
	value: string;
	/** What the input box shows. Untranslated strings show an empty box. */
	display: string;
	edited: boolean;
	todo: boolean;
	issues: string[];
};

export function computeRow(
	key: string,
	en: Strings,
	base: Strings,
	draft: Strings,
	reviewed: Set<string>,
): Row {
	const enText = en[key] ?? "";
	const baseText = base[key] ?? enText;
	const hasDraft = key in draft;
	const draftText = hasDraft ? draft[key] : undefined;
	const value = resolveValue(enText, baseText, draftText);
	const display =
		draftText !== undefined
			? draftText
			: baseText === enText && !reviewed.has(key)
				? ""
				: baseText;

	return {
		key,
		en: enText,
		base: baseText,
		draft: draftText,
		value,
		display,
		edited: hasDraft && value !== baseText,
		todo: value === enText && !reviewed.has(key),
		issues: findIssues(enText, value, draftText),
	};
}

export function resolveValue(
	en: string,
	base: string,
	draft: string | undefined,
): string {
	if (draft === undefined) return base;
	return draft.trim() === "" ? en : draft;
}

function findIssues(
	en: string,
	value: string,
	draft: string | undefined,
): string[] {
	const issues: string[] = [];
	if (value === en) {
		if (draft !== undefined && draft.trim() === "" && en !== "") {
			issues.push("Empty: English will be used");
		}
		return issues;
	}

	const enPh = placeholders(en);
	const valPh = placeholders(value);
	const missing = enPh.filter((p) => !valPh.includes(p));
	const extra = valPh.filter((p) => !enPh.includes(p));
	if (missing.length) issues.push(`Missing ${missing.join(", ")}`);
	if (extra.length) issues.push(`Unknown ${extra.join(", ")}`);
	if (/^\s/.test(en) && !/^\s/.test(value)) {
		issues.push("English starts with a space");
	}
	if (/\s$/.test(en) && !/\s$/.test(value)) {
		issues.push("English ends with a space");
	}
	return issues;
}

/**
 * Decide what to store when the translator types `text` for `key`.
 * Returns `undefined` when the text matches the repository, so the draft is dropped.
 */
export function draftFor(
	en: string,
	base: string,
	text: string,
): string | undefined {
	if (text === base) return undefined;
	if (text.trim() === "" && base === en) return undefined;
	return text;
}

export type BuildResult = {
	text: string;
	data: Strings;
	applied: string[];
	added: string[];
	removed: string[];
};

/**
 * Apply drafts on top of the latest language file and sync it with English,
 * mirroring `npm run lang check fix` so CI passes.
 */
export function buildFile(
	en: Strings,
	latest: Strings,
	draft: Strings,
): BuildResult {
	const out: Strings = {};
	const applied: string[] = [];
	const added: string[] = [];
	const removed: string[] = [];

	for (const key of Object.keys(latest)) {
		if (!(key in en)) {
			removed.push(key);
			continue;
		}
		out[key] = latest[key];
	}

	for (const key of Object.keys(en)) {
		if (!(key in out)) {
			out[key] = en[key];
			added.push(key);
		}
	}

	for (const [key, raw] of Object.entries(draft)) {
		if (!(key in en)) continue;
		const next = resolveValue(en[key], out[key], raw);
		if (next !== out[key]) {
			out[key] = next;
			applied.push(key);
		}
	}

	return {
		text: `${JSON.stringify(out, null, "\t")}\n`,
		data: out,
		applied,
		added,
		removed,
	};
}

export function countTodo(en: Strings, lang: Strings): number {
	let todo = 0;
	for (const key of Object.keys(en)) {
		if (!(key in lang) || lang[key] === en[key]) todo++;
	}
	return todo;
}

export function parseStrings(text: string): Strings {
	const data = JSON.parse(text);
	if (!data || typeof data !== "object" || Array.isArray(data)) {
		throw new Error("Not a language file");
	}
	return data as Strings;
}
