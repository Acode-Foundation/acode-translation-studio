import { useEffect, useState } from "preact/hooks";
import { createSource, type Source } from "./source";
import {
	clearAllDrafts,
	loadDraft,
	loadReviewed,
	loadSettings,
	loadStatsCache,
	saveDraft,
	saveReviewed,
	saveSettings,
	saveStatsCache,
} from "./storage";
import { countTodo, draftFor, parseStrings, SOURCE_CODE } from "./strings";
import type { LangFile, LangStats, Settings, Strings } from "./types";

/**
 * One store shared by the sidebar app and every editor tab. They are separate
 * Preact roots, so state cannot live in a component.
 */

export type Workspace = {
	lang: LangFile;
	name: string;
	en: Strings;
	base: Strings;
	draft: Strings;
	reviewed: Set<string>;
};

type State = {
	settings: Settings;
	source: Source;
	langs: LangFile[] | null;
	en: Strings | null;
	stats: Record<string, LangStats>;
	error: string | null;
	loading: boolean;
	workspaces: Record<string, Workspace>;
};

const STATS_MAX_AGE = 6 * 60 * 60 * 1000;

const settings = loadSettings();
const source = createSource(settings);

let state: State = {
	settings,
	source,
	langs: null,
	en: null,
	stats: loadStatsCache(source.id).stats,
	error: null,
	loading: false,
	workspaces: {},
};

const listeners = new Set<() => void>();
const files = new Map<string, Promise<Strings>>();
const saveTimers = new Map<string, number>();
let generation = 0;
let started = false;

function set(patch: Partial<State>): void {
	state = { ...state, ...patch };
	for (const listener of [...listeners]) listener();
}

export const getState = (): State => state;

export function useStore(): State {
	const [, update] = useState({});
	useEffect(() => {
		const listener = () => update({});
		listeners.add(listener);
		listener(); // catch changes made between render and effect
		return () => {
			listeners.delete(listener);
		};
	}, []);
	return state;
}

function readLang(lang: LangFile): Promise<Strings> {
	let file = files.get(lang.code);
	if (!file) {
		file = state.source.read(lang).then(parseStrings);
		files.set(lang.code, file);
		file.catch(() => files.delete(lang.code));
	}
	return file;
}

function statsFor(code: string, en: Strings, data: Strings): LangStats {
	return { name: data.lang || code, total: Object.keys(en).length, todo: countTodo(en, data) };
}

/** Load languages once, the first time the user looks at them. */
export function start(): void {
	if (!started) void reload();
}

export async function reload(force = false): Promise<void> {
	started = true;
	const run = ++generation;
	const { source } = state;
	const cache = loadStatsCache(source.id);
	files.clear();
	set({ loading: true, error: null, stats: cache.stats });

	try {
		const list = await source.list();
		const enLang = list.find((l) => l.code === SOURCE_CODE);
		if (!enLang) throw new Error(`${SOURCE_CODE}.json was not found`);
		const en = await readLang(enLang);
		if (run !== generation) return;

		const langs = list.filter((l) => l.code !== SOURCE_CODE);
		set({ langs, en });
		for (const [code, ws] of Object.entries(state.workspaces)) {
			const lang = langs.find((l) => l.code === code);
			if (!lang) continue;
			readLang(lang).then(
				(base) => run === generation && patchWorkspace(code, { lang, en, base, name: base.lang || ws.name }),
				() => {}, // Keep what the open tab already has.
			);
		}

		const stale = force || source.kind === "device" || Date.now() - cache.time > STATS_MAX_AGE;
		const queue = langs.filter((l) => stale || !cache.stats[l.code]);
		const worker = async () => {
			for (let lang = queue.shift(); lang; lang = queue.shift()) {
				try {
					const data = await readLang(lang);
					if (run !== generation) return;
					set({ stats: { ...state.stats, [lang.code]: statsFor(lang.code, en, data) } });
				} catch {
					// Keep the cached numbers for this language.
				}
			}
		};
		const refreshed = queue.length > 0;
		await Promise.all(Array.from({ length: 6 }, worker));
		if (run !== generation) return;
		if (refreshed) saveStatsCache(source.id, { time: stale ? Date.now() : cache.time, stats: state.stats });
	} catch (e) {
		if (run === generation) set({ error: e instanceof Error ? e.message : String(e) });
	} finally {
		if (run === generation) set({ loading: false });
	}
}

