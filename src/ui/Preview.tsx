import type { ComponentChildren } from "preact";
import { kindLabel, type Usage } from "../lib/context";

/**
 * A sketch of the string in the kind of UI Acode shows it in, using the
 * translation as it is being typed.
 */
export function Preview({
	usage,
	text,
	valueOf,
}: {
	usage: Usage;
	text: string;
	valueOf(key: string): string;
}) {
	const partner = usage.partner ? valueOf(usage.partner) : "";
	const body = mock(usage, text, partner, valueOf);
	if (!body) return null;
	return (
		<section class="ts-preview">
			<h3>Preview</h3>
			<div class="ts-preview-stage" aria-hidden="true" dir="auto">
				{body}
			</div>
			<p class="ts-note">Roughly how the {kindLabel(usage.kind).toLowerCase()} looks in Acode.</p>
		</section>
	);
}

function mock(
	{ kind }: Usage,
	text: string,
	partner: string,
	valueOf: (key: string) => string,
): ComponentChildren {
	const here = <mark>{text}</mark>;
	const dialog = (title: ComponentChildren, message: ComponentChildren) => (
		<div class="ts-mock-dialog">
			{title && <strong>{title}</strong>}
			{message && <p>{message}</p>}
			<div>
				<span>{valueOf("cancel")}</span>
				<span>{valueOf("ok")}</span>
			</div>
		</div>
	);
	const setting = (name: ComponentChildren, info: ComponentChildren) => (
		<div class="ts-mock-setting">
			{name && <span>{name}</span>}
			{info && <small>{info}</small>}
		</div>
	);

	switch (kind) {
		case "toast":
			return <div class="ts-mock-toast">{here}</div>;
		case "dialogTitle":
			return dialog(here, partner);
		case "dialogMessage":
			return dialog(partner, here);
		case "setting":
			return setting(here, partner || <span class="ts-ghost" />);
		case "settingInfo":
			return setting(partner, here);
		case "notificationTitle":
			return setting(here, "");
		case "notification":
			return setting("", here);
		case "menu":
		case "option":
			return <div class="ts-mock-menu">{here}</div>;
		case "button":
			return <div class="ts-mock-button">{here}</div>;
		case "placeholder":
			return <div class="ts-mock-input">{here}</div>;
		case "tooltip":
			return <div class="ts-mock-tooltip">{here}</div>;
		case "pageTitle":
			return <div class="ts-mock-page">{here}</div>;
		case "section":
			return <div class="ts-mock-section">{here}</div>;
		default:
			return null;
	}
}
