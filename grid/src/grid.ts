import { markEntrance, setAnimatedValue } from "./animate";
import { getEvaluationInfo } from "./api";
import { icon } from "./icons";
import {
	type ColorScheme,
	type CourseRow,
	colorLevel,
	comparePeriods,
	computeSection,
	describeTotal,
	type Evaluation,
	formatPercentage,
	formatScore,
	parseScore,
	sumScores,
	type Total,
} from "./scores";
import { DEFAULT_SETTINGS, type Settings } from "./settings";

export const TOTAL_ROW_NAME = "TOTAALPERCENTAGE";

const TABLE_SELECTOR = "#results-table";
const BADGE_CLASS = "sg-inline-percentage";
const SYNTHETIC_ROW_ATTR = "data-sg-synthetic";
const TRAILING_DATE_AND_SCORE =
	/\s+(?:ma|di|wo|do|vr|za|zo)\s+\d{1,2}\s+\S+\s+\d{4}\s+\S+$/;

interface TableCourseRow extends CourseRow {
	element: HTMLTableRowElement;
	nameElement: HTMLElement;
	scores: Evaluation[];
	/** Evaluations Smartschool marks as not counting, left out of every sum. */
	skipped: Evaluation[];
}

export interface Section {
	/** Class and school year, for example "6BO-A • 2026-2027". Null for a single-year table. */
	label: string | null;
	headerRow: HTMLTableRowElement | null;
	rows: TableCourseRow[];
}

/** What a tooltip shows: how one percentage was built up. */
export interface Breakdown {
	title: string;
	kind: "course" | "parent" | "total";
	total: Total;
	lines: Array<{ label: string; total: Total; period: string | null }>;
	skipped: Evaluation[];
}

export interface PeriodTable {
	label: string | null;
	periods: string[];
	rows: Array<{
		name: string;
		indentation: number;
		cells: Array<Total | null>;
		total: Total | null;
	}>;
	totals: Array<Total | null>;
	total: Total | null;
}

export interface SectionSummary {
	label: string | null;
	total: Total | null;
	breakdown: Breakdown | null;
	periodTable: PeriodTable;
}

export interface GridSummary {
	total: Total | null;
	breakdown: Breakdown | null;
	sections: SectionSummary[];
}

const breakdowns = new WeakMap<Element, Breakdown>();

/** Lets other parts of the page (the list total) show a calculation tooltip. */
export function registerBreakdown(element: Element, breakdown: Breakdown) {
	breakdowns.set(element, breakdown);
}

/** The calculation behind a percentage label, for the tooltip. */
export function getBreakdown(element: Element): Breakdown | null {
	return breakdowns.get(element) ?? null;
}

function readIndentation(row: HTMLTableRowElement): number {
	const icon = row.querySelector<HTMLElement>(".cell__icon");
	const value = icon?.style.getPropertyValue("--indentation").trim();
	const parsed = value ? Number.parseInt(value, 10) : 0;
	return Number.isFinite(parsed) ? parsed : 0;
}

function readEvaluations(
	row: HTMLTableRowElement,
	skipNonCounting: boolean,
): { scores: Evaluation[]; skipped: Evaluation[] } {
	const scores: Evaluation[] = [];
	const skipped: Evaluation[] = [];
	for (const cell of row.querySelectorAll(".cell--evaluation")) {
		const text = cell.querySelector(".graphic__text");
		const score = parseScore(text?.getAttribute("title") ?? text?.textContent);
		if (!score) {
			continue;
		}
		const id =
			cell
				.querySelector("[evaluation-identifier]")
				?.getAttribute("evaluation-identifier") ?? null;
		const info = getEvaluationInfo(id);
		const ariaLabel = cell
			.querySelector(".evaluation-graphic")
			?.getAttribute("aria-label");
		const evaluation: Evaluation = {
			...score,
			id,
			label:
				info?.name ||
				ariaLabel?.replace(TRAILING_DATE_AND_SCORE, "").trim() ||
				null,
			period: info?.period ?? null,
		};
		if (skipNonCounting && info && !info.doesCount) {
			skipped.push(evaluation);
		} else {
			scores.push(evaluation);
		}
	}
	return { scores, skipped };
}

