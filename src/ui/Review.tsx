import { useMemo, useState } from "preact/hooks";
import { canUseFiles, confirm, pickFolder, toast, writeFileTo } from "../lib/acode";
import { areaOf, kindLabel, usagesOf } from "../lib/context";
import { markSaved, revertString, setDraft, useStore, type Workspace } from "../lib/store";
import { buildFile, computeRow, parseStrings, SOURCE_CODE } from "../lib/strings";
import type { Strings } from "../lib/types";
import { Empty, IconButton, plural, useBack } from "./components/common";
import { Icon } from "./components/Icon";
import { SendSheet } from "./SendSheet";

type Props = {
	ws: Workspace;
	tabId: string;
	onBack(): void;
	onEdit(key: string): void;
	onSettings(): void;
};

export function Review({ ws, tabId, onBack, onEdit, onSettings }: Props) {
	const { source } = useStore();
	const [sending, setSending] = useState(false);
	const [saving, setSaving] = useState(false);
	const { code } = ws.lang;
	const fileName = `${code}.json`;
	useBack(tabId, "review", true, onBack);

	const changes = useMemo(
		() =>
			Object.keys(ws.draft)
				.filter((k) => k in ws.en)
				.map((k) => computeRow(k, ws.en, ws.base, ws.draft, ws.reviewed))
				.filter((r) => r.edited),
		[ws],
	);
	const checks = changes.filter((r) => r.issues.length).length;
	const draft = useMemo(() => {
		const out: Strings = {};
		for (const r of changes) out[r.key] = ws.draft[r.key];
		return out;
	}, [changes]);

	const save = async () => {
		setSaving(true);
		try {
			if (source.write) {
				const question = `Write ${plural(changes.length, "edit")} into ${fileName} in ${source.label}?`;
				if (!(await confirm(`Save to ${source.label}`, question))) return;
				// Read again, so edits made outside this tab are not lost.
				const [en, latest] = await Promise.all([
					source.read({ code: SOURCE_CODE, file: `${SOURCE_CODE}.json` }),
					source.read(ws.lang),
				]);
				const built = buildFile(parseStrings(en), parseStrings(latest), draft);
				await source.write(ws.lang, built.text);
				markSaved(code, built.text);
				toast(`${fileName} updated`);
				return;
			}
			const folder = await pickFolder(`Choose where to save ${fileName}`);
			if (!folder) return;
			await writeFileTo(folder.url, fileName, buildFile(ws.en, ws.base, draft).text);
			toast(`${fileName} saved in ${folder.name}`);
		} catch (e) {
			toast(e instanceof Error ? e.message : "Could not save the file");
		} finally {
			setSaving(false);
		}
	};

	const discard = async () => {
		const question = `Delete ${plural(changes.length, "unsent edit")} in ${ws.name}? You can't undo this.`;
		if (await confirm("Discard edits", question)) {
			setDraft(code, {});
			onBack();
		}
	};

	return (
		<div class="ts-work ts-review">
			<div class="ts-detail-head">
				<IconButton icon="back" label="Back to strings" onClick={onBack} />
				<span>
					Your edits ({changes.length}){checks > 0 && `, ${checks} to check`}
				</span>
				{changes.length > 0 && (
					<button type="button" class="ts-link danger" onClick={discard}>
						Discard all
					</button>
				)}
			</div>

			<div class="ts-scroll">
				{changes.length === 0 && (
					<Empty title="No unsent edits">
						<button type="button" class="ts-btn" onClick={onBack}>
							Back to strings
						</button>
					</Empty>
				)}
				{changes.map((r) => (
					<div class="ts-change" key={r.key}>
						<button type="button" onClick={() => onEdit(r.key)}>
							<span class="ts-row-meta">
								{areaOf(r.key)}
								{usagesOf(r.key)[0] && ` · ${kindLabel(usagesOf(r.key)[0].kind)}`}
							</span>
							<span class="ts-change-en" dir="auto">
								{r.en}
							</span>
							{r.base !== r.en && <del dir="auto">{r.base}</del>}
							<ins dir="auto">{r.value}</ins>
							{r.issues.length > 0 && (
								<span class="ts-warn">
									<Icon name="alert" size={13} /> {r.issues.join(". ")}
								</span>
							)}
						</button>
						<IconButton icon="undo" label="Undo this edit" onClick={() => revertString(code, r.key)} />
					</div>
				))}
			</div>

			{changes.length > 0 && (
				<div class="ts-bar">
					{(source.write || canUseFiles()) && (
						<button type="button" class="ts-btn" disabled={saving} onClick={save}>
							{source.write ? `Save to ${source.label}` : "Save a copy"}
						</button>
					)}
					<button type="button" class="ts-btn primary grow" onClick={() => setSending(true)}>
						Send to Acode
					</button>
				</div>
			)}

			{sending && (
				<SendSheet
					ws={ws}
					draft={draft}
					checks={checks}
					tabId={tabId}
					onSettings={onSettings}
					onClose={() => setSending(false)}
				/>
			)}
		</div>
	);
}
