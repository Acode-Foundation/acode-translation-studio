import data from "../data/context.json";
import type { Strings } from "./types";

/** How a string is shown in Acode. Produced by scripts/build-context.mjs. */
export type Kind =
	| "button"
	| "description"
	| "dialogMessage"
	| "dialogTitle"
	| "error"
	| "label"
	| "menu"
	| "message"
	| "notification"
	| "notificationTitle"
	| "option"
	| "pageTitle"
	| "placeholder"
	| "section"
	| "setting"
	| "settingInfo"
	| "title"
	| "toast"
	| "tooltip";

export type Usage = {
	file: string;
	line: number;
	kind: Kind;
	/** Key of the string shown with this one, e.g. the title of a dialog. */
	partner?: string;
};

type RawUse = [file: number, line: number, kind: string, partner?: string];

const { commit, files } = data;
const uses = data.uses as unknown as Record<string, RawUse[]>;
const REPO = "Acode-Foundation/Acode";

const KIND_LABEL: Record<Kind, string> = {
	button: "Button",
	description: "Description",
	dialogMessage: "Dialog message",
	dialogTitle: "Dialog title",
	error: "Error message",
	label: "Label",
	menu: "Menu item",
	message: "Message",
	notification: "Notification",
	notificationTitle: "Notification title",
	option: "Option in a list",
	pageTitle: "Page title",
	placeholder: "Input placeholder",
	section: "Section heading",
	setting: "Setting name",
	settingInfo: "Setting description",
	title: "Heading",
	toast: "Toast message",
	tooltip: "Tooltip",
};

export const kindLabel = (kind: Kind): string => KIND_LABEL[kind] ?? "Text";

const AREA_BY_FILE: [RegExp, string][] = [
	[/views\/file-menu/, "File menu"],
	[/views\/menu/, "Main menu"],
	[/views\/file-info/, "File info"],
	[/fileBrowser/, "File browser"],
	[/pages\/plugins?\/|installPlugin|loadPlugins|sidebarApps\/extensions/, "Plugins"],
	[/pages\/sponsor|purchase|rewardedAd|removeAds/, "Sponsor and purchases"],
	[/quickTools/, "Quick tools"],
	[/themeSetting|customTheme|changeTheme|changeEditorTheme/, "Themes"],
	[/sidebarApps\/files|openFolder/, "Files in sidebar"],
	[/searchInFiles/, "Search in files"],
	[/sidebarApps\/notification|notificationManager/, "Notifications"],
	[/cm\/lsp|settings\/lsp/, "Language servers"],
	[/terminal/i, "Terminal"],
	[/backupRestore/, "Backup and restore"],
	[/mainSettings/, "Settings"],
	[/settings\/(\w+?)Settings/, "Settings"],
	[/rateBox/, "Rate Acode"],
	[/dialogs\//, "Dialogs"],
	[/tabContextMenu|editorFile|editorManager|saveFile|openFile|checkFiles/, "Editor tabs and files"],
	[/commandPalette|lib\/commands/, "Command palette"],
	[/searchbar/, "Find and replace"],
	[/lib\/run|devTools/, "Run and preview"],
	[/src\/main\.js/, "Main screen"],
];

/** `fileBrowser` -> `File browser` */
function humanize(name: string): string {
	const words = name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]/g, " ").toLowerCase();
	return words.charAt(0).toUpperCase() + words.slice(1);
}

export function areaOfFile(file: string): string {
	const setting = /settings\/(\w+?)Settings\.js/.exec(file);
	if (setting && !["main", "lsp", "terminal"].includes(setting[1])) {
		return `${humanize(setting[1])} settings`;
	}
	for (const [pattern, area] of AREA_BY_FILE) if (pattern.test(file)) return area;
	const parts = file.split("/");
	const base = parts[parts.length - 1].replace(/\.\w+$/, "");
	return humanize(base === "index" ? parts[parts.length - 2] : base);
}

