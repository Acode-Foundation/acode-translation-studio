import { describe, expect, test } from "bun:test";
import { buildFile, computeRow, countTodo, draftFor, placeholders } from "../src/lib/strings";

const en = { lang: "English", save: "Save", "file saved": "{name} saved", "new line": " has changed" };
const hi = { lang: "हिंदी", save: "सहेजें", "file saved": "{name} saved", "new line": " has changed" };

describe("buildFile", () => {
	test("changes only the edited lines and keeps formatting", () => {
		const before = `${JSON.stringify(hi, null, "\t")}\n`;
		const { text, applied } = buildFile(en, hi, { "file saved": "{name} सहेजा गया" });
		expect(applied).toEqual(["file saved"]);
		const a = before.split("\n");
		const b = text.split("\n");
		expect(b.length).toBe(a.length);
		expect(a.filter((line, i) => line !== b[i])).toHaveLength(1);
		expect(text.endsWith("}\n")).toBe(true);
	});

	test("adds missing keys and drops stale ones like `lang check fix`", () => {
		const { lang, save, ...rest } = hi;
		const { data, added, removed } = buildFile(en, { lang, ...rest, gone: "x" }, {});
		expect(added).toEqual(["save"]);
		expect(removed).toEqual(["gone"]);
		expect(Object.keys(data).sort()).toEqual(Object.keys(en).sort());
		expect(data.save).toBe(en.save);
	});

	test("an empty draft falls back to English", () => {
		expect(buildFile(en, hi, { save: "  " }).data.save).toBe("Save");
	});

	test("ignores drafts for keys English no longer has", () => {
		expect(buildFile(en, hi, { removed: "x" }).applied).toEqual([]);
	});
});

describe("computeRow", () => {
	const none = new Set<string>();

	test("an untranslated string shows an empty box", () => {
		const row = computeRow("file saved", en, hi, {}, none);
		expect(row.todo).toBe(true);
		expect(row.display).toBe("");
	});

	test("flags a missing placeholder", () => {
		const row = computeRow("file saved", en, hi, { "file saved": "सहेजा गया" }, none);
		expect(row.edited).toBe(true);
		expect(row.issues).toContain("Missing {name}");
	});

	test("flags a missing leading space", () => {
		const row = computeRow("new line", en, hi, { "new line": "बदल गया" }, none);
		expect(row.issues).toContain("English starts with a space");
	});

	test("Keep English takes a string off the to-do list", () => {
		const row = computeRow("file saved", en, hi, {}, new Set(["file saved"]));
		expect(row.todo).toBe(false);
		expect(row.display).toBe("{name} saved");
	});
});

test("draftFor drops edits that match the file", () => {
	expect(draftFor("Save", "सहेजें", "सहेजें")).toBeUndefined();
	expect(draftFor("Save", "Save", "")).toBeUndefined();
	expect(draftFor("Save", "सहेजें", "")).toBe("");
	expect(draftFor("Save", "Save", "सहेजें")).toBe("सहेजें");
});

test("placeholders are unique", () => {
	expect(placeholders("{a} and {b} and {a}")).toEqual(["{a}", "{b}"]);
});

test("countTodo counts missing and English values", () => {
	const { save, ...missing } = hi;
	expect(countTodo(en, missing)).toBe(3);
});
