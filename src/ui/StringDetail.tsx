import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { copyText, openUrl, toast } from "../lib/acode";
import {
	areaOfFile,
	codeUrl,
	kindLabel,
	loadSnippet,
	NAME_KEY,
	neighbours,
	similar,
	type Usage,
	usagesOf,
} from "../lib/context";
import { editString, keepEnglish, readOthers, revertString, type Workspace } from "../lib/store";
import { placeholders, type Row } from "../lib/strings";
import { AutoTextarea, IconButton, insertAtCaret, keepFocus, SourceText } from "./components/common";
import { Icon } from "./components/Icon";
import { Preview } from "./Preview";

/** Kinds that sit in tight spaces, where a long translation gets cut off. */
const TIGHT = new Set(["button", "menu", "option", "setting", "section", "pageTitle", "dialogTitle", "tooltip"]);

type Props = {
	code: string;
	ws: Workspace;
	row: Row;
	byKey: Map<string, Row>;
	position: string;
	canGoBack: boolean;
	isLast: boolean;
	/** Number of unsent edits in this language. */
	edits: number;
	onReview(): void;
	/** Looking at a related string that is not part of the current list. */
	detour: boolean;
	onMove(delta: number): void;
	onOpen(key: string): void;
	onClose?: () => void;
};

export function StringDetail(props: Props) {
	const { code, ws, row, byKey, position, canGoBack, isLast, detour, edits, onMove, onOpen, onReview, onClose } =
		props;
	const { key, en } = row;
	const input = useRef<HTMLTextAreaElement>(null);
	const scroller = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		scroller.current?.scrollTo({ top: 0 });
	}, [key]);

	const usages = useMemo(() => usagesOf(key), [key]);
	const main = usages[0] as Usage | undefined;
	const tokens = useMemo(() => placeholders(en), [en]);
	const valueOf = (k: string) => byKey.get(k)?.value ?? ws.en[k] ?? "";

	const type = (text: string) => editString(code, key, text);
	const kept = ws.reviewed.has(key);
	const untouched = !row.edited && row.value === en;
	// Enter moves on, unless the English itself has line breaks.
	const singleLine = !en.includes("\n");
	const tooLong =
		main && TIGHT.has(main.kind) && row.value.length > 14 && row.value.length > en.length * 1.6;

	return (
		<section class="ts-pane-detail">
			<div class="ts-detail-head">
				{onClose && <IconButton icon="back" label="Back to the list" onClick={onClose} />}
				<span>{position}</span>
				{edits > 0 && (
					<button type="button" class="ts-link" onClick={onReview}>
						Review and send ({edits})
					</button>
				)}
			</div>

			<div class="ts-scroll" ref={scroller}>
				<div class="ts-detail">
					<p class="ts-where">
						{key === NAME_KEY
							? "The name of your language, as it appears in the language list"
							: main
								? `${areaOfFile(main.file)} · ${kindLabel(main.kind)}`
								: "Not found in Acode's code. It may be unused, so it can wait."}
					</p>
					<p class="ts-english" dir="auto">
						<SourceText text={en} />
					</p>

					<AutoTextarea
						inputRef={input}
						value={row.display}
						label={`Translation in ${ws.name}`}
						placeholder={`Write it in ${ws.name}`}
						enterKeyHint={singleLine ? "next" : "enter"}
						onInput={type}
						onKeyDown={(e) => {
							if (e.key === "Enter" && !e.shiftKey && (singleLine || e.ctrlKey || e.metaKey)) {
								e.preventDefault();
								onMove(1);
							}
						}}
					/>

					{row.edited && (
						<p class="ts-note ts-edited" dir="auto">
							<span>{row.base !== en ? `Was: ${row.base}` : "Not translated before"}</span>
							<button type="button" class="ts-link" onMouseDown={keepFocus} onClick={() => revertString(code, key)}>
								<Icon name="undo" size={14} /> Undo
							</button>
						</p>
					)}
					{tokens.length > 0 && (
						<div class="ts-tokens">
							<span>Placeholders, tap to insert</span>
							{tokens.map((token) => (
								<button
									type="button"
									key={token}
									class="ts-token"
									onMouseDown={keepFocus}
									onClick={() => insertAtCaret(input.current, row.display, token, type)}
									aria-label={`Insert ${token}`}
								>
									{token}
								</button>
							))}
						</div>
					)}
					{row.issues.length > 0 && (
						<p class="ts-warn" role="status">
							<Icon name="alert" size={15} /> {row.issues.join(". ")}
						</p>
					)}
					{tooLong && <p class="ts-note">Much longer than the English, so it may be cut off on small screens.</p>}

					{main && <Preview usage={main} text={row.value} valueOf={valueOf} />}
					<Context key={key} {...props} usages={usages} valueOf={valueOf} onOpen={onOpen} />
				</div>
			</div>

			<div class="ts-bar">
				<IconButton icon="back" label="Previous string" disabled={!canGoBack} onClick={() => onMove(-1)} />
				{untouched && key !== NAME_KEY && (
					<button
						type="button"
						class="ts-btn ts-toggle"
						aria-pressed={kept}
						title="Use this when the English word is also correct in your language"
						onMouseDown={keepFocus}
						onClick={() => {
							keepEnglish(code, key, !kept);
							if (!kept) onMove(1);
						}}
					>
						{kept && <Icon name="check" size={16} />}
						Keep English
					</button>
				)}
				<button type="button" class="ts-btn primary grow" onMouseDown={keepFocus} onClick={() => onMove(1)}>
					{detour ? "Back to the list" : isLast ? "Finish" : "Next"}
				</button>
			</div>
		</section>
	);
}

