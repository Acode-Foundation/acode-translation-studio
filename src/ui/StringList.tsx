import { Component } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { areaOf, kindLabel, NAME_KEY, usagesOf } from "../lib/context";
import type { Row } from "../lib/strings";
import { Empty } from "./components/common";
import { Icon } from "./components/Icon";

const PAGE = 60;

type Props = {
	queue: string[];
	byKey: Map<string, Row>;
	active: string | null;
	searching: boolean;
	finished: boolean;
	onOpen(key: string): void;
};

export function StringList({ queue, byKey, active, searching, finished, onOpen }: Props) {
	const [limit, setLimit] = useState(PAGE);
	const scroller = useRef<HTMLDivElement>(null);
	const more = useRef<HTMLDivElement>(null);

	useEffect(() => {
		setLimit(PAGE);
		scroller.current?.scrollTo({ top: 0 });
	}, [queue]);

	useEffect(() => {
		if (!more.current) return;
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) setLimit((l) => l + PAGE);
			},
			{ root: scroller.current, rootMargin: "600px" },
		);
		io.observe(more.current);
		return () => io.disconnect();
	}, [queue, limit]);

	// Follow the string being edited as the translator moves through the list.
	const index = active ? queue.indexOf(active) : -1;
	useEffect(() => {
		if (index >= limit) setLimit(index + PAGE);
		scroller.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
	}, [index, limit]);

	if (!queue.length) {
		return (
			<div class="ts-scroll">
				{finished ? (
					<Empty title="Everything is translated">
						<p>You can still improve the wording under Translated.</p>
					</Empty>
				) : (
					<Empty title="Nothing here">
						<p>{searching ? "Try another word or filter." : "Try another filter."}</p>
					</Empty>
				)}
			</div>
		);
	}

	let area = "";
	return (
		<div class="ts-scroll" ref={scroller}>
			{queue.slice(0, limit).map((key) => {
				const row = byKey.get(key);
				if (!row) return null;
				const next = areaOf(key);
				const heading = next !== area;
				area = next;
				return (
					<div key={key}>
						{heading && <h2 class="ts-area">{next}</h2>}
						<ListRow row={row} active={key === active} onOpen={onOpen} />
					</div>
				);
			})}
			{limit < queue.length && <div ref={more} class="ts-more" />}
		</div>
	);
}

type RowProps = { row: Row; active: boolean; onOpen(key: string): void };

/** Only re-renders when its own string changes, which keeps typing fast. */
class ListRow extends Component<RowProps> {
	shouldComponentUpdate({ row, active }: RowProps) {
		const now = this.props;
		return (
			active !== now.active ||
			row.value !== now.row.value ||
			row.edited !== now.row.edited ||
			row.todo !== now.row.todo ||
			row.issues.length !== now.row.issues.length
		);
	}

	render({ row, active, onOpen }: RowProps) {
		const usage = usagesOf(row.key)[0];
		const check = row.edited && row.issues.length > 0;
		return (
			<button type="button" class="ts-row" aria-current={active} onClick={() => onOpen(row.key)}>
				<span class="ts-row-en" dir="auto">
					{row.en}
				</span>
				{!row.todo && row.key !== NAME_KEY && (
					<span class="ts-row-value" dir="auto">
						{row.value}
					</span>
				)}
				<span class="ts-row-meta">
					{check ? (
						<span class="ts-warn">
							<Icon name="alert" size={13} /> {row.issues[0]}
						</span>
					) : row.edited ? (
						<span class="ts-accent">Edited</span>
					) : null}
					{usage && <span>{kindLabel(usage.kind)}</span>}
				</span>
			</button>
		);
	}
}