/** Every evaluation identifier in the table, so the API data can be fetched for them. */
export function readEvaluationIds(doc: Document): string[] {
	return [
		...doc.querySelectorAll(
			`${TABLE_SELECTOR} .cell--evaluation [evaluation-identifier]`,
		),
	].flatMap((el) => el.getAttribute("evaluation-identifier") ?? []);
}

/** Splits the table into one section per class/school year, in table order. */
export function readSections(
	table: HTMLTableElement,
	skipNonCounting = true,
): Section[] {
	const sections: Section[] = [];
	let current: Section | null = null;

	for (const row of table.rows) {
		if (row.hasAttribute(SYNTHETIC_ROW_ATTR)) {
			continue;
		}
		if (row.classList.contains("row--class")) {
			const title = row.querySelector(".cell__title");
			current = {
				label: title?.textContent?.trim() || null,
				headerRow: row,
				rows: [],
			};
			sections.push(current);
			continue;
		}
		if (!row.classList.contains("row--course")) {
			continue;
		}
		const nameElement = row.querySelector<HTMLElement>(".cell__course-name");
		const name =
			nameElement?.getAttribute("aria-label") ??
			nameElement?.firstChild?.textContent?.trim();
		if (!(nameElement && name)) {
			continue;
		}
		if (!current) {
			current = { label: null, headerRow: null, rows: [] };
			sections.push(current);
		}
		current.rows.push({
			element: row,
			nameElement,
			name,
			indentation: readIndentation(row),
			...readEvaluations(row, skipNonCounting),
		});
	}

	return sections;
}

function setBadge(
	nameElement: HTMLElement,
	total: Total | null,
	variant: "course" | "total",
	settings: Settings,
	breakdown: Breakdown | null,
	/** Position in the table, for the staggered entrance. */
	order = 0,
	/** Stable identity across Smartschool re-renders, for markEntrance. */
	key = "",
): void {
	let badge = nameElement.querySelector<HTMLElement>(
		`:scope > .${BADGE_CLASS}`,
	);
	if (!total) {
		badge?.remove();
		return;
	}
	if (!badge) {
		badge = nameElement.ownerDocument.createElement("span");
		badge.style.setProperty("--sg-i", String(order));
		markEntrance(badge, `badge|${key}|${variant}`);
		nameElement.append(badge);
	}
	const className = `${BADGE_CLASS} ${BADGE_CLASS}--${variant} sg-level--${colorLevel(total.percentage, settings.colorScheme)}`;
	if (badge.className !== className) {
		badge.className = className;
	}
	setAnimatedValue(badge, total.percentage, formatPercentage);
	if (settings.tooltips && breakdown) {
		breakdowns.set(badge, breakdown);
		badge.removeAttribute("title");
		badge.tabIndex = 0;
	} else {
		breakdowns.delete(badge);
		badge.title = describeTotal(total);
		badge.removeAttribute("tabindex");
	}
}

const METER_CELL = "sg-meter-cell";
const HIDDEN_ATTR = "data-sg-hidden";

/**
 * Smartschool lays cells out as fixed-width boxes, so colspan alone does
 * nothing: the meter cell gets the width from the first score column to the
 * last one. Measured on the row with the most columns (years in one table can
 * differ), with offsets so a running animation can't skew it, and never wider
 * than the visible part of a table that scrolls sideways.
 */
function meterWidth(
	row: HTMLTableRowElement,
	cell: HTMLTableCellElement,
): number | null {
	const table = row.closest("table");
	let reference: HTMLTableRowElement | null = null;
	for (const candidate of table?.rows ?? []) {
		if (
			candidate !== row &&
			candidate.classList.contains("row--course") &&
			!candidate.querySelector(`.${METER_CELL}`) &&
			candidate.cells.length > (reference?.cells.length ?? 2)
		) {
			reference = candidate;
		}
	}
	const from = reference?.cells[1];
	const to = reference?.cells[reference.cells.length - 1];
	const left = from?.offsetLeft ?? cell.offsetLeft;
	const span =
		from && to ? to.offsetLeft + to.offsetWidth - from.offsetLeft : null;
	const container = cell.offsetParent as HTMLElement | null;
	const visible =
		container && container.clientWidth > left
			? container.clientWidth - left
			: null;
	const width = Math.min(
		span ?? Number.POSITIVE_INFINITY,
		visible ?? Number.POSITIVE_INFINITY,
	);
	return Number.isFinite(width) && width > 0 ? Math.round(width) : null;
}

