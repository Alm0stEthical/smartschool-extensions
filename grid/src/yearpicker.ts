import { markEntrance } from "./animate";
import type { WorkYear } from "./api";
import { icon } from "./icons";
import { buildPresets, toLocalDate, type YearPreset } from "./schoolyears";

const DROPDOWN_CONTENT = ".schoolyear-dropdown-content";
const DATE_BUTTON = ".js-period-input-date-picker";
const STEP_TIMEOUT_MS = 3000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor<T>(find: () => T | null | undefined): Promise<T | null> {
	const started = Date.now();
	while (Date.now() - started < STEP_TIMEOUT_MS) {
		const found = find();
		if (found) {
			return found;
		}
		await sleep(40);
	}
	return null;
}

const isVisible = (element: Element) =>
	(element as HTMLElement).offsetParent !== null;

const sameDay = (a: Date, b: Date) =>
	a.getFullYear() === b.getFullYear() &&
	a.getMonth() === b.getMonth() &&
	a.getDate() === b.getDate();

const pickerFormat = new Intl.DateTimeFormat("nl-BE", {
	day: "numeric",
	month: "short",
	year: "numeric",
});

/** "1 sep 2025", the way Smartschool writes dates on its picker buttons. */
const asPickerText = (day: string) =>
	pickerFormat.format(toLocalDate(day)).replaceAll(".", "").toLowerCase();

const normalise = (text: string | null | undefined) =>
	(text ?? "").replaceAll(".", "").replace(/\s+/g, " ").trim().toLowerCase();

const MONTHS = [
	"jan",
	"feb",
	"mrt",
	"apr",
	"mei",
	"jun",
	"jul",
	"aug",
	"sep",
	"okt",
	"nov",
	"dec",
];