export function usagesOf(key: string): Usage[] {
	return (uses[key] ?? []).map(([file, line, kind, partner]) => ({
		file: files[file],
		line,
		kind: kind as Kind,
		partner,
	}));
}

export const NAME_KEY = "lang";
export const UNUSED_AREA = "Not found in Acode's code";

export function areaOf(key: string): string {
	if (key === NAME_KEY) return "Language name";
	const first = uses[key]?.[0];
	return first ? areaOfFile(files[first[0]]) : UNUSED_AREA;
}

/** Keys ordered the way they appear in the app, so related strings sit together. */
export function orderByPlace(keys: string[]): string[] {
	const rank = (key: string): [string, number, number] => {
		if (key === NAME_KEY) return ["", 0, 0];
		const first = uses[key]?.[0];
		return first ? [areaOfFile(files[first[0]]), first[0], first[1]] : ["￿", 0, 0];
	};
	const ranks = new Map(keys.map((k) => [k, rank(k)]));
	return [...keys].sort((a, b) => {
		const x = ranks.get(a)!;
		const y = ranks.get(b)!;
		if (x[0] !== y[0]) return x[0] < y[0] ? -1 : 1;
		return x[1] - y[1] || x[2] - y[2];
	});
}

/** Strings closest to this one in the same source file. */
export function neighbours(key: string, en: Strings, limit = 4): string[] {
	const first = uses[key]?.[0];
	if (!first) return [];
	const near: { key: string; distance: number }[] = [];
	for (const [other, list] of Object.entries(uses)) {
		if (other === key || !(other in en)) continue;
		const distances = list.filter((u) => u[0] === first[0]).map((u) => Math.abs(u[1] - first[1]));
		if (distances.length) near.push({ key: other, distance: Math.min(...distances) });
	}
	return near
		.filter((n) => n.distance <= 40)
		.sort((a, b) => a.distance - b.distance)
		.slice(0, limit)
		.map((n) => n.key);
}

const tokens = (text: string) =>
	new Set(text.toLowerCase().replace(/\{\w+\}/g, " ").match(/[a-z]{3,}/g) ?? []);

/** Already translated strings with similar English, to keep wording consistent. */
export function similar(
	key: string,
	en: Strings,
	valueOf: (key: string) => string,
	limit = 3,
): string[] {
	const target = tokens(en[key] ?? "");
	if (!target.size) return [];
	const scored: { key: string; score: number }[] = [];
	for (const [other, text] of Object.entries(en)) {
		if (other === key || other === NAME_KEY || valueOf(other) === text) continue;
		const words = tokens(text);
		let shared = 0;
		for (const word of target) if (words.has(word)) shared++;
		const score = shared / (target.size + words.size - shared || 1);
		if (score >= 0.3) scored.push({ key: other, score });
	}
	return scored
		.sort((a, b) => b.score - a.score)
		.slice(0, limit)
		.map((s) => s.key);
}

export function codeUrl({ file, line }: Usage): string {
	return `https://github.com/${REPO}/blob/${commit}/${file}#L${line}`;
}

const sources = new Map<string, Promise<string[]>>();

/** A few lines of Acode's source around the usage, from the indexed commit. */
export async function loadSnippet({ file, line }: Usage): Promise<{ no: number; text: string }[]> {
	let source = sources.get(file);
	if (!source) {
		source = fetch(`https://raw.githubusercontent.com/${REPO}/${commit}/${file}`).then(async (res) => {
			if (!res.ok) throw new Error(`Could not load the code (${res.status})`);
			return (await res.text()).split("\n");
		});
		sources.set(file, source);
		source.catch(() => sources.delete(file));
	}
	const lines = await source;
	const from = Math.max(0, line - 4);
	const part = lines.slice(from, line + 3);
	const indents = part.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length);
	const cut = indents.length ? Math.min(...indents) : 0;
	return part.map((text, i) => ({ no: from + i + 1, text: text.slice(cut).replace(/\t/g, "  ") }));
}