/**
 * Turns the empty cells of a TOTAALPERCENTAGE row into one wide cell with a
 * progress bar. Smartschool's cells stay in place: the first one spans the
 * row and the others are hidden, and both are undone when the row is turned off.
 */
function renderMeter(
	row: HTMLTableRowElement,
	total: Total | null,
	settings: Settings,
	key: string,
) {
	const spacers = [...row.cells].slice(1);
	const first = spacers[0];
	if (!first) {
		return;
	}
	if (!total) {
		first.classList.remove(METER_CELL);
		first.colSpan = 1;
		first.style.removeProperty("width");
		first.style.removeProperty("max-width");
		first.querySelector(".sg-meter")?.remove();
		for (const cell of spacers.slice(1)) {
			if (cell.hasAttribute(HIDDEN_ATTR)) {
				cell.removeAttribute(HIDDEN_ATTR);
				cell.hidden = false;
			}
		}
		return;
	}

	const cellWidth = meterWidth(row, first);
	if (cellWidth !== null) {
		const px = `${cellWidth}px`;
		if (first.style.width !== px) {
			first.style.width = px;
			first.style.maxWidth = px;
		}
	}
	first.classList.add(METER_CELL);
	if (first.colSpan !== spacers.length) {
		first.colSpan = spacers.length;
	}
	for (const cell of spacers.slice(1)) {
		if (!cell.hidden) {
			cell.hidden = true;
			cell.setAttribute(HIDDEN_ATTR, "");
		}
	}

	const doc = row.ownerDocument;
	let meter = first.querySelector<HTMLElement>(".sg-meter");
	if (!meter) {
		meter = doc.createElement("div");
		meter.className = "sg-meter";
		meter.setAttribute("aria-hidden", "true");
		markEntrance(meter, `meter|${key}`);
		const track = doc.createElement("div");
		track.className = "sg-meter__track";
		const fill = doc.createElement("div");
		fill.className = "sg-meter__fill";
		const pass = doc.createElement("div");
		pass.className = "sg-meter__pass";
		pass.title = "50%";
		track.append(fill, pass);
		const meta = doc.createElement("span");
		meta.className = "sg-meter__meta";
		meter.append(track, meta);
		first.replaceChildren(meter);
	}
	const level = `sg-meter sg-level--${colorLevel(total.percentage, settings.colorScheme)}`;
	if (meter.className !== level) {
		meter.className = level;
	}
	const width = `${Math.min(100, Math.max(0, total.percentage)).toFixed(2)}%`;
	if (meter.style.getPropertyValue("--sg-pct") !== width) {
		meter.style.setProperty("--sg-pct", width);
	}
	const meta = meter.querySelector<HTMLElement>(".sg-meter__meta");
	const text = `${formatScore(total)} punten · ${total.count} ${total.count === 1 ? "evaluatie" : "evaluaties"}`;
	if (meta && meta.textContent !== text) {
		meta.textContent = text;
	}
}

function createSyntheticTotalRow(
	doc: Document,
	columnCount: number,
): HTMLTableRowElement {
	const row = doc.createElement("tr");
	row.className = "row row--course sg-total-row";
	row.setAttribute(SYNTHETIC_ROW_ATTR, "");

	const th = doc.createElement("th");
	th.scope = "row";
	th.className = "cell cell--course js-cell-fixed cell--fixed";
	const content = doc.createElement("div");
	content.className = "cell__content";
	const icon = doc.createElement("span");
	icon.className = "cell__icon sg-total-icon";
	icon.setAttribute("aria-hidden", "true");
	const name = doc.createElement("span");
	name.className = "cell__course-name";
	name.setAttribute("aria-label", TOTAL_ROW_NAME);
	name.textContent = TOTAL_ROW_NAME;
	content.append(icon, name);
	th.append(content);
	row.append(th);

	for (let i = 1; i < columnCount; i++) {
		const spacer = doc.createElement("td");
		spacer.className = "cell cell--spacer";
		spacer.innerHTML = "&nbsp;";
		row.append(spacer);
	}
	return row;
}

