import { useState } from "preact/hooks";
import { copyText, openUrl, toast } from "../lib/acode";
import { openPullRequest, PR_STEPS, type PrStep, webLinks } from "../lib/github";
import { createSource } from "../lib/source";
import { addPr, loadPrs } from "../lib/storage";
import { setDraft, useStore, type Workspace } from "../lib/store";
import { buildFile, parseStrings, SOURCE_CODE } from "../lib/strings";
import type { Strings } from "../lib/types";
import { plural, Sheet } from "./components/common";
import { Icon } from "./components/Icon";

type Props = {
	ws: Workspace;
	draft: Strings;
	checks: number;
	tabId: string;
	onSettings(): void;
	onClose(): void;
};

type Progress =
	| { phase: "running" | "error"; step: PrStep; message?: string }
	| { phase: "done"; url: string; number: number };

export function SendSheet({ ws, draft, checks, tabId, onSettings, onClose }: Props) {
	const { settings } = useStore();
	const [note, setNote] = useState("");
	const [progress, setProgress] = useState<Progress | null>(null);
	const [preparing, setPreparing] = useState(false);
	const [copied, setCopied] = useState(false);
	const { code } = ws.lang;
	const links = webLinks(settings, code);
	const sent = loadPrs(code)[0];
	const count = Object.keys(draft).length;

	const clear = () => {
		setDraft(code, {});
		onClose();
	};

	const send = async () => {
		let step: PrStep = "account";
		setProgress({ phase: "running", step });
		try {
			const result = await openPullRequest({
				settings,
				code,
				langName: ws.name,
				draft,
				note,
				onStep: (next) => {
					step = next;
					setProgress({ phase: "running", step });
				},
			});
			addPr(code, { ...result, date: Date.now() });
			setProgress({ phase: "done", ...result });
		} catch (e) {
			setProgress({ phase: "error", step, message: e instanceof Error ? e.message : String(e) });
		}
	};

	/** No token: hand the finished file to GitHub's own editor. */
	const copyAndOpen = async () => {
		setPreparing(true);
		try {
			// Build on the newest files, so pasting does not undo someone else's work.
			const github = createSource({ ...settings, source: "github" });
			const read = (c: string) => github.read({ code: c, file: `${c}.json` }).then(parseStrings);
			const [en, latest] = await Promise.all([read(SOURCE_CODE), read(code)]);
			const built = buildFile(en, latest, draft);
			if (!built.applied.length) {
				toast("Acode already has these translations");
				return;
			}
			if (!(await copyText(built.text))) {
				toast("Could not copy the file. Use Save file instead.");
				return;
			}
			setCopied(true);
			openUrl(links.edit);
		} catch (e) {
			toast(e instanceof Error ? e.message : "Could not prepare the file");
		} finally {
			setPreparing(false);
		}
	};

	const copyChanges = async () => {
		const out: Strings = {};
		for (const key of Object.keys(draft)) out[key] = draft[key].trim() === "" ? ws.en[key] : draft[key];
		if (await copyText(JSON.stringify(out, null, "\t"))) toast(`${plural(count, "edit")} copied`);
	};

	if (progress?.phase === "done") {
		return (
			<Sheet title={`Pull request #${progress.number} is open`} tabId={tabId} onClose={onClose}>
				<p>The maintainers will review it. You can follow the discussion on GitHub.</p>
				<button type="button" class="ts-btn primary" onClick={() => openUrl(progress.url)}>
					View pull request
				</button>
				<button type="button" class="ts-btn" onClick={clear}>
					Clear the edits I sent
				</button>
			</Sheet>
		);
	}

	if (progress) {
		const current = PR_STEPS.findIndex((s) => s.id === progress.step);
		const failed = progress.phase === "error";
		return (
			<Sheet
				title={failed ? "The pull request was not opened" : "Opening a pull request"}
				tabId={tabId}
				onClose={() => (failed ? setProgress(null) : onClose())}
			>
				<ol class="ts-steps">
					{PR_STEPS.map((s, i) => (
						<li key={s.id} data-state={i < current ? "done" : i > current ? "next" : progress.phase}>
							<span>
								{i < current ? (
									<Icon name="check" size={16} />
								) : i > current ? null : failed ? (
									<Icon name="x" size={16} />
								) : (
									<span class="ts-spinner" />
								)}
							</span>
							{s.label}
						</li>
					))}
				</ol>
				{failed && (
					<>
						<p class="ts-warn" role="alert">
							{progress.message}
						</p>
						<button type="button" class="ts-btn primary" onClick={send}>
							Try again
						</button>
						<button type="button" class="ts-btn" onClick={() => setProgress(null)}>
							Other ways to send
						</button>
					</>
				)}
			</Sheet>
		);
	}

	return (
		<Sheet title={`Send ${plural(count, "edit")}`} tabId={tabId} onClose={onClose}>
			{checks > 0 && (
				<p class="ts-warn">
					<Icon name="alert" size={15} /> {plural(checks, "edit")} still {checks === 1 ? "needs" : "need"} a check.
				</p>
			)}

			{settings.token && (
				<>
					<textarea
						class="ts-textarea"
						rows={2}
						placeholder="Note for the maintainers (optional)"
						aria-label="Note for the maintainers"
						value={note}
						onInput={(e) => setNote(e.currentTarget.value)}
					/>
					<button type="button" class="ts-btn primary" onClick={send}>
						Open pull request
					</button>
					<hr class="ts-rule" />
				</>
			)}

			<h3>{settings.token ? "Or do it on GitHub" : "Open the pull request on GitHub"}</h3>
			<ol class="ts-howto">
				<li>The updated {code}.json is copied and GitHub's editor opens. If asked, tap Fork this repository.</li>
				<li>Select everything there and paste.</li>
				<li>Tap Commit changes, then Propose changes and Create pull request.</li>
			</ol>
			<button
				type="button"
				class={`ts-btn${settings.token ? "" : " primary"}`}
				disabled={preparing}
				onClick={copyAndOpen}
			>
				{preparing ? "Preparing the file" : copied ? "Copy and open again" : "Copy file and open GitHub"}
			</button>
			{copied && (
				<button type="button" class="ts-btn" onClick={clear}>
					I opened it, clear my edits
				</button>
			)}

			<div class="ts-links">
				<button type="button" class="ts-link" onClick={() => openUrl(links.compare)}>
					I already pushed a branch: new pull request page <Icon name="external" size={13} />
				</button>
				<button type="button" class="ts-link" onClick={copyChanges}>
					Copy only my edits
				</button>
				{!settings.token && (
					<button
						type="button"
						class="ts-link"
						onClick={() => {
							onClose();
							onSettings();
						}}
					>
						Add a token to send in one tap
					</button>
				)}
				{sent && (
					<button type="button" class="ts-link" onClick={() => openUrl(sent.url)}>
						Last sent: pull request #{sent.number} <Icon name="external" size={13} />
					</button>
				)}
			</div>
		</Sheet>
	);
}
