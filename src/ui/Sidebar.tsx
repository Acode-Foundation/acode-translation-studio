import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { appLanguage, openUrl } from "../lib/acode";
import { draftCount } from "../lib/storage";
import { reload, start, useStore } from "../lib/store";
import type { LangFile, LangStats } from "../lib/types";
import { Empty, IconButton, plural, SearchField } from "./components/common";

type Props = {
	onOpen(lang: LangFile): Promise<void>;
	onSettings(): void;
};

export function Sidebar({ onOpen, onSettings }: Props) {
	const { langs, stats, error, loading, workspaces, settings } = useStore();
	const [query, setQuery] = useState("");
	const [opening, setOpening] = useState("");
	const ref = useRef<HTMLDivElement>(null);

	// Plugins load with Acode. Wait until this panel is really on screen before
	// downloading anything.
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const io = new IntersectionObserver((entries) => {
			if (!entries.some((e) => e.isIntersecting)) return;
			io.disconnect();
			start();
		});
		io.observe(el);
		return () => io.disconnect();
	}, []);

	const groups = useMemo(() => {
		const q = query.trim().toLowerCase();
		const mine = appLanguage();
		const items = (langs ?? [])
			.map((lang) => ({
				lang,
				stat: stats[lang.code] as LangStats | undefined,
				edits: workspaces[lang.code]
					? Object.keys(workspaces[lang.code].draft).length
					: draftCount(lang.code),
			}))
			.filter(
				({ lang, stat }) => !q || lang.code.includes(q) || stat?.name.toLowerCase().includes(q),
			)
			.sort((a, b) => (a.stat?.name ?? a.lang.code).localeCompare(b.stat?.name ?? b.lang.code));
		const first = items.filter((i) => i.edits > 0 || i.lang.code === mine);
		return { first, rest: items.filter((i) => !first.includes(i)) };
	}, [langs, stats, query, workspaces]);

	const open = async (lang: LangFile) => {
		setOpening(lang.code);
		await onOpen(lang);
		setOpening("");
	};

	const rows = (items: typeof groups.rest) =>
		items.map(({ lang, stat, edits }) => (
			<button
				type="button"
				key={lang.code}
				class="ts-lang"
				disabled={opening !== ""}
				aria-busy={opening === lang.code}
				onClick={() => open(lang)}
			>
				<span class="ts-lang-name" dir="auto">
					{stat?.name ?? lang.code}
				</span>
				<span class="ts-lang-done">
					{opening === lang.code ? (
						<span class="ts-spinner" />
					) : stat ? (
						`${Math.floor(((stat.total - stat.todo) / stat.total) * 100)}%`
					) : (
						""
					)}
				</span>
				<span class="ts-lang-meta">
					{edits > 0 && <span class="ts-accent">{plural(edits, "unsent edit")}</span>}
					<span>{stat ? (stat.todo ? `${stat.todo} left` : "Complete") : "Loading"}</span>
				</span>
			</button>
		));

	return (
		<div class="ts-side" ref={ref}>
			<div class="ts-side-head">
				<strong>Translate</strong>
				<IconButton
					icon="refresh"
					label="Reload languages"
					spin={loading}
					disabled={loading}
					onClick={() => reload(true)}
				/>
				<IconButton icon="settings" label="Translation settings" onClick={onSettings} />
			</div>
			<SearchField value={query} placeholder="Find a language" onInput={setQuery} />

			<div class="ts-side-list scroll">
				{error ? (
					<Empty title="Languages did not load">
						<p>{error}</p>
						<button type="button" class="ts-btn" onClick={() => reload(true)}>
							Try again
						</button>
					</Empty>
				) : !langs ? (
					<div class="ts-loading">
						<span class="ts-spinner" /> Loading languages
					</div>
				) : groups.first.length + groups.rest.length === 0 ? (
					<Empty title="No match">
						<p>Is your language missing from Acode?</p>
						<button
							type="button"
							class="ts-btn"
							onClick={() => openUrl(`https://github.com/${settings.owner}/${settings.repo}/issues/new`)}
						>
							Ask for it on GitHub
						</button>
					</Empty>
				) : (
					<>
						{rows(groups.first)}
						{groups.first.length > 0 && groups.rest.length > 0 && <hr class="ts-rule" />}
						{rows(groups.rest)}
					</>
				)}
			</div>
		</div>
	);
}