/** Courses that sit directly under the section total: the lines of the total's tooltip and the period table. */
function topLevelIndexes(rows: readonly TableCourseRow[]): number[] {
	const candidates = rows
		.map((row, index) => ({ row, index }))
		.filter(({ row }) => row.name !== TOTAL_ROW_NAME);
	const minIndentation = Math.min(
		...candidates.map(({ row }) => row.indentation),
	);
	return candidates
		.filter(({ row }) => row.indentation === minIndentation)
		.map(({ index }) => index);
}

function descendantsOf(rows: readonly TableCourseRow[], index: number) {
	const parent = rows[index];
	const result: TableCourseRow[] = [];
	for (let j = index + 1; j < rows.length; j++) {
		const row = rows[j];
		if (!(row && parent) || row.indentation <= parent.indentation) {
			break;
		}
		result.push(row);
	}
	return result;
}

function buildPeriodTable(
	label: string | null,
	rows: readonly TableCourseRow[],
	topLevel: readonly number[],
): PeriodTable {
	const periods = periodsOf(rows);

	const tableRows = topLevel.flatMap((index) => {
		const row = rows[index];
		if (!row) {
			return [];
		}
		const evaluations = [
			...row.scores,
			...descendantsOf(rows, index).flatMap((child) => child.scores),
		];
		if (evaluations.length === 0) {
			return [];
		}
		return [
			{
				name: row.name,
				indentation: row.indentation,
				cells: periods.map((period) =>
					sumScores(evaluations.filter((e) => e.period === period)),
				),
				total: sumScores(evaluations),
			},
		];
	});

	const all = rows.flatMap((row) => row.scores);
	return {
		label,
		periods,
		rows: tableRows,
		totals: periods.map((period) =>
			sumScores(all.filter((e) => e.period === period)),
		),
		total: sumScores(all),
	};
}

function periodsOf(rows: readonly TableCourseRow[]): string[] {
	const periods = new Set<string>();
	for (const row of rows) {
		for (const evaluation of row.scores) {
			if (evaluation.period) {
				periods.add(evaluation.period);
			}
		}
	}
	return [...periods].sort(comparePeriods);
}

/**
 * Writes all percentages into the table. Safe to call any number of times:
 * it never removes Smartschool's own rows, only the labels and rows it added.
 */
