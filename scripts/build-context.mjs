/**
 * Builds src/data/context.json: where each Acode string is used and what kind
 * of UI it ends up in. Reads an Acode checkout, writes nothing to it.
 *
 *   npm run context -- /path/to/Acode
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(process.argv[2] ?? process.env.ACODE_DIR ?? "../Acode");
const src = path.join(root, "src");
const enFile = path.join(src, "lang/en-us.json");
if (!fs.existsSync(enFile)) {
	console.error(`No Acode checkout at ${root}. Usage: npm run context -- /path/to/Acode`);
	process.exit(1);
}

const keys = new Set(Object.keys(JSON.parse(fs.readFileSync(enFile, "utf8"))));
const MAX_USES = 4;
const SKIP = new Set(["lang", "test", "node_modules", "res"]);

/** Function name -> kind of each argument. */
const CALLS = {
	toast: ["toast"],
	alert: ["dialogTitle", "dialogMessage"],
	confirm: ["dialogTitle", "dialogMessage"],
	prompt: ["dialogTitle"],
	select: ["dialogTitle", "option"],
	multiPrompt: ["dialogTitle"],
	dialog: ["dialogTitle", "dialogMessage"],
	box: ["dialogTitle", "dialogMessage"],
	pushNotification: ["notificationTitle", "notification"],
	showToast: ["toast"],
	Page: ["pageTitle"],
	settingsPage: ["pageTitle"],
	Error: ["error"],
};
const METHODS = {
	"loader.create": ["dialogTitle", "dialogMessage"],
	"loader.showTitleLoader": ["dialogTitle"],
	"dialogs.alert": ["dialogTitle", "dialogMessage"],
	"dialogs.confirm": ["dialogTitle", "dialogMessage"],
};
const PROPS = {
	info: "description",
	description: "description",
	note: "description",
	placeholder: "placeholder",
	title: "title",
	category: "section",
	prompt: "dialogTitle",
	label: "label",
	text: "label",
	name: "label",
	valueText: "option",
	select: "option",
	message: "message",
	subtitle: "description",
};
const ATTRS = {
	placeholder: "placeholder",
	title: "tooltip",
	"aria-label": "tooltip",
	"data-empty-msg": "message",
	"data-msg": "message",
};

const files = [];
const uses = new Map();

function add(key, file, line, kind, partner) {
	let index = files.indexOf(file);
	if (index < 0) index = files.push(file) - 1;
	const list = uses.get(key) ?? [];
	if (list.some((u) => u[0] === index && u[2] === kind)) return;
	list.push(partner ? [index, line, kind, partner] : [index, line, kind]);
	uses.set(key, list);
}

/** `strings["a key"]`, `strings.key`, `strings?.key` -> key */
function keyOf(node) {
	const isStrings = (n) => ts.isIdentifier(n) && n.text === "strings";
	if (ts.isElementAccessExpression(node) && isStrings(node.expression)) {
		const arg = node.argumentExpression;
		if (ts.isStringLiteralLike(arg) && keys.has(arg.text)) return arg.text;
	}
	if (ts.isPropertyAccessExpression(node) && isStrings(node.expression) && keys.has(node.name.text)) {
		return node.name.text;
	}
	return null;
}

function findKey(node) {
	if (!node) return null;
	const own = keyOf(node);
	if (own) return own;
	let found = null;
	ts.forEachChild(node, (c) => {
		found ??= findKey(c);
	});
	return found;
}

function propName(node) {
	return node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) ? node.name.text : "";
}

