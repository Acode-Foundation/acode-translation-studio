/**
 * Thin, defensive wrappers around Acode APIs so the UI also runs in a
 * plain browser (see dev/preview.html) and on older Acode builds.
 */

type AnyWindow = Window & {
	acode?: typeof acode;
	cordova?: { plugins?: { clipboard?: { copy(text: string): void } } };
	system?: { openInBrowser?(url: string): void };
};

const w = window as AnyWindow;

export function toast(message: string, duration = 2200): void {
	try {
		const t = w.acode?.require("toast") as unknown;
		if (typeof t === "function") {
			(t as (m: string, d: number) => void)(message, duration);
			return;
		}
	} catch {
		// fall through
	}
	console.info("[toast]", message);
}

export async function confirm(title: string, message: string): Promise<boolean> {
	if (w.acode?.confirm) {
		try {
			return Boolean(await w.acode.confirm(title, message));
		} catch {
			return false;
		}
	}
	return window.confirm(`${title}\n\n${message}`);
}

export async function copyText(text: string): Promise<boolean> {
	const native = w.cordova?.plugins?.clipboard;
	if (native?.copy) {
		native.copy(text);
		return true;
	}
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const area = document.createElement("textarea");
		area.value = text;
		area.style.position = "fixed";
		area.style.opacity = "0";
		document.body.appendChild(area);
		area.select();
		const ok = document.execCommand("copy");
		area.remove();
		return ok;
	}
}

export function openUrl(url: string): void {
	if (w.system?.openInBrowser) {
		w.system.openInBrowser(url);
		return;
	}
	window.open(url, "_blank", "noopener");
}

export function canUseFiles(): boolean {
	return Boolean(w.acode && typeof w.acode.fileBrowser === "function" && typeof w.acode.fsOperation === "function");
}

export async function pickFolder(info: string): Promise<{ url: string; name: string } | null> {
	if (!w.acode?.fileBrowser) {
		toast("Folder picker is only available inside Acode");
		return null;
	}
	try {
		const res = await w.acode.fileBrowser("folder", info);
		return res?.url ? { url: res.url, name: res.name } : null;
	} catch {
		return null;
	}
}

export function fs(url: string): Acode.FileSystem {
	if (!w.acode?.fsOperation) throw new Error("File access needs Acode");
	return w.acode.fsOperation(url) as Acode.FileSystem;
}

/** Write `content` to `folder/name`, creating the file if needed. */
export async function writeFileTo(
	folderUrl: string,
	name: string,
	content: string,
): Promise<string> {
	const folder = fs(folderUrl);
	const entries = await folder.lsDir();
	const existing = entries.find((e) => e.name === name);
	if (existing) {
		await fs(existing.url).writeFile(content);
		return existing.url;
	}
	return folder.createFile(name, content);
}

/** Language Acode itself is set to, e.g. `hi-in`. */
export function appLanguage(): string {
	try {
		const settings = w.acode?.require("settings") as unknown as { value?: { lang?: string } } | undefined;
		return settings?.value?.lang?.toLowerCase() ?? "";
	} catch {
		return "";
	}
}

/** Let the Android back button close a view. Returns the matching cleanup. */
export function onBackButton(id: string, action: () => void): () => void {
	try {
		const stack = w.acode?.require("actionStack") as Acode.ActionStack | undefined;
		if (!stack?.push) return () => {};
		stack.remove(id);
		stack.push({ id, action });
		return () => stack.remove(id);
	} catch {
		return () => {};
	}
}