/** "31 aug 2027" -> "2027-08-31". Null when the text isn't a date. */
export function parsePickerText(
	text: string | null | undefined,
): string | null {
	const match = normalise(text).match(/^(\d{1,2}) ([a-z]+) (\d{4})$/);
	if (!match?.[1] || !match[2] || !match[3]) {
		return null;
	}
	const month = MONTHS.findIndex((m) => match[2]?.startsWith(m.slice(0, 3)));
	const alt = match[2] === "maa" || match[2] === "maart" ? 2 : -1;
	const index = month >= 0 ? month : alt;
	if (index < 0) {
		return null;
	}
	return `${match[3]}-${String(index + 1).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

/** Sets one of Smartschool's date buttons by opening its calendar and clicking the day. */
async function pickDate(button: HTMLElement, day: string): Promise<boolean> {
	const date = toLocalDate(day);
	button.click();
	const picker = await waitFor(() =>
		[
			...document.querySelectorAll(
				".period-input__date-picker__bubble .datepicker",
			),
		].find(isVisible),
	);
	if (!picker) {
		return false;
	}
	const year = picker.querySelector<HTMLInputElement>(".header__year");
	const month = picker.querySelector<HTMLSelectElement>(".header__month");
	if (year) {
		year.value = String(date.getFullYear());
		year.dispatchEvent(new Event("input", { bubbles: true }));
		year.dispatchEvent(new Event("change", { bubbles: true }));
	}
	if (month) {
		month.value = String(date.getMonth());
		month.dispatchEvent(new Event("change", { bubbles: true }));
	}
	const dayButton = await waitFor(() =>
		[...picker.querySelectorAll<HTMLElement>(".dates__date[data-time]")].find(
			(b) => sameDay(new Date(Number(b.dataset.time)), date),
		),
	);
	dayButton?.click();
	return Boolean(dayButton);
}

/** One change in Smartschool's dropdown: a date, or switching on the custom range. */
export type Step = "start" | "end" | "custom";

interface Range {
	start: string | null;
	end: string | null;
}

const days = (from: string, to: string) =>
	(Date.parse(to) - Date.parse(from)) / 86_400_000;

/**
 * Which changes take the table from what it shows to the target, in order.
 * Every change reloads the table, so this only touches what differs.
 *
 * - With "Huidig schooljaar" on, a new start date doesn't reload yet and a new
 *   end date (or picking the custom option) loads the whole range once.
 * - In a custom range with both dates changing, the range in between must
 *   stay valid: start after end makes Smartschool forget its period filter
 *   and show nothing, even after the final change. One of the two orders is
 *   always valid; of those, the shortest range in between loads fastest.
 *   (Going through "Huidig schooljaar" instead carries its period filter over
 *   to the next range, which empties the table too.)
 *
 * The caller does the first step, then plans again from what's on screen.
 */
export function planSteps(
	current: Range,
	target: { start: string; end: string },
	currentYearSelected: boolean,
): Step[] {
	const start = current.start !== target.start;
	const end = current.end !== target.end;
	if (currentYearSelected) {
		return [...(start ? (["start"] as const) : []), end ? "end" : "custom"];
	}
	if (!(start && end)) {
		return start ? ["start"] : end ? ["end"] : [];
	}
	if (!(current.start && current.end)) {
		return ["start", "end"];
	}
	// Start first leaves target.start..current.end in between; end first leaves current.start..target.end.
	const options = [
		{
			steps: ["start", "end"] as Step[],
			length: days(target.start, current.end),
		},
		{
			steps: ["end", "start"] as Step[],
			length: days(current.start, target.end),
		},
	]
		.filter((o) => o.length >= 0)
		.sort((a, b) => a.length - b.length);
	return options[0]?.steps ?? ["start", "end"];
}

/** What a finished load looks like: the table, Smartschool's "geen resultaten" message, or the list. */
const TABLE_OR_LIST =
	".table-page__container, .table-page__empty-state, .results-evaluations__content";

/**
 * Smartschool's evaluation requests, as reported by netwatch.ts from inside
 * the page. Two ranges loading at once is a race in Smartschool where the last
 * answer wins, even an old one, so every step waits until nothing is loading.
 */
const network = { started: 0, lastStart: 0, loading: new Set<string>() };
let listening = false;

function listenToNetwork() {
	if (listening) {
		return;
	}
	listening = true;
	document.addEventListener("sg-smartschool-fetch", (event) => {
		const [phase, id = ""] = String((event as CustomEvent).detail).split("|");
		if (phase === "start") {
			network.started++;
			network.lastStart = Date.now();
			network.loading.add(id);
		} else {
			network.loading.delete(id);
		}
	});
}

async function until(check: () => boolean, timeout: number): Promise<boolean> {
	const end = Date.now() + timeout;
	while (!check()) {
		if (Date.now() > end) {
			return false;
		}
		await sleep(40);
	}
	return true;
}

/**
 * After one change in the dropdown: waits for the load it started (if any) to
 * finish, then until the page shows the range with rows that stopped changing.
 * A range Smartschool already has can be drawn without a request.
 */
async function stepDone(startedBefore: number) {
	// Smartschool asks for periods and courses first and the evaluations after:
	// done when nothing has been loading or starting for a moment.
	if (await until(() => network.started > startedBefore, 900)) {
		await until(
			() => network.loading.size === 0 && Date.now() - network.lastStart > 300,
			15_000,
		);
	}
	// Then let Smartschool draw: the table or its "geen resultaten" message, rows no longer changing.
	let last = -1;
	let steady = 0;
	await until(() => {
		if (!document.querySelector(TABLE_OR_LIST)) {
			steady = 0;
			return false;
		}
		const rows = document.querySelectorAll(
			"#results-table tr.row--course",
		).length;
		steady = rows === last ? steady + 1 : 0;
		last = rows;
		return steady >= 3;
	}, 4000);
}

/**
 * Fades the table out while a preset is being applied, so in-between ranges
 * never show. Smartschool replaces the table's container on every reload, so
 * the state lives on <html> and the loader in <body>.
 */
function hideTable(label: string): () => void {
	const root = document.documentElement;
	const area = document
		.querySelector(".table-page__content-container")
		?.getBoundingClientRect();
	if (!area) {
		// The list page: it only shows the final list, nothing to hide.
		return () => {};
	}
	const loader = document.createElement("div");
	loader.className = "sg-switch-loader";
	loader.setAttribute("role", "status");
	loader.style.left = `${area.left}px`;
	loader.style.width = `${area.width}px`;
	loader.style.top = `${Math.max(area.top, 0) + 160}px`;
	const spinner = document.createElement("span");
	spinner.className = "sg-switch-loader__spinner";
	spinner.setAttribute("aria-hidden", "true");
	loader.append(spinner, `${label} laden`);
	delete root.dataset.sgRevealing;
	root.dataset.sgSwitching = "";
	document.body.append(loader);
	return () => {
		loader.remove();
		delete root.dataset.sgSwitching;
		root.dataset.sgRevealing = "";
		setTimeout(() => delete root.dataset.sgRevealing, 700);
	};
}

function closeDropdown() {
	document
		.querySelector(`${DROPDOWN_CONTENT} input, ${DROPDOWN_CONTENT} button`)
		?.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				code: "Escape",
				keyCode: 27,
				which: 27,
				bubbles: true,
			}),
		);
}

let applying = false;
let queued: YearPreset | null = null;

/** Picks a preset. A click while another is still loading runs right after it. */
export async function applyPreset(preset: YearPreset): Promise<boolean> {
	queued = preset;
	if (applying) {
		return true;
	}
	applying = true;
	try {
		let ok = true;
		while (queued) {
			const next: YearPreset = queued;
			queued = null;
			ok = await switchTo(next);
		}
		return ok;
	} finally {
		applying = false;
	}
}

/**
 * Smartschool's dropdown controls, looked up fresh: every reload rebuilds the
 * header and the dropdown, so elements from before a step are detached after it.
 */
async function controls() {
	// After a reload a hidden copy of the old dropdown can stay behind: only the visible one works.
	const open = () =>
		[...document.querySelectorAll(DROPDOWN_CONTENT)].find(isVisible);
	if (!open()) {
		document.querySelector<HTMLElement>(".js-schoolyear-dropdown")?.click();
	}
	const content = await waitFor(open);
	const radios = content?.querySelectorAll<HTMLInputElement>(
		'input[type="radio"]',
	);
	const [start, end] = [
		...(content?.querySelectorAll<HTMLElement>(DATE_BUTTON) ?? []),
	];
	const custom = radios?.[radios.length - 1];
	return custom && start && end
		? { custom, start, end, currentYear: radios?.[0]?.checked ?? false }
		: null;
}

/** What the page shows now, from Smartschool's title: "Huidig schooljaar" or "1 sep 2025 tot en met 31 aug 2026". */
function shownRange(): { currentYear: boolean; title: string } {
	const title = normalise(
		document.querySelector(
			".title-and-schoolyear-selector__period-container__period",
		)?.textContent,
	);
	return { currentYear: title === "huidig schooljaar", title };
}

const today = () => {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

/**
 * Whether the page shows this preset now. Read from the title, not the date
 * fields: with "Huidig schooljaar" on, Smartschool leaves old dates in them.
 */
function isActive(preset: YearPreset): boolean {
	const shown = shownRange();
	if (shown.currentYear) {
		const day = today();
		return preset.kind === "year" && preset.start <= day && day <= preset.end;
	}
	return (
		shown.title ===
		`${asPickerText(preset.start)} tot en met ${asPickerText(preset.end)}`
	);
}

async function switchTo(preset: YearPreset): Promise<boolean> {
	if (isActive(preset)) {
		closeDropdown();
		return true;
	}
	listenToNetwork();
	const show = hideTable(preset.label);
	try {
		// One change at a time, planned again from the page after each one.
		for (let round = 0; round < 6 && !isActive(preset); round++) {
			const now = await controls();
			if (!now) {
				return false;
			}
			const currentYear = shownRange().currentYear;
			const range = {
				start: parsePickerText(now.start.textContent),
				end: parsePickerText(now.end.textContent),
			};
			const step = planSteps(range, preset, currentYear)[0];
			if (!step) {
				break;
			}
			const startedBefore = network.started;
			if (step === "custom") {
				now.custom.click();
			} else if (!(await pickDate(now[step], preset[step]))) {
				continue; // The dropdown was rebuilt mid-pick: look it up again.
			}
			// Even a step that usually doesn't reload might: always wait and see.
			await stepDone(startedBefore);
		}
		closeDropdown();
		return isActive(preset);
	} finally {
		show();
	}
}

/** Adds "2de middelbaar", "3de graad", "Alle jaren", ... to Smartschool's school-year dropdown. */
export function injectYearPresets(doc: Document, years: readonly WorkYear[]) {
	const content = doc.querySelector(DROPDOWN_CONTENT);
	if (!content) {
		return;
	}
	const presets = buildPresets(years);
	let box = content.querySelector<HTMLElement>(".sg-year-presets");
	if (presets.length === 0) {
		box?.remove();
		return;
	}

	const signature = presets
		.map((p) => `${p.label}:${p.start}:${p.end}:${isActive(p)}`)
		.join("|");
	if (box?.dataset.signature === signature) {
		return;
	}
	if (!box) {
		box = doc.createElement("div");
		box.className = "sg-year-presets";
		markEntrance(box, "year-presets");
		content.append(box);
	}
	box.dataset.signature = signature;

	const title = doc.createElement("div");
	title.className = "sg-year-presets__title";
	title.append(icon(doc, "bolt"), "Snel kiezen");

	const yearList = doc.createElement("div");
	yearList.className = "sg-year-presets__list";
	const rangeList = doc.createElement("div");
	rangeList.className = "sg-year-presets__list sg-year-presets__list--ranges";
	for (const preset of presets) {
		const button = doc.createElement("button");
		button.type = "button";
		button.className = `sg-year-preset sg-year-preset--${preset.kind}`;
		if (isActive(preset)) {
			button.classList.add("sg-year-preset--active");
			button.setAttribute("aria-pressed", "true");
		}
		const label = doc.createElement("span");
		label.className = "sg-year-preset__label";
		label.append(
			icon(
				doc,
				preset.kind === "year"
					? "calendar"
					: preset.kind === "graad"
						? "layers"
						: "range",
			),
			preset.label,
		);
		const detail = doc.createElement("span");
		detail.className = "sg-year-preset__detail";
		detail.textContent = preset.detail;
		button.append(label, detail);
		button.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			button.classList.add("sg-year-preset--busy");
			applyPreset(preset).finally(() =>
				button.classList.remove("sg-year-preset--busy"),
			);
		});
		(preset.kind === "year" ? yearList : rangeList).append(button);
	}
	// Single years on top; graden and "Alle jaren" in one row under a hairline.
	box.replaceChildren(
		title,
		yearList,
		...(rangeList.childElementCount > 0
			? [
					Object.assign(doc.createElement("hr"), {
						className: "sg-year-presets__rule",
					}),
					rangeList,
				]
			: []),
	);
}
