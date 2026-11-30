import { getEvaluationInfo, getWorkYears, type WorkYear } from "./api";
import { readSections, type Section, TOTAL_ROW_NAME } from "./grid";
import { icon } from "./icons";
import { computeSection, sumScores } from "./scores";
import type { Settings } from "./settings";
import {
	buildCsv,
	buildXlsx,
	type CellValue,
	excelDate,
	type Sheet,
} from "./xlsx";

/**
 * "Exporteren" next to Smartschool's own filter buttons: every evaluation in
 * the table as Excel or CSV, for people who want to do their own math.
 */

const FILTERS = ".table-page__header__filters";
const MENU_OPEN = "sg-export--open";

/** The top-level course for each row: "Wiskunde" for "Wiskunde > Algebra". */
function courseNames(
	rows: Section["rows"],
): Array<{ course: string; part: string }> {
	const parents: string[] = [];
	return rows.map((row) => {
		parents.length = Math.min(parents.length, row.indentation);
		parents[row.indentation] = row.name;
		const course = parents.find(Boolean) ?? row.name;
		return { course, part: course === row.name ? "" : row.name };
	});
}

const ratio = (numerator: number, denominator: number) =>
	denominator > 0 ? numerator / denominator : null;

export function buildSheets(
	sections: readonly Section[],
	fallbackYear: string,
	skipNonCounting: boolean,
): { evaluations: Sheet; courses: Sheet } {
	const evaluationRows: CellValue[][] = [];
	const courseRows: CellValue[][] = [];
	const bold = new Set<number>();

	for (const section of sections) {
		const year = section.label ?? fallbackYear;
		const rows = section.rows.filter((row) => row.name !== TOTAL_ROW_NAME);
		const names = courseNames(rows);

		rows.forEach((row, index) => {
			const { course, part } = names[index] ?? { course: row.name, part: "" };
			const all = [
				...row.scores.map((score) => ({ score, counts: true })),
				...row.skipped.map((score) => ({ score, counts: false })),
			];
			for (const { score, counts } of all) {
				const info = getEvaluationInfo(score.id);
				evaluationRows.push([
					year,
					course,
					part,
					score.label ?? info?.name ?? "",
					info?.component ?? "",
					score.period ?? info?.period ?? "",
					info?.date ? excelDate(info.date) : null,
					score.numerator,
					score.denominator,
					ratio(score.numerator, score.denominator),
					counts && info?.doesCount !== false ? "Ja" : "Nee",
				]);
			}
		});

		const counted = skipNonCounting
			? rows
			: rows.map((row) => ({
					...row,
					scores: [...row.scores, ...row.skipped],
				}));
		const { results } = computeSection(counted);
		counted.forEach((row, index) => {
			const total = results[index]?.total;
			if (!total) {
				return;
			}
			const { course, part } = names[index] ?? { course: row.name, part: "" };
			courseRows.push([
				year,
				course,
				part,
				total.numerator,
				total.denominator,
				total.percentage / 100,
				total.count,
			]);
		});
		const total = sumScores(counted.flatMap((row) => row.scores));
		if (total) {
			bold.add(courseRows.length);
			courseRows.push([
				year,
				TOTAL_ROW_NAME,
				"",
				total.numerator,
				total.denominator,
				total.percentage / 100,
				total.count,
			]);
		}
	}

	return {
		evaluations: {
			name: "Evaluaties",
			columns: [
				{ header: "Schooljaar", kind: "text", width: 26 },
				{ header: "Vak", kind: "text", width: 24 },
				{ header: "Onderdeel", kind: "text", width: 20 },
				{ header: "Evaluatie", kind: "text", width: 36 },
				{ header: "Soort", kind: "text", width: 20 },
				{ header: "Periode", kind: "text", width: 10 },
				{ header: "Datum", kind: "date", width: 12 },
				{ header: "Score", kind: "number", width: 9 },
				{ header: "Maximum", kind: "number", width: 10 },
				{ header: "Percentage", kind: "percent", width: 12 },
				{ header: "Telt mee", kind: "text", width: 10 },
			],
			rows: evaluationRows,
		},
		courses: {
			name: "Per vak",
			columns: [
				{ header: "Schooljaar", kind: "text", width: 26 },
				{ header: "Vak", kind: "text", width: 24 },
				{ header: "Onderdeel", kind: "text", width: 20 },
				{ header: "Punten", kind: "number", width: 10 },
				{ header: "Maximum", kind: "number", width: 10 },
				{ header: "Percentage", kind: "percent", width: 12 },
				{ header: "Evaluaties", kind: "number", width: 11 },
			],
			rows: courseRows,
			boldRows: bold,
		},
	};
}

/**
 * "6BO-A • 2026-2027", the way Smartschool labels a year in a multi-year
 * table, for a table that shows one year under "Huidig schooljaar" or a
 * date range. Falls back to the title text.
 */
export function yearLabel(
	range: string,
	years: readonly WorkYear[],
	today = new Date(),
): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	const day = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
	const shownYears = range.match(/\b\d{4}\b/g) ?? [];
	const matches = /huidig/i.test(range)
		? years.filter((year) => year.start <= day && day <= year.end)
		: shownYears.length === 2
			? years.filter(
					(year) =>
						year.start.startsWith(shownYears[0] ?? "") &&
						year.end.startsWith(shownYears[1] ?? ""),
				)
			: [];
	const [year] = matches;
	return matches.length === 1 && year
		? `${year.className} • ${year.start.slice(0, 4)}-${year.end.slice(0, 4)}`
		: range;
}

