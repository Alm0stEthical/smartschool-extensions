import { markEntrance } from "./animate";
import type { GridSummary, PeriodTable } from "./grid";
import { icon } from "./icons";
import {
	type ColorScheme,
	colorLevel,
	describeTotal,
	formatPercentage,
	type Total,
} from "./scores";

const OPEN_KEY = "sg-overview-open";

function readOpen(): boolean {
	try {
		return localStorage.getItem(OPEN_KEY) === "1";
	} catch {
		return false;
	}
}

function writeOpen(open: boolean) {
	try {
		localStorage.setItem(OPEN_KEY, open ? "1" : "0");
	} catch {
		// Private window or blocked storage: the panel just starts closed next time.
	}
}

function cell(
	doc: Document,
	tag: "td" | "th",
	total: Total | null,
	scheme: ColorScheme,
): HTMLTableCellElement {
	const element = doc.createElement(tag);
	element.className = "sg-overview__value";
	if (total) {
		element.textContent = formatPercentage(total.percentage);
		element.classList.add(`sg-level--${colorLevel(total.percentage, scheme)}`);
		element.title = describeTotal(total);
	} else {
		element.textContent = "–";
		element.classList.add("sg-overview__empty");
	}
	return element;
}

function buildTable(
	doc: Document,
	data: PeriodTable,
	scheme: ColorScheme,
): HTMLElement {
	const wrapper = doc.createElement("div");
	wrapper.className = "sg-overview__section";
	if (data.label) {
		const heading = doc.createElement("h3");
		heading.className = "sg-overview__heading";
		heading.textContent = data.label;
		wrapper.append(heading);
	}

	const table = doc.createElement("table");
	table.className = "sg-overview__table";
	const head = table.createTHead().insertRow();
	for (const text of ["Vak", ...data.periods, "Totaal"]) {
		const th = doc.createElement("th");
		th.scope = "col";
		th.textContent = text;
		head.append(th);
	}

	const body = table.createTBody();
	for (const row of data.rows) {
		const tr = body.insertRow();
		const name = doc.createElement("th");
		name.scope = "row";
		name.textContent = row.name;
		tr.append(name);
		for (const total of row.cells) {
			tr.append(cell(doc, "td", total, scheme));
		}
		const sum = cell(doc, "td", row.total, scheme);
		sum.classList.add("sg-overview__sum");
		tr.append(sum);
	}

	const foot = table.createTFoot().insertRow();
	const label = doc.createElement("th");
	label.scope = "row";
	label.textContent = "Totaal";
	foot.append(label);
	for (const total of data.totals) {
		foot.append(cell(doc, "td", total, scheme));
	}
	foot.append(cell(doc, "td", data.total, scheme));

	const scroll = doc.createElement("div");
	scroll.className = "sg-overview__scroll";
	scroll.append(table);
	wrapper.append(scroll);
	return wrapper;
}

/**
 * "Overzicht per periode": a percentage per course and per period (DW1, EX 1, ...), per school year.
 * Hidden when a year has only one period, since the table would repeat the course percentages.
 */
export function renderOverview(
	doc: Document,
	summary: GridSummary | null,
	enabled: boolean,
	scheme: ColorScheme,
) {
	const container = doc.querySelector(".table-page__container");
	let panel = doc.querySelector<HTMLDetailsElement>(".sg-overview");
	const tables =
		summary?.sections
			.map((s) => s.periodTable)
			.filter((t) => t.periods.length > 1 && t.rows.length > 0) ?? [];

	if (!(enabled && container && tables.length > 0)) {
		panel?.remove();
		return;
	}

	const signature = JSON.stringify([
		scheme,
		tables.map((t) => [
			t.label,
			t.periods,
			t.rows.map((r) => [r.name, r.cells.map((c) => c?.percentage ?? null)]),
		]),
	]);

	if (!panel) {
		panel = doc.createElement("details");
		panel.className = "sg-overview";
		markEntrance(panel, "overview");
		panel.open = readOpen();
		panel.addEventListener("toggle", () => writeOpen(panel?.open ?? false));
	}
	// Keep it right under the total bar, also after Smartschool re-renders the page.
	const anchor = doc.querySelector(".sg-total-sticky");
	if (anchor && anchor.nextElementSibling !== panel) {
		// Only moves when it's out of place, so the entrance doesn't replay.
		anchor.after(panel);
	} else if (!anchor && container.firstElementChild !== panel) {
		container.prepend(panel);
	}

	if (panel.dataset.signature === signature) {
		return;
	}
	panel.dataset.signature = signature;

	const summaryElement = doc.createElement("summary");
	summaryElement.className = "sg-overview__summary";
	summaryElement.append(icon(doc, "grid"), "Overzicht per periode");
	panel.replaceChildren(
		summaryElement,
		...tables.map((t) => buildTable(doc, t, scheme)),
	);
}
