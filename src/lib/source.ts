import { fs } from "./acode";
import { SOURCE_CODE } from "./strings";
import type { LangFile, Settings } from "./types";

export type Source = {
	id: string;
	label: string;
	detail: string;
	kind: Settings["source"];
	list(): Promise<LangFile[]>;
	read(lang: LangFile): Promise<string>;
	write?(lang: LangFile, text: string): Promise<void>;
};

export function createSource(settings: Settings): Source {
	return settings.source === "device" && settings.deviceFolder
		? deviceSource(settings.deviceFolder)
		: githubSource(settings);
}

function isLangFile(name: string): boolean {
	return /^[a-z]{2,3}(-[a-z0-9]+)*\.json$/i.test(name);
}

function toLang(file: string, url?: string): LangFile {
	return { code: file.replace(/\.json$/i, ""), file, url };
}

function sortLangs(list: LangFile[]): LangFile[] {
	return list.sort((a, b) => a.code.localeCompare(b.code));
}

export function githubHeaders(token?: string): HeadersInit {
	const headers: Record<string, string> = {
		Accept: "application/vnd.github+json",
		"X-GitHub-Api-Version": "2022-11-28",
	};
	if (token) headers.Authorization = `Bearer ${token}`;
	return headers;
}

function githubSource(s: Settings): Source {
	const repo = `${s.owner}/${s.repo}`;
	const dir = s.path.replace(/^\/+|\/+$/g, "");
	const ref = s.branch.split("/").map(encodeURIComponent).join("/");
	const raw = (file: string) =>
		`https://raw.githubusercontent.com/${repo}/${ref}/${dir}/${file}`;

	return {
		id: `github:${repo}@${s.branch}/${dir}`,
		label: repo,
		detail: s.branch,
		kind: "github",
		async list() {
			const res = await fetch(
				`https://api.github.com/repos/${repo}/contents/${dir}?ref=${encodeURIComponent(s.branch)}`,
				{ headers: githubHeaders(s.token) },
			);
			if (res.ok) {
				const items = (await res.json()) as { name: string; type: string }[];
				return sortLangs(
					items
						.filter((i) => i.type === "file" && isLangFile(i.name))
						.map((i) => toLang(i.name)),
				);
			}
			// API rate limited (60/h without a token): read the language map instead.
			const fallback = await fetch(
				`https://raw.githubusercontent.com/${repo}/${ref}/src/lib/lang.js`,
			);
			if (!fallback.ok) {
				throw new Error(
					res.status === 403
						? "GitHub rate limit reached. Add a token in Settings or try again later."
						: `Could not list languages (${res.status}).`,
				);
			}
			const text = await fallback.text();
			const codes = [...text.matchAll(/^\t"([a-z0-9-]+)":\s*\{/gim)].map((m) => m[1]);
			if (!codes.length) throw new Error("Could not list languages.");
			return sortLangs(codes.map((c) => toLang(`${c}.json`)));
		},
		async read(lang) {
			const res = await fetch(raw(lang.file), { cache: "no-store" });
			if (!res.ok) throw new Error(`Could not load ${lang.file} (${res.status})`);
			return res.text();
		},
	};
}

function deviceSource(folderUrl: string): Source {
	let path = folderUrl;
	try {
		path = decodeURIComponent(folderUrl);
	} catch {
		// Not percent-encoded.
	}
	const name = path.split(/[/:]/).filter(Boolean).pop() ?? folderUrl;
	const urls = new Map<string, string>();
	const urlOf = (lang: LangFile) => {
		const url = lang.url ?? urls.get(lang.file);
		if (!url) throw new Error(`${lang.file} not found in this folder`);
		return url;
	};
	return {
		id: `device:${folderUrl}`,
		label: name,
		detail: "Device folder",
		kind: "device",
		async list() {
			const entries = await fs(folderUrl).lsDir();
			const langs = entries
				.filter((e) => e.isFile && isLangFile(e.name))
				.map((e) => toLang(e.name, e.url));
			for (const l of langs) if (l.url) urls.set(l.file, l.url);
			if (!langs.some((l) => l.code === SOURCE_CODE)) {
				throw new Error(`No ${SOURCE_CODE}.json in this folder. Pick the src/lang folder of your Acode clone.`);
			}
			return sortLangs(langs);
		},
		async read(lang) {
			return fs(urlOf(lang)).readFile("utf-8");
		},
		async write(lang, text) {
			await fs(urlOf(lang)).writeFile(text);
		},
	};
}
