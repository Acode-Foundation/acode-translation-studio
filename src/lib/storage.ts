import type { LangStats, Settings, Strings, SubmittedPr } from "./types";

const PREFIX = "acode-translation-studio:";

function read<T>(key: string, fallback: T): T {
	try {
		const raw = localStorage.getItem(PREFIX + key);
		return raw ? (JSON.parse(raw) as T) : fallback;
	} catch {
		return fallback;
	}
}

function write(key: string, value: unknown): void {
	try {
		if (value === undefined) localStorage.removeItem(PREFIX + key);
		else localStorage.setItem(PREFIX + key, JSON.stringify(value));
	} catch {
		// Storage full or unavailable: drafts stay in memory for this session.
	}
}

export const DEFAULT_SETTINGS: Settings = {
	source: "github",
	owner: "Acode-Foundation",
	repo: "Acode",
	branch: "main",
	path: "src/lang",
	token: "",
	deviceFolder: "",
};

export function loadSettings(): Settings {
	return { ...DEFAULT_SETTINGS, ...read<Partial<Settings>>("settings", {}) };
}

export function saveSettings(settings: Settings): void {
	write("settings", settings);
}

/** Drafts are unsent edits: key -> new value. */
export function loadDraft(code: string): Strings {
	return read<Strings>(`draft:${code}`, {});
}

export function saveDraft(code: string, draft: Strings): void {
	write(`draft:${code}`, Object.keys(draft).length ? draft : undefined);
}

export function draftCount(code: string): number {
	return Object.keys(loadDraft(code)).length;
}

/** Keys the translator confirmed are correct even though they match English. */
export function loadReviewed(code: string): string[] {
	return read<string[]>(`reviewed:${code}`, []);
}

export function saveReviewed(code: string, keys: string[]): void {
	write(`reviewed:${code}`, keys.length ? keys : undefined);
}

export type StatsCache = { time: number; stats: Record<string, LangStats> };

export function loadStatsCache(sourceId: string): StatsCache {
	const cache = read<Partial<StatsCache>>(`stats:${sourceId}`, {});
	// Version 1.0.0 stored the stats without a timestamp.
	return cache.stats && cache.time ? { time: cache.time, stats: cache.stats } : { time: 0, stats: {} };
}

export function saveStatsCache(sourceId: string, cache: StatsCache): void {
	write(`stats:${sourceId}`, cache);
}

export function loadPrs(code: string): SubmittedPr[] {
	return read<SubmittedPr[]>(`prs:${code}`, []);
}

export function addPr(code: string, pr: SubmittedPr): void {
	write(`prs:${code}`, [pr, ...loadPrs(code)].slice(0, 10));
}

export function clearAllDrafts(): void {
	try {
		for (const key of Object.keys(localStorage)) {
			if (
				key.startsWith(`${PREFIX}draft:`) ||
				key.startsWith(`${PREFIX}reviewed:`)
			) {
				localStorage.removeItem(key);
			}
		}
	} catch {
		// ignore
	}
}
