import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { areaOf, orderByPlace } from "../lib/context";
import { useStore, type Workspace } from "../lib/store";
import { computeRow, type Row } from "../lib/strings";
import { plural, SearchField, useBack, useWide } from "./components/common";
import { Review } from "./Review";
import { StringDetail } from "./StringDetail";
import { StringList } from "./StringList";

type Filter = "todo" | "done" | "all";

/** Your own edits live in Review, so the list filters only by state in Acode. */
const FILTERS: { id: Filter; label: string; noun: string }[] = [
	{ id: "todo", label: "Untranslated", noun: "untranslated" },
	{ id: "done", label: "Translated", noun: "translated" },
	{ id: "all", label: "All", noun: "strings" },
];

function matches(row: Row, filter: Filter, query: string): boolean {
	if (filter === "todo" && !row.todo) return false;
	if (filter === "done" && row.todo) return false;
	if (!query) return true;
	return [row.key, row.en, row.value, areaOf(row.key)].some((t) => t.toLowerCase().includes(query));
}

type Props = { code: string; tabId: string; onSettings(): void };

export function LanguageTab(props: Props) {
	const ws = useStore().workspaces[props.code];
	return ws ? <Language {...props} ws={ws} /> : null;
}

function Language({ code, tabId, onSettings, ws }: Props & { ws: Workspace }) {
	const root = useRef<HTMLDivElement>(null);
	const wide = useWide(root);

	const keys = useMemo(() => orderByPlace(Object.keys(ws.en)), [ws.en]);
	const rows = useMemo(() => keys.map((k) => computeRow(k, ws.en, ws.base, ws.draft, ws.reviewed)), [keys, ws]);
	const byKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);
	const counts = useMemo(() => {
		const c = { todo: 0, done: 0, all: rows.length, edited: 0 };
		for (const row of rows) {
			c[row.todo ? "todo" : "done"]++;
			if (row.edited) c.edited++;
		}
		return c;
	}, [rows]);

	const [filter, setFilter] = useState<Filter>(counts.todo ? "todo" : "all");
	const [query, setQuery] = useState("");
	const [view, setView] = useState<"edit" | "review">("edit");
	const [active, setActive] = useState<string | null>(null);

	// The queue only changes with the filter or search, so a string does not
	// disappear from "To translate" while it is being typed.
	const select = (f: Filter, q: string) =>
		rows.filter((r) => matches(r, f, q.trim().toLowerCase())).map((r) => r.key);
	const [queue, setQueue] = useState(() => select(filter, query));
	const show = (f: Filter, q: string) => {
		const next = select(f, q);
		setFilter(f);
		setQuery(q);
		setQueue(next);
		setActive(null);
	};

	// Where "Next" continues from after a detour to a related string.
	const position = useRef(0);
	const at = active ? queue.indexOf(active) : -1;
	if (at >= 0) position.current = at;

	const current = active ?? (wide ? queue[0] : null);
	const row = current ? byKey.get(current) : undefined;
	const close = () => setActive(null);
	useBack(tabId, "string", view === "edit" && !wide && active !== null, close);

	const move = (delta: number) => {
		const detour = active !== null && at < 0;
		const index = detour ? position.current : (at < 0 ? 0 : at) + delta;
		if (index >= queue.length) {
			if (counts.edited) setView("review");
			else close();
			return;
		}
		setActive(queue[Math.max(0, index)]);
	};

	const filters = useRef<HTMLDivElement>(null);
	useEffect(() => {
		filters.current
			?.querySelector('[aria-pressed="true"]')
			?.scrollIntoView({ inline: "nearest", block: "nearest" });
	}, [filter]);

	if (view === "review") {
		return (
			<Review
				ws={ws}
				tabId={tabId}
				onBack={() => setView("edit")}
				onSettings={onSettings}
				onEdit={(key) => {
					setView("edit");
					setActive(key);
				}}
			/>
		);
	}

	const covered = !wide && row !== undefined;

	return (
		<div class={`ts-work${wide ? " is-wide" : ""}`} ref={root}>
			<div class={`ts-pane-list${covered ? " is-covered" : ""}`}>
				<div class="ts-tools">
					<SearchField value={query} placeholder="Search strings or screens" onInput={(q) => show(filter, q)} />
					<div class="ts-filters" ref={filters}>
						{FILTERS.map((f) => (
							<button
								type="button"
								key={f.id}
								aria-pressed={filter === f.id}
								onClick={() => show(f.id, query)}
							>
								{f.label} <span>{counts[f.id]}</span>
							</button>
						))}
					</div>
				</div>
				<StringList
					queue={queue}
					byKey={byKey}
					active={current}
					searching={query !== ""}
					finished={filter === "todo" && !query}
					onOpen={setActive}
				/>
				{counts.edited > 0 && (
					<div class="ts-bar">
						<span>{plural(counts.edited, "edit")} not sent yet</span>
						<button type="button" class="ts-btn primary" onClick={() => setView("review")}>
							Review and send
						</button>
					</div>
				)}
			</div>
			{row && (
				<StringDetail
					code={code}
					ws={ws}
					row={row}
					byKey={byKey}
					position={
						at >= 0 || !active
							? `${Math.max(at, 0) + 1} of ${queue.length} ${query ? "found" : FILTERS.find((f) => f.id === filter)?.noun}`
							: "Related string"
					}
					canGoBack={at > 0}
					isLast={at === queue.length - 1}
					edits={counts.edited}
					onReview={() => setView("review")}
					detour={active !== null && at < 0}
					onMove={move}
					onOpen={setActive}
					onClose={wide ? undefined : close}
				/>
			)}
		</div>
	);
}
