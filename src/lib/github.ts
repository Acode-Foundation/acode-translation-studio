import { githubHeaders } from "./source";
import { buildFile, parseStrings, SOURCE_CODE } from "./strings";
import type { Settings, Strings } from "./types";

const API = "https://api.github.com";

/** GitHub pages for contributing without a token. */
export function webLinks(s: Settings, code: string) {
	const repo = `https://github.com/${s.owner}/${s.repo}`;
	const dir = s.path.replace(/^\/+|\/+$/g, "");
	return {
		/** Web editor. GitHub forks the repository and offers a pull request. */
		edit: `${repo}/edit/${s.branch}/${dir}/${code}.json`,
		/** New pull request page, for a branch that is already pushed. */
		compare: `${repo}/compare/${s.branch}...`,
	};
}

export class GitHubError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
	}
}

async function gh<T>(
	token: string,
	path: string,
	init: { method?: string; body?: unknown; accept?: string } = {},
): Promise<T> {
	const headers = new Headers(githubHeaders(token));
	if (init.accept) headers.set("Accept", init.accept);
	if (init.body !== undefined) headers.set("Content-Type", "application/json");

	const res = await fetch(API + path, {
		method: init.method ?? "GET",
		headers,
		body: init.body === undefined ? undefined : JSON.stringify(init.body),
		cache: "no-store",
	});

	if (!res.ok) {
		let message = `${res.status} ${res.statusText}`;
		try {
			const data = await res.json();
			if (data?.message) message = data.message;
			if (data?.errors?.[0]?.message) message += `: ${data.errors[0].message}`;
		} catch {
			// not json
		}
		if (res.status === 401) message = "GitHub rejected the token. Check it in Settings.";
		throw new GitHubError(message, res.status);
	}

	if (init.accept?.includes("raw")) return (await res.text()) as T;
	return (res.status === 204 ? undefined : await res.json()) as T;
}

export type GitHubUser = { login: string; name: string | null; avatar_url: string };

export function getUser(token: string): Promise<GitHubUser> {
	return gh<GitHubUser>(token, "/user");
}

