import { expect, test } from "bun:test";
import data from "../src/data/context.json";
import { areaOfFile, kindLabel, neighbours, orderByPlace, UNUSED_AREA, usagesOf } from "../src/lib/context";

test("every usage points at a known file and kind", () => {
	for (const [key, uses] of Object.entries(data.uses)) {
		for (const [file, line, kind] of uses as [number, number, string][]) {
			expect(data.files[file], key).toBeString();
			expect(line, key).toBeGreaterThan(0);
			expect(kindLabel(kind as never), key).not.toBe("Text");
		}
	}
});

test("the commit is pinned, so code links stay valid", () => {
	expect(data.commit).toMatch(/^[0-9a-f]{40}$/);
});

test("settings files get readable areas", () => {
	expect(areaOfFile("src/settings/editorSettings.js")).toBe("Editor settings");
	expect(areaOfFile("src/pages/fileBrowser/fileBrowser.js")).toBe("File browser");
});

test("unused strings sort last", () => {
	const used = Object.keys(data.uses)[0];
	expect(orderByPlace(["not a real key", used])).toEqual([used, "not a real key"]);
	expect(usagesOf("not a real key")).toEqual([]);
	expect(UNUSED_AREA).toBeString();
});

test("neighbours come from the same file", () => {
	const key = "settings-info-app-animation";
	const en = Object.fromEntries(Object.keys(data.uses).map((k) => [k, k]));
	const file = usagesOf(key)[0]?.file;
	for (const near of neighbours(key, en)) {
		expect(usagesOf(near).some((u) => u.file === file)).toBe(true);
	}
});