export function renderTable(
	table: HTMLTableElement,
	settings: Settings = DEFAULT_SETTINGS,
): GridSummary {
	for (const row of table.querySelectorAll(`tr[${SYNTHETIC_ROW_ATTR}]`)) {
		row.remove();
	}
	table.classList.add("sg-grid");

	const sections = readSections(table, settings.skipNonCounting);
	// Another year is another set of numbers: they appear fresh instead of counting from the old year.
	const range =
		table.ownerDocument
			.querySelector(".title-and-schoolyear-selector__period-container__period")
			?.textContent?.trim() ?? "";
	const summaries: SectionSummary[] = [];

	for (const section of sections) {
		const { rows } = section;
		const { results, total } = computeSection(rows);
		const topLevel = topLevelIndexes(rows);
		const sectionSkipped = rows.flatMap((row) => row.skipped);

		const totalBreakdown: Breakdown | null = total
			? {
					title: `${section.label ? `${TOTAL_ROW_NAME} ${section.label}` : TOTAL_ROW_NAME}`,
					kind: "total",
					total,
					lines: topLevel.flatMap((index) => {
						const lineTotal = results[index]?.total;
						const row = rows[index];
						return lineTotal && row
							? [{ label: row.name, total: lineTotal, period: null }]
							: [];
					}),
					skipped: sectionSkipped,
				}
			: null;

		summaries.push({
			label: section.label,
			total,
			breakdown: totalBreakdown,
			periodTable: buildPeriodTable(section.label, rows, topLevel),
		});

		const sectionKey = section.label ?? range;
		let hasNativeTotalRow = false;
		rows.forEach((row, index) => {
			if (row.name === TOTAL_ROW_NAME) {
				hasNativeTotalRow = true;
				row.element.classList.toggle("sg-total-row", settings.totalRow);
				setBadge(
					row.nameElement,
					settings.totalRow ? total : null,
					"total",
					settings,
					totalBreakdown,
					0,
					sectionKey,
				);
				renderMeter(
					row.element,
					settings.totalRow ? total : null,
					settings,
					sectionKey,
				);
				return;
			}
			const result = results[index];
			const rowTotal = settings.coursePercentages
				? (result?.total ?? null)
				: null;
			let breakdown: Breakdown | null = null;
			if (rowTotal && result?.isParent) {
				const children = descendantsOf(rows, index);
				breakdown = {
					title: row.name,
					kind: "parent",
					total: rowTotal,
					lines: children.flatMap((child) => {
						const childTotal = sumScores(child.scores);
						return childTotal
							? [{ label: child.name, total: childTotal, period: null }]
							: [];
					}),
					skipped: children.flatMap((child) => child.skipped),
				};
			} else if (rowTotal) {
				breakdown = {
					title: row.name,
					kind: "course",
					total: rowTotal,
					lines: row.scores.map((evaluation) => ({
						label: evaluation.label ?? "Evaluatie",
						total: {
							numerator: evaluation.numerator,
							denominator: evaluation.denominator,
							percentage: (evaluation.numerator / evaluation.denominator) * 100,
							count: 1,
						},
						period: evaluation.period,
					})),
					skipped: row.skipped,
				};
			}
			setBadge(
				row.nameElement,
				rowTotal,
				"course",
				settings,
				breakdown,
				index,
				`${sectionKey}|${row.name}`,
			);
		});

		// Schools without a TOTAALPERCENTAGE course get our own row on top of the section.
		const firstRow = rows[0]?.element;
		if (!hasNativeTotalRow && settings.totalRow && total && firstRow) {
			const synthetic = createSyntheticTotalRow(
				table.ownerDocument,
				firstRow.cells.length,
			);
			firstRow.before(synthetic);
			const name = synthetic.querySelector<HTMLElement>(".cell__course-name");
			if (name) {
				setBadge(name, total, "total", settings, totalBreakdown, 0, sectionKey);
			}
			renderMeter(synthetic, total, settings, sectionKey);
		}
	}

	const sectionTotals = summaries.flatMap((s) => (s.total ? [s.total] : []));
	const summed = sumScores(sectionTotals);
	const total = summed
		? { ...summed, count: sectionTotals.reduce((n, t) => n + t.count, 0) }
		: null;
	const labelled = summaries.filter((s) => s.label && s.total);
	const breakdown: Breakdown | null = total
		? labelled.length > 1
			? {
					title: `${TOTAL_ROW_NAME} (alle jaren)`,
					kind: "total",
					total,
					lines: labelled.flatMap((s) =>
						s.total && s.label
							? [{ label: s.label, total: s.total, period: null }]
							: [],
					),
					skipped: summaries.flatMap((s) => s.breakdown?.skipped ?? []),
				}
			: (summaries.find((s) => s.breakdown)?.breakdown ?? null)
		: null;
	return { total, breakdown, sections: summaries };
}

function renderHeaderBadge(
	doc: Document,
	summary: GridSummary,
	settings: Settings,
) {
	const header = doc.querySelector(".table-page__header__title");
	let badge = doc.querySelector<HTMLElement>(".sg-total-badge");
	if (!(header && summary.total && settings.headerBadge)) {
		badge?.remove();
		return;
	}
	if (!badge) {
		badge = doc.createElement("span");
		badge.className = "sg-total-badge";
		markEntrance(badge, "header-badge");
		header.append(badge);
	}
	setAnimatedValue(
		badge,
		summary.total.percentage,
		(v) => `Totaal ${formatPercentage(v)}`,
	);
	if (settings.tooltips && summary.breakdown) {
		breakdowns.set(badge, summary.breakdown);
		badge.removeAttribute("title");
		badge.tabIndex = 0;
	} else {
		badge.title = describeTotal(summary.total);
	}
}

