import { useEffect, useState } from "preact/hooks";
import { canUseFiles, confirm, openUrl, pickFolder, toast } from "../lib/acode";
import { type GitHubUser, getUser } from "../lib/github";
import { DEFAULT_SETTINGS } from "../lib/storage";
import { clearDrafts, updateSettings, useStore } from "../lib/store";
import type { Settings } from "../lib/types";

const TOKEN_URL =
	"https://github.com/settings/tokens/new?scopes=public_repo&description=Acode%20Translation%20Studio";

const REPO_FIELDS = [
	["owner", "Owner"],
	["repo", "Repository"],
	["branch", "Branch"],
	["path", "Folder"],
] as const;

export function SettingsTab() {
	const { settings } = useStore();
	const [form, setForm] = useState<Settings>(settings);
	const [user, setUser] = useState<GitHubUser | null>(null);
	const [status, setStatus] = useState("");

	const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
		setForm((f) => ({ ...f, [key]: value }));

	const check = async (token: string) => {
		setUser(null);
		setStatus(token ? "Checking the token" : "");
		if (!token) return;
		try {
			setUser(await getUser(token));
			setStatus("");
		} catch (e) {
			setStatus(e instanceof Error ? e.message : "The token could not be checked");
		}
	};

	useEffect(() => {
		void check(settings.token);
	}, [settings.token]);

	const dirty = JSON.stringify(form) !== JSON.stringify(settings);
	const customRepo = REPO_FIELDS.some(([key]) => form[key] !== DEFAULT_SETTINGS[key]);

	const save = () => {
		const next: Settings = { ...form, token: form.token.trim() };
		for (const [key] of REPO_FIELDS) next[key] = form[key].trim() || DEFAULT_SETTINGS[key];
		setForm(next);
		updateSettings(next);
		toast("Settings saved");
	};

	const chooseFolder = async () => {
		const folder = await pickFolder("Select the src/lang folder of your Acode clone");
		if (folder) setForm((f) => ({ ...f, source: "device", deviceFolder: folder.url }));
	};

	return (
		<div class="ts-work">
			<div class="ts-scroll">
				<div class="ts-settings">
					<section>
						<h2>Where strings come from</h2>
						<label class="ts-radio">
							<input
								type="radio"
								name="ts-source"
								checked={form.source === "github"}
								onChange={() => set("source", "github")}
							/>
							<span>
								GitHub
								<small>Always the latest version</small>
							</span>
						</label>
						<label class="ts-radio">
							<input
								type="radio"
								name="ts-source"
								checked={form.source === "device"}
								disabled={!canUseFiles()}
								onChange={() => (form.deviceFolder ? set("source", "device") : chooseFolder())}
							/>
							<span>
								A folder on this device
								<small>For a local clone of Acode. Edits can be written into its files.</small>
							</span>
						</label>
						{form.source === "device" && (
							<>
								<p class="ts-path">{decode(form.deviceFolder)}</p>
								<button type="button" class="ts-btn" onClick={chooseFolder}>
									Choose another folder
								</button>
							</>
						)}
						<details open={customRepo}>
							<summary>Repository</summary>
							<div class="ts-fields">
								{REPO_FIELDS.map(([key, label]) => (
									<label class="ts-field" key={key}>
										<span>{label}</span>
										<input
											type="text"
											value={form[key]}
											autoCapitalize="off"
											spellcheck={false}
											onInput={(e) => set(key, e.currentTarget.value)}
										/>
									</label>
								))}
							</div>
							{customRepo && (
								<button
									type="button"
									class="ts-link"
									onClick={() => {
										const { owner, repo, branch, path } = DEFAULT_SETTINGS;
										setForm((f) => ({ ...f, owner, repo, branch, path }));
									}}
								>
									Use Acode-Foundation/Acode
								</button>
							)}
						</details>
					</section>

					<section>
						<h2>GitHub account</h2>
						<p class="ts-note">
							{user
								? `Connected as ${user.login}. Pull requests open from your fork.`
								: "Optional. With a token, your edits become a pull request in one tap. It needs the public_repo scope and stays on this device."}
						</p>
						<label class="ts-field">
							<span>Personal access token</span>
							<input
								type="password"
								autoComplete="off"
								value={form.token}
								onInput={(e) => set("token", e.currentTarget.value)}
							/>
						</label>
						{status && (
							<p class="ts-note" role="status">
								{status}
							</p>
						)}
						<button type="button" class="ts-btn" onClick={() => openUrl(TOKEN_URL)}>
							Create a token on GitHub
						</button>
					</section>

					<section>
						<h2>Edits on this device</h2>
						<button
							type="button"
							class="ts-btn danger"
							onClick={async () => {
								const question = "Delete every unsent edit in all languages? You can't undo this.";
								if (await confirm("Delete all edits", question)) {
									clearDrafts();
									toast("All edits deleted");
								}
							}}
						>
							Delete all unsent edits
						</button>
					</section>
				</div>
			</div>
			{dirty && (
				<div class="ts-bar">
					<button type="button" class="ts-btn" onClick={() => setForm(settings)}>
						Cancel
					</button>
					<button type="button" class="ts-btn primary grow" onClick={save}>
						Save settings
					</button>
				</div>
			)}
		</div>
	);
}

/** `file:///data/user/0/<app>/files/public/Acode/src/lang/` -> `Acode/src/lang` */
function decode(url: string): string {
	let path = url;
	try {
		path = decodeURIComponent(url);
	} catch {
		// Not percent-encoded.
	}
	return (
		path
			.replace(/^[a-z]+:\/\/\/?/, "")
			.replace(/^.*?(\/files\/public|\/storage\/emulated\/0|primary:)\/?/, "")
			.replace(/\/$/, "") || path
	);
}