/** Read other languages so a translator can compare. */
export async function readOthers(key: string, exclude: string, limit = 4) {
	const { langs, stats, en } = state;
	if (!langs || !en) return [];
	const best = langs
		.filter((l) => l.code !== exclude && stats[l.code])
		.sort((a, b) => stats[a.code].todo - stats[b.code].todo)
		.slice(0, limit + 4);
	const all = await Promise.allSettled(best.map(readLang));
	const out: { code: string; name: string; text: string }[] = [];
	all.forEach((result, i) => {
		if (result.status !== "fulfilled") return;
		const text = result.value[key];
		if (text && text !== en[key]) out.push({ code: best[i].code, name: stats[best[i].code].name, text });
	});
	return out.slice(0, limit);
}

export async function openWorkspace(lang: LangFile): Promise<Workspace> {
	const open = state.workspaces[lang.code];
	if (open) return open;
	const { en } = state;
	if (!en) throw new Error("Languages are still loading");
	const base = await readLang(lang);
	const ws: Workspace = {
		lang,
		name: base.lang || lang.code,
		en,
		base,
		draft: loadDraft(lang.code),
		reviewed: new Set(loadReviewed(lang.code)),
	};
	set({ workspaces: { ...state.workspaces, [lang.code]: ws } });
	return ws;
}

export function closeWorkspace(code: string): void {
	flush(code);
	const { [code]: _closed, ...workspaces } = state.workspaces;
	set({ workspaces });
}

function patchWorkspace(code: string, patch: Partial<Workspace>): void {
	const ws = state.workspaces[code];
	if (ws) set({ workspaces: { ...state.workspaces, [code]: { ...ws, ...patch } } });
}

function flush(code: string): void {
	window.clearTimeout(saveTimers.get(code));
	saveTimers.delete(code);
	const ws = state.workspaces[code];
	if (ws) saveDraft(code, ws.draft);
}

export function flushAll(): void {
	for (const code of Object.keys(state.workspaces)) flush(code);
}

export function setDraft(code: string, draft: Strings): void {
	patchWorkspace(code, { draft });
	window.clearTimeout(saveTimers.get(code));
	saveTimers.set(
		code,
		window.setTimeout(() => flush(code), 250),
	);
}

export function editString(code: string, key: string, text: string): void {
	const ws = state.workspaces[code];
	if (!ws) return;
	const en = ws.en[key] ?? "";
	const next = draftFor(en, ws.base[key] ?? en, text);
	const draft = { ...ws.draft };
	if (next === undefined) delete draft[key];
	else draft[key] = next;
	setDraft(code, draft);
}

export function revertString(code: string, key: string): void {
	const ws = state.workspaces[code];
	if (!ws) return;
	const { [key]: _reverted, ...draft } = ws.draft;
	setDraft(code, draft);
}

export function keepEnglish(code: string, key: string, keep: boolean): void {
	const ws = state.workspaces[code];
	if (!ws) return;
	const reviewed = new Set(ws.reviewed);
	if (keep) reviewed.add(key);
	else reviewed.delete(key);
	saveReviewed(code, [...reviewed]);
	patchWorkspace(code, { reviewed });
}

/** The language file was written to disk: it becomes the new starting point. */
export function markSaved(code: string, text: string): void {
	const ws = state.workspaces[code];
	if (!ws) return;
	const base = parseStrings(text);
	files.set(code, Promise.resolve(base));
	setDraft(code, {});
	patchWorkspace(code, { base });
	set({ stats: { ...state.stats, [code]: statsFor(code, ws.en, base) } });
}

export function updateSettings(next: Settings): void {
	saveSettings(next);
	const created = createSource(next);
	const moved = created.id !== state.source.id;
	// A device source remembers the file urls it listed, so keep it when unchanged.
	const source = !moved && created.kind === "device" ? state.source : created;
	set({ settings: next, source });
	if (moved) {
		set({ langs: null, en: null, stats: {} });
		void reload();
	}
}

export function clearDrafts(): void {
	for (const timer of saveTimers.values()) window.clearTimeout(timer);
	saveTimers.clear();
	clearAllDrafts();
	const workspaces: Record<string, Workspace> = {};
	for (const [code, ws] of Object.entries(state.workspaces)) {
		workspaces[code] = { ...ws, draft: {}, reviewed: new Set() };
	}
	set({ workspaces });
}
