import { type ComponentChild, render } from "preact";
import plugin from "../plugin.json";
import { toast } from "./lib/acode";
import { closeWorkspace, flushAll, openWorkspace } from "./lib/store";
import type { LangFile } from "./lib/types";
import { LanguageTab } from "./ui/LanguageTab";
import { SettingsTab } from "./ui/SettingsTab";
import { Sidebar } from "./ui/Sidebar";
import styles from "./ui/styles.css";

/** Everything that touches Acode's sidebar and editor tabs. */

const ICON = "translate";
const STYLE_ID = `${plugin.id}-styles`;
const SETTINGS_TAB = `${plugin.id}-settings`;
const langTab = (code: string) => `${plugin.id}-lang-${code}`;

type AcodeSidebar = HTMLElement & { show?(): void; hide?(): void };
type OpenTab = { file: Acode.EditorFile; root: HTMLElement; onClose?: () => void };

const tabs = new Map<string, OpenTab>();

function sidebarElement(): AcodeSidebar | null {
	return document.getElementById("sidebar") as AcodeSidebar | null;
}

/** On phones the sidebar covers the editor. On wide screens this does nothing. */
function hideSidebarOnPhone(): void {
	sidebarElement()?.hide?.();
}

function openTab(id: string, title: string, view: ComponentChild, onClose?: () => void): void {
	const open = tabs.get(id);
	if (open) {
		open.file.makeActive();
		return;
	}

	const root = document.createElement("div");
	root.className = "ts-root ts-tab";
	// Events from a shadow root look like they come from the tab itself, so Acode
	// would forward Shift and Cmd combinations to the code editor while typing.
	root.addEventListener("keydown", (e) => {
		if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
			e.stopPropagation();
		}
	});
	render(view, root);

	const EditorFile = acode.require("editorFile") as unknown as typeof Acode.EditorFile;
	const file = new EditorFile(title, {
		id,
		type: "custom",
		tabIcon: `icon ${ICON}`,
		content: root,
		// Acode treats a style starting with "/" as a URL, and CSS comments do.
		stylesheets: [`\n${styles}`],
		hideQuickTools: true,
		render: true,
	});
	file.setCustomTitle?.((() => plugin.name) as () => void);
	tabs.set(id, { file, root, onClose });
}

function disposeTab(id: string): void {
	const tab = tabs.get(id);
	if (!tab) return;
	tabs.delete(id);
	render(null, tab.root);
	tab.onClose?.();
}

const onFileRemoved = (file: Acode.EditorFile) => disposeTab(file.id);

export async function openLanguage(lang: LangFile): Promise<void> {
	const id = langTab(lang.code);
	try {
		const ws = await openWorkspace(lang);
		openTab(id, ws.name, <LanguageTab code={lang.code} tabId={id} onSettings={openSettings} />, () =>
			closeWorkspace(lang.code),
		);
		hideSidebarOnPhone();
	} catch (e) {
		toast(e instanceof Error ? e.message : "Could not open this language");
	}
}

export function openSettings(): void {
	openTab(SETTINGS_TAB, "Translation settings", <SettingsTab />);
	hideSidebarOnPhone();
}

function showSidebarApp(): void {
	const sidebar = sidebarElement();
	// On phones the sidebar is only in the page while it is open.
	if (sidebar?.isConnected) sidebar.show?.();
	else document.querySelector<HTMLElement>('[action="toggle-sidebar"]')?.click();
	requestAnimationFrame(() => {
		const icons = document.querySelectorAll<HTMLElement>('[data-action="sidebar-app"]');
		for (const icon of icons) if (icon.dataset.id === plugin.id) icon.click();
	});
}

const WELCOMED = `${plugin.id}:welcomed`;

/** Tell a new user where the plugin lives. Only once. */
function welcome(): void {
	try {
		if (localStorage.getItem(WELCOMED)) return;
		localStorage.setItem(WELCOMED, "1");
	} catch {
		return;
	}
	acode.pushNotification?.(plugin.name, "Open Translate in the sidebar to start translating Acode.", {
		icon: ICON,
		action: showSidebarApp,
	});
}

const OPEN_COMMAND = `${plugin.id}:open`;

export function install(): void {
	if (!document.getElementById(STYLE_ID)) {
		const style = document.createElement("style");
		style.id = STYLE_ID;
		style.textContent = styles;
		document.head.appendChild(style);
	}

	const sidebarApps = acode.require("sidebarApps") as unknown as Acode.SidebarApps;
	sidebarApps.add(ICON, plugin.id, plugin.name, (container) => {
		const root = document.createElement("div");
		root.className = "ts-root ts-sidebar";
		container.appendChild(root);
		render(<Sidebar onOpen={openLanguage} onSettings={openSettings} />, root);
		sidebarRoot = root;
	});

	editorManager.on("remove-file", onFileRemoved);
	window.addEventListener("pagehide", flushAll);

	const command = {
		name: OPEN_COMMAND,
		description: `Open ${plugin.name}`,
		exec: () => {
			showSidebarApp();
			return true;
		},
	};
	if (typeof acode.addCommand === "function") acode.addCommand(command);
	else editorManager.editor?.commands.addCommand(command);
	welcome();
}

let sidebarRoot: HTMLElement | null = null;

export function uninstall(): void {
	flushAll();
	editorManager.off("remove-file", onFileRemoved);
	window.removeEventListener("pagehide", flushAll);

	for (const [id, { file }] of [...tabs]) {
		disposeTab(id);
		void file.remove(true, { ignorePinned: true });
	}

	if (sidebarRoot) render(null, sidebarRoot);
	sidebarRoot = null;
	(acode.require("sidebarApps") as unknown as Acode.SidebarApps).remove(plugin.id);

	if (typeof acode.removeCommand === "function") acode.removeCommand(OPEN_COMMAND);
	else editorManager.editor?.commands.removeCommand(OPEN_COMMAND);
	document.getElementById(STYLE_ID)?.remove();
}