type ContextProps = Props & { usages: Usage[]; valueOf(key: string): string };

function Context({ code, ws, row, usages, valueOf, onOpen }: ContextProps) {
	const { key } = row;
	const near = useMemo(() => neighbours(key, ws.en), [key, ws.en]);
	// Computed once per string: scoring 900 strings on each keystroke is wasteful.
	const alike = useMemo(() => similar(key, ws.en, valueOf).filter((k) => !near.includes(k)), [key]);

	const related = (keys: string[]) =>
		keys.map((k) => (
			<button type="button" key={k} class="ts-related" onClick={() => onOpen(k)}>
				<span dir="auto">{ws.en[k]}</span>
				{valueOf(k) !== ws.en[k] ? (
					<span dir="auto">{valueOf(k)}</span>
				) : (
					<span class="ts-missing">Not translated yet</span>
				)}
			</button>
		));

	return (
		<div class="ts-context">
			{near.length > 0 && (
				<section>
					<h3>Nearby in Acode</h3>
					{related(near)}
				</section>
			)}
			{alike.length > 0 && (
				<section>
					<h3>Similar strings</h3>
					{related(alike)}
				</section>
			)}
			<Others code={code} stringKey={key} />
			{usages.length > 0 && <Code usages={usages} />}
			<p class="ts-keyname">
				<span>Key</span>
				<code>{key}</code>
				<IconButton
					icon="copy"
					label="Copy key"
					onClick={async () => {
						if (await copyText(key)) toast("Key copied");
					}}
				/>
			</p>
		</div>
	);
}

function Others({ code, stringKey }: { code: string; stringKey: string }) {
	const [open, setOpen] = useState(false);
	const [items, setItems] = useState<Awaited<ReturnType<typeof readOthers>> | null>(null);

	useEffect(() => {
		if (!open || items) return;
		let stale = false;
		readOthers(stringKey, code).then((found) => {
			if (!stale) setItems(found);
		});
		return () => {
			stale = true;
		};
	}, [open]);

	return (
		<details onToggle={(e) => setOpen(e.currentTarget.open)}>
			<summary>In other languages</summary>
			{!items ? (
				<span class="ts-spinner" />
			) : items.length ? (
				items.map((item) => (
					<p class="ts-other" key={item.code}>
						<span>{item.name}</span>
						<span dir="auto">{item.text}</span>
					</p>
				))
			) : (
				<p class="ts-note">No other language has translated it yet.</p>
			)}
		</details>
	);
}

function Code({ usages }: { usages: Usage[] }) {
	return (
		<details>
			<summary>In Acode's code</summary>
			{usages.map((usage) => (
				<Snippet key={`${usage.file}:${usage.line}`} usage={usage} />
			))}
		</details>
	);
}

function Snippet({ usage }: { usage: Usage }) {
	const ref = useRef<HTMLDivElement>(null);
	const [lines, setLines] = useState<Awaited<ReturnType<typeof loadSnippet>> | null>(null);
	const [error, setError] = useState("");

	// Hidden until the section is opened, so nothing downloads before that.
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const io = new IntersectionObserver((entries) => {
			if (!entries.some((e) => e.isIntersecting)) return;
			io.disconnect();
			loadSnippet(usage).then(setLines, (e: Error) => setError(e.message));
		});
		io.observe(el);
		return () => io.disconnect();
	}, []);

	return (
		<div class="ts-snippet" ref={ref}>
			<button type="button" class="ts-link" onClick={() => openUrl(codeUrl(usage))}>
				{usage.file.replace(/^src\//, "")}:{usage.line} <Icon name="external" size={13} />
			</button>
			{error ? (
				<p class="ts-note">{error}</p>
			) : (
				<pre>
					{lines
						? lines.map((l) => (
								<span key={l.no} class={l.no === usage.line ? "is-hit" : undefined}>
									{l.text || " "}
								</span>
							))
						: "Loading"}
				</pre>
			)}
		</div>
	);
}