/** "2025-2026" from "1 sep 2025 tot en met 31 aug 2026", or today's date. */
export function exportFileName(range: string, extension: string): string {
	const years = [...new Set(range.match(/\b\d{4}\b/g) ?? [])];
	const name =
		years.length > 0 ? years.join("-") : new Date().toISOString().slice(0, 10);
	return `smartschool-resultaten-${name}.${extension}`;
}

function download(doc: Document, data: BlobPart, type: string, name: string) {
	const url = URL.createObjectURL(new Blob([data], { type }));
	const link = doc.createElement("a");
	link.href = url;
	link.download = name;
	link.style.display = "none";
	doc.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function exportTable(
	doc: Document,
	format: "xlsx" | "csv",
	settings: Settings,
) {
	const table = doc.querySelector<HTMLTableElement>("#results-table");
	if (!table) {
		return;
	}
	const range =
		doc
			.querySelector(".title-and-schoolyear-selector__period-container__period")
			?.textContent?.trim() ?? "";
	const { evaluations, courses } = buildSheets(
		readSections(table, settings.skipNonCounting),
		yearLabel(range, getWorkYears()),
		settings.skipNonCounting,
	);
	if (format === "xlsx") {
		download(
			doc,
			buildXlsx([evaluations, courses]) as Uint8Array<ArrayBuffer>,
			"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
			exportFileName(range, "xlsx"),
		);
	} else {
		download(
			doc,
			buildCsv(evaluations),
			"text/csv;charset=utf-8",
			exportFileName(range, "csv"),
		);
	}
}

let closeListener: ((event: Event) => void) | null = null;

function setOpen(wrapper: HTMLElement, open: boolean) {
	wrapper.classList.toggle(MENU_OPEN, open);
	wrapper
		.querySelector(".sg-export__button")
		?.setAttribute("aria-expanded", String(open));
	const doc = wrapper.ownerDocument;
	if (closeListener) {
		doc.removeEventListener("pointerdown", closeListener, true);
		doc.removeEventListener("keydown", closeListener, true);
		closeListener = null;
	}
	if (open) {
		closeListener = (event) => {
			const outside =
				event.type === "pointerdown" &&
				!wrapper.contains(event.target as Node | null);
			const pressedEscape =
				event.type === "keydown" && (event as KeyboardEvent).key === "Escape";
			if (outside || pressedEscape || !wrapper.isConnected) {
				setOpen(wrapper, false);
			}
		};
		doc.addEventListener("pointerdown", closeListener, true);
		doc.addEventListener("keydown", closeListener, true);
	}
}

let currentSettings: Settings | null = null;

function createButton(doc: Document): HTMLElement {
	const wrapper = doc.createElement("div");
	wrapper.className = "sg-export";

	const button = doc.createElement("button");
	button.type = "button";
	button.className = "btn dropdown-button sg-export__button";
	button.setAttribute("aria-haspopup", "menu");
	button.setAttribute("aria-expanded", "false");
	button.append(icon(doc, "download"), "Exporteren");
	button.addEventListener("click", () =>
		setOpen(wrapper, !wrapper.classList.contains(MENU_OPEN)),
	);

	const menu = doc.createElement("div");
	menu.className = "sg-export__menu";
	menu.setAttribute("role", "menu");
	const options: Array<["xlsx" | "csv", string, string]> = [
		["xlsx", "Excel", "Evaluaties en totalen per vak"],
		["csv", "CSV", "Alle evaluaties in één lijst"],
	];
	for (const [format, label, hint] of options) {
		const item = doc.createElement("button");
		item.type = "button";
		item.className = "sg-export__item";
		item.setAttribute("role", "menuitem");
		const title = doc.createElement("span");
		title.className = "sg-export__label";
		title.append(label, " ");
		const extension = doc.createElement("span");
		extension.className = "sg-export__extension";
		extension.textContent = `.${format}`;
		title.append(extension);
		const detail = doc.createElement("span");
		detail.className = "sg-export__hint";
		detail.textContent = hint;
		item.append(icon(doc, format === "xlsx" ? "grid" : "doc"), title, detail);
		item.addEventListener("click", () => {
			setOpen(wrapper, false);
			if (currentSettings) {
				exportTable(doc, format, currentSettings);
			}
		});
		menu.append(item);
	}

	wrapper.append(button, menu);
	return wrapper;
}

/** Keeps the button in Smartschool's header, which it redraws on every reload. */
export function renderExportButton(doc: Document, settings: Settings) {
	currentSettings = settings;
	const filters = doc.querySelector(FILTERS);
	const existing = doc.querySelector<HTMLElement>(".sg-export");
	const hasRows = doc.querySelector("#results-table tr.row--course") !== null;
	if (!(filters && settings.exportButton && hasRows)) {
		existing?.remove();
		return;
	}
	const wrapper = existing ?? createButton(doc);
	// Before "Filters wissen", which Smartschool shows and hides at the end of the row.
	const reset = filters.querySelector(":scope > .reset-filters-btn-container");
	const placed = reset
		? wrapper.nextElementSibling === reset
		: wrapper.parentElement === filters;
	if (!placed) {
		filters.insertBefore(wrapper, reset);
	}
}