function classify(node, file) {
	const inSettings = /(^|\/)settings\//.test(file) || /settings/i.test(path.basename(file));
	let child = node;
	for (let p = node.parent; p; child = p, p = p.parent) {
		if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
			const index = (p.arguments ?? []).indexOf(child);
			const callee = p.expression.getText();
			const name = callee.split(".").pop().replace("?", "");
			const kinds = METHODS[callee] ?? CALLS[name];
			if (index >= 0 && kinds) {
				const kind = kinds[index] ?? "label";
				const other = index === 0 ? 1 : index === 1 ? 0 : -1;
				const paired = kind === "dialogTitle" || kind === "dialogMessage";
				return [kind, paired && kinds.length > 1 ? findKey(p.arguments[other]) : null];
			}
			continue; // .replace(), .capitalize() and similar wrappers
		}
		if (ts.isPropertyAssignment(p)) {
			const name = propName(p);
			if (PROPS[name]) {
				let kind = PROPS[name];
				let partner = null;
				if (inSettings && (name === "text" || name === "info")) {
					kind = name === "text" ? "setting" : "settingInfo";
					const sibling = p.parent.properties.find(
						(s) => ts.isPropertyAssignment(s) && propName(s) === (name === "text" ? "info" : "text"),
					);
					partner = findKey(sibling?.initializer);
				}
				return [kind, partner];
			}
			if (inSettings) return ["section", null];
			return ["label", null];
		}
		if (ts.isJsxAttribute(p)) return [ATTRS[p.name.getText()] ?? "label", null];
		if (ts.isJsxElement(p)) {
			const tag = p.openingElement.tagName.getText().toLowerCase();
			if (tag === "button") return ["button", null];
			if (/^h[1-6]$/.test(tag)) return ["title", null];
			if (tag === "option") return ["option", null];
			if (tag === "p") return ["message", null];
			return ["label", null];
		}
		if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
			const left = p.left.getText();
			if (/placeholder$/i.test(left)) return ["placeholder", null];
			if (/title$/i.test(left)) return ["title", null];
			return ["label", null];
		}
		if (ts.isVariableDeclaration(p)) {
			// `const appFontInfo = strings[...]`: the name is the best hint left.
			const name = p.name.getText();
			if (/info|description/i.test(name)) return [inSettings ? "settingInfo" : "description", null];
			if (/placeholder/i.test(name)) return ["placeholder", null];
			if (/message|msg/i.test(name)) return ["message", null];
			if (/title/i.test(name)) return [inSettings ? "pageTitle" : "title", null];
			if (inSettings && /text$/i.test(name)) return ["setting", null];
			return ["label", null];
		}
		if (ts.isStatement(p) && !ts.isExpressionStatement(p)) break;
	}
	return ["label", null];
}

function walk(dir, visit) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (SKIP.has(entry.name)) continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) walk(full, visit);
		else visit(full);
	}
}

const sources = [];
walk(src, (full) => {
	const file = path.relative(root, full).split(path.sep).join("/");
	const text = () => fs.readFileSync(full, "utf8");

	if (full.endsWith(".hbs")) {
		const isMenu = /menu/.test(path.basename(full));
		text()
			.split("\n")
			.forEach((line, i) => {
				for (const m of line.matchAll(/\{\{\{?\s*([^{}#^/]+?)\s*\}?\}\}/g)) {
					if (keys.has(m[1])) add(m[1], file, i + 1, isMenu ? "menu" : "label");
				}
			});
		return;
	}

	if (!/\.(jsx?|tsx?)$/.test(full) || full.endsWith(".d.ts")) return;
	const source = ts.createSourceFile(file, text(), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
	sources.push([file, source]);
	const visit = (node) => {
		const key = keyOf(node);
		if (key) {
			const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
			const [kind, partner] = classify(node, file);
			add(key, file, line, kind, partner && partner !== key ? partner : null);
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
});

// Keys looked up through a variable: match the exact literal, if it is distinctive.
const direct = new Set(uses.keys());
for (const [file, source] of sources) {
	const visit = (node) => {
		if (ts.isStringLiteralLike(node) && keys.has(node.text) && !direct.has(node.text) && /[\s:-]/.test(node.text)) {
			const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
			add(node.text, file, line, "label");
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
}

// Quick tools are looked up as `quicktools:${id}`.
const quickTools = "src/components/quickTools/items.js";
if (fs.existsSync(path.join(root, quickTools))) {
	for (const key of keys) {
		if (key.startsWith("quicktools:") && !uses.has(key)) add(key, quickTools, 1, "tooltip");
	}
}

// Specific kinds tell a translator more than a plain "label".
const out = {};
for (const key of keys) {
	const list = uses.get(key);
	if (!list) continue;
	out[key] = list.sort((a, b) => (a[2] === "label") - (b[2] === "label")).slice(0, MAX_USES);
}

const commit = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const target = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/data/context.json");
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, `${JSON.stringify({ commit, files, uses: out })}\n`);

const kinds = {};
for (const list of Object.values(out)) kinds[list[0][2]] = (kinds[list[0][2]] ?? 0) + 1;
console.log(`${Object.keys(out).length} of ${keys.size} strings located in ${files.length} files`);
console.log(kinds);
if (process.argv.includes("--missing")) {
	console.log([...keys].filter((k) => !out[k]).join("\n"));
}