function renderStickyBar(
	doc: Document,
	summary: GridSummary,
	settings: Settings,
	scheme: ColorScheme,
) {
	const container = doc.querySelector(".table-page__container");
	let bar = doc.querySelector<HTMLElement>(".sg-total-sticky");
	const labelled = summary.sections.filter(
		(s): s is SectionSummary & { label: string; total: Total } =>
			Boolean(s.label && s.total),
	);
	// With one year the TOTAALPERCENTAGE row already says it all; the bar is for comparing years.
	if (
		!(container && summary.total && settings.stickyBar && labelled.length > 1)
	) {
		bar?.remove();
		return;
	}
	if (!bar) {
		bar = doc.createElement("div");
		bar.className = "sg-total-sticky";
		markEntrance(bar, "sticky-bar");
	}
	if (container.firstElementChild !== bar) {
		// Moves only when out of place, so the entrance doesn't replay.
		container.prepend(bar);
	}

	const parts: Array<{
		label: string;
		total: Total;
		main: boolean;
		breakdown: Breakdown | null;
	}> = [
		{
			label: `${labelled.length} jaar samen`,
			total: summary.total,
			main: true,
			breakdown: summary.breakdown,
		},
		...labelled.map((section) => ({
			label: section.label,
			total: section.total,
			main: false,
			breakdown: section.breakdown,
		})),
	];

	// Rebuild only when the set of items changes; otherwise update in place so numbers can count.
	const layout = parts.map((p) => p.label).join("|");
	if (bar.dataset.layout !== layout) {
		bar.dataset.layout = layout;
		bar.replaceChildren(
			...parts.map((part) => {
				const item = doc.createElement("span");
				item.className = part.main
					? "sg-sticky-item sg-sticky-item--main"
					: "sg-sticky-item";
				const label = doc.createElement("span");
				label.className = "sg-sticky-label";
				label.textContent = part.label;
				const value = doc.createElement("span");
				value.className = "sg-sticky-value";
				markEntrance(value, `sticky|${part.label}`);
				item.append(
					...(part.main ? [icon(doc, "sigma")] : []),
					label,
					" ",
					value,
				);
				return item;
			}),
		);
	}

	const items = bar.querySelectorAll<HTMLElement>(".sg-sticky-item");
	parts.forEach((part, i) => {
		const item = items[i];
		const value = item?.querySelector<HTMLElement>(".sg-sticky-value");
		if (!(item && value)) {
			return;
		}
		if (settings.tooltips && part.breakdown) {
			breakdowns.set(item, part.breakdown);
			item.tabIndex = 0;
			item.removeAttribute("title");
		} else {
			breakdowns.delete(item);
			item.removeAttribute("tabindex");
			item.title = describeTotal(part.total);
		}
		const className = `sg-sticky-value sg-level--${colorLevel(part.total.percentage, scheme)}`;
		if (value.className !== className) {
			value.className = className;
		}
		setAnimatedValue(value, part.total.percentage, formatPercentage);
	});
}

/** Renders everything on the results table page. Returns null when the table is not on the page. */
export function renderGrid(
	doc: Document,
	settings: Settings = DEFAULT_SETTINGS,
): GridSummary | null {
	const table = doc.querySelector<HTMLTableElement>(TABLE_SELECTOR);
	if (!table) {
		return null;
	}
	const summary = renderTable(table, settings);
	if (!table.querySelector("tr.row--course")) {
		// Smartschool is loading another year: keep the totals on screen until the new rows arrive.
		return summary;
	}
	renderHeaderBadge(doc, summary, settings);
	renderStickyBar(doc, summary, settings, settings.colorScheme);
	return summary;
}
