import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { onBackButton } from "../../lib/acode";
import { PLACEHOLDER } from "../../lib/strings";
import { Icon, type IconName } from "./Icon";

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Pressing the control must not take focus, or the phone keyboard closes. */
export const keepFocus = (e: Event) => e.preventDefault();

export function IconButton({
	icon,
	label,
	onClick,
	disabled,
	spin,
}: {
	icon: IconName;
	label: string;
	onClick: () => void;
	disabled?: boolean;
	spin?: boolean;
}) {
	return (
		<button
			type="button"
			class={`ts-icon-btn${spin ? " is-spinning" : ""}`}
			onMouseDown={keepFocus}
			onClick={onClick}
			disabled={disabled}
			aria-label={label}
			title={label}
		>
			<Icon name={icon} />
		</button>
	);
}

export function SearchField({
	value,
	placeholder,
	onInput,
}: {
	value: string;
	placeholder: string;
	onInput: (v: string) => void;
}) {
	return (
		<label class="ts-search">
			<Icon name="search" size={16} />
			<input
				type="search"
				placeholder={placeholder}
				aria-label={placeholder}
				value={value}
				autoCapitalize="off"
				spellcheck={false}
				onInput={(e) => onInput(e.currentTarget.value)}
			/>
			{value && (
				<button type="button" onClick={() => onInput("")} aria-label="Clear search">
					<Icon name="x" size={16} />
				</button>
			)}
		</label>
	);
}

/** Text with its `{placeholders}` marked, and outer spaces made visible. */
export function SourceText({ text }: { text: string }) {
	const parts: ComponentChildren[] = [];
	let last = 0;
	for (const m of text.matchAll(PLACEHOLDER)) {
		const i = m.index ?? 0;
		if (i > last) parts.push(text.slice(last, i));
		parts.push(<span class="ts-token">{m[0]}</span>);
		last = i + m[0].length;
	}
	if (last < text.length) parts.push(text.slice(last));
	const space = (
		<span class="ts-space" title="Space">
			␣
		</span>
	);
	return (
		<>
			{/^\s/.test(text) && space}
			{parts}
			{/\s$/.test(text) && space}
		</>
	);
}

export function AutoTextarea({
	value,
	placeholder,
	label,
	enterKeyHint,
	onInput,
	onKeyDown,
	inputRef,
}: {
	value: string;
	placeholder?: string;
	label: string;
	enterKeyHint?: "next" | "enter";
	onInput: (v: string) => void;
	onKeyDown?: (e: KeyboardEvent) => void;
	inputRef?: { current: HTMLTextAreaElement | null };
}) {
	const local = useRef<HTMLTextAreaElement>(null);
	const ref = inputRef ?? local;

	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		el.style.height = "auto";
		el.style.height = `${el.scrollHeight + 2}px`;
	}, [value, ref]);

	return (
		<textarea
			ref={ref}
			class="ts-textarea"
			dir="auto"
			rows={2}
			value={value}
			placeholder={placeholder}
			aria-label={label}
			enterkeyhint={enterKeyHint}
			onInput={(e) => onInput(e.currentTarget.value)}
			onKeyDown={onKeyDown}
		/>
	);
}

/** Insert text at the caret and report the new value. */
export function insertAtCaret(
	el: HTMLTextAreaElement | null,
	current: string,
	text: string,
	onInput: (v: string) => void,
): void {
	const start = el?.selectionStart ?? current.length;
	const end = el?.selectionEnd ?? current.length;
	onInput(current.slice(0, start) + text + current.slice(end));
	requestAnimationFrame(() => {
		el?.focus();
		el?.setSelectionRange(start + text.length, start + text.length);
	});
}

export function Empty({ title, children }: { title: string; children?: ComponentChildren }) {
	return (
		<div class="ts-empty">
			<strong>{title}</strong>
			{children}
		</div>
	);
}

/** Bottom sheet on phones, centered dialog when there is room. */
export function Sheet({
	title,
	tabId,
	onClose,
	children,
}: {
	title: string;
	tabId: string;
	onClose: () => void;
	children: ComponentChildren;
}) {
	useBack(tabId, "sheet", true, onClose);
	return (
		<div
			class="ts-scrim"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
		>
			<div class="ts-sheet" role="dialog" aria-modal="true" aria-label={title}>
				<div class="ts-sheet-head">
					<h2>{title}</h2>
					<IconButton icon="x" label="Close" onClick={onClose} />
				</div>
				{children}
			</div>
		</div>
	);
}

/** True while the given editor tab is the one on screen. */
function useTabActive(tabId: string): boolean {
	const [active, setActive] = useState(true);
	useEffect(() => {
		const update = () => setActive(editorManager.activeFile?.id === tabId);
		editorManager.on("switch-file", update);
		return () => editorManager.off("switch-file", update);
	}, [tabId]);
	return active;
}

/** Route the Android back button to `action` while `enabled` and the tab is visible. */
export function useBack(tabId: string, name: string, enabled: boolean, action: () => void): void {
	const visible = useTabActive(tabId);
	const latest = useRef(action);
	latest.current = action;
	const on = enabled && visible;
	useEffect(() => {
		if (!on) return;
		return onBackButton(`${tabId}:${name}`, () => latest.current());
	}, [on, tabId, name]);
}

/** Whether the element is wide enough for the list and the editor side by side. */
export function useWide(ref: { current: HTMLElement | null }, min = 760): boolean {
	const [wide, setWide] = useState(false);
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		const measure = () => {
			// A hidden tab measures 0. Keep the layout it had.
			if (el.clientWidth) setWide(el.clientWidth >= min);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		return () => observer.disconnect();
	}, [ref, min]);
	return wide;
}