function base64Utf8(text: string): string {
	const bytes = new TextEncoder().encode(text);
	let bin = "";
	for (let i = 0; i < bytes.length; i += 0x8000) {
		bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(bin);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type PrStep = "account" | "fork" | "latest" | "branch" | "commit" | "pr";

export const PR_STEPS: { id: PrStep; label: string }[] = [
	{ id: "account", label: "Checking your GitHub account" },
	{ id: "fork", label: "Preparing your fork" },
	{ id: "latest", label: "Merging with the latest strings" },
	{ id: "branch", label: "Creating a branch" },
	{ id: "commit", label: "Committing your translation" },
	{ id: "pr", label: "Opening the pull request" },
];

export type PrOptions = {
	settings: Settings;
	code: string;
	langName: string;
	draft: Strings;
	note: string;
	onStep(step: PrStep): void;
};

export type PrResult = { url: string; number: number; count: number };

export async function openPullRequest(opts: PrOptions): Promise<PrResult> {
	const { settings: s, code, draft, onStep } = opts;
	const token = s.token;
	if (!token) throw new Error("Add a GitHub token in Settings first.");

	const upstream = `${s.owner}/${s.repo}`;
	const dir = s.path.replace(/^\/+|\/+$/g, "");
	const filePath = `${dir}/${code}.json`;

	onStep("account");
	const user = await getUser(token);

	onStep("fork");
	let target = upstream;
	if (user.login.toLowerCase() !== s.owner.toLowerCase()) {
		const fork = await gh<{ full_name: string }>(token, `/repos/${upstream}/forks`, {
			method: "POST",
			body: { default_branch_only: true },
		});
		target = fork.full_name;
		// A brand-new fork takes a few seconds to become usable.
		for (let i = 0; ; i++) {
			try {
				await gh(token, `/repos/${target}/git/ref/heads/${encodeURIComponent(await defaultBranch(token, target))}`);
				break;
			} catch (e) {
				if (i >= 15) throw e;
				await sleep(2000);
			}
		}
	}

	onStep("latest");
	const head = await gh<{ object: { sha: string } }>(
		token,
		`/repos/${upstream}/git/ref/heads/${encodeURIComponent(s.branch)}`,
	);
	const sha = head.object.sha;
	const rawAccept = "application/vnd.github.raw+json";
	const [enText, langText] = await Promise.all([
		gh<string>(token, `/repos/${upstream}/contents/${dir}/${SOURCE_CODE}.json?ref=${sha}`, { accept: rawAccept }),
		gh<string>(token, `/repos/${upstream}/contents/${filePath}?ref=${sha}`, { accept: rawAccept }),
	]);
	const built = buildFile(parseStrings(enText), parseStrings(langText), draft);
	if (!built.applied.length) {
		throw new Error("Nothing to send: the latest file already has these translations.");
	}

	onStep("branch");
	if (target !== upstream) {
		try {
			await gh(token, `/repos/${target}/merge-upstream`, {
				method: "POST",
				body: { branch: s.branch },
			});
		} catch {
			// Not fatal: forks share objects with upstream, so the ref below still works.
		}
	}
	const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
	let branch = `translate-${code}-${stamp}`;
	for (let i = 0; ; i++) {
		try {
			await gh(token, `/repos/${target}/git/refs`, {
				method: "POST",
				body: { ref: `refs/heads/${branch}`, sha },
			});
			break;
		} catch (e) {
			if (e instanceof GitHubError && e.status === 422 && /exists/i.test(e.message) && i < 3) {
				branch = `${branch}-${i + 2}`;
				continue;
			}
			throw e;
		}
	}

	onStep("commit");
	const current = await gh<{ sha: string }>(
		token,
		`/repos/${target}/contents/${filePath}?ref=${encodeURIComponent(branch)}`,
	);
	const count = built.applied.length;
	const subject = `chore(lang): update ${code} translations`;
	await gh(token, `/repos/${target}/contents/${filePath}`, {
		method: "PUT",
		body: {
			message: `${subject}\n\nUpdated ${count} string${count === 1 ? "" : "s"} with Translation Studio.`,
			content: base64Utf8(built.text),
			sha: current.sha,
			branch,
		},
	});

	onStep("pr");
	const forkOwner = target.split("/")[0];
	const pr = await gh<{ html_url: string; number: number }>(token, `/repos/${upstream}/pulls`, {
		method: "POST",
		body: {
			title: `${subject} (${opts.langName})`,
			head: forkOwner === s.owner ? branch : `${forkOwner}:${branch}`,
			base: s.branch,
			body: prBody(opts, built.applied, built.added, built.removed),
			maintainer_can_modify: true,
		},
	});

	return { url: pr.html_url, number: pr.number, count };
}

async function defaultBranch(token: string, repo: string): Promise<string> {
	const data = await gh<{ default_branch: string }>(token, `/repos/${repo}`);
	return data.default_branch;
}

function prBody(opts: PrOptions, applied: string[], added: string[], removed: string[]): string {
	const lines = [
		`Updates **${opts.langName}** (\`${opts.code}.json\`): ${applied.length} string${applied.length === 1 ? "" : "s"} translated or corrected.`,
	];
	if (opts.note.trim()) lines.push("", opts.note.trim());
	lines.push("", "<details><summary>Changed keys</summary>", "");
	for (const key of applied.slice(0, 200)) lines.push(`- \`${key}\``);
	if (applied.length > 200) lines.push(`- …and ${applied.length - 200} more`);
	lines.push("", "</details>");
	if (added.length || removed.length) {
		lines.push(
			"",
			`Also synced with \`en-us.json\`: ${added.length} missing key(s) added, ${removed.length} stale key(s) removed.`,
		);
	}
	lines.push("", "_Sent from Acode Translation Studio._");
	return lines.join("\n");
}
