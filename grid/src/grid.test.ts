import { beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { renderGrid, TOTAL_ROW_NAME } from "./grid";
import { DEFAULT_SETTINGS } from "./settings";

// Markup copied from the live Smartschool results table (November 2026).
const course = (name: string, indentation: number, scores: string[]) => `
<tr scope="row" class="row row--course js-row-course">
	<th scope="row" class="cell cell--course js-cell-fixed cell--fixed"><div class="cell__content">
		<span style="--indentation: ${indentation};" aria-hidden="true" class="cell__icon smsc-svg--24"></span>
		<span aria-label="${name}" class="cell__course-name">${name}</span>
	</div></th>
	${scores
		.map(
			(
				score,
			) => `<td class="cell cell--evaluation js-cell-evaluation evaluation"><button class="evaluation__content">
			<div class="evaluation-graphic"><div class="graphic"><span title="${score}" class="graphic__text">${score}</span></div></div>
		</button></td>`,
		)
		.join("")}
	${'<td class="cell cell--spacer">&nbsp;</td>'.repeat(3 - scores.length)}
</tr>`;

const yearHeader = (label: string) => `
<tr class="row row--class"><td class="cell cell--class js-cell-fixed cell--fixed"><div class="cell__content">
	<h2 class="title--2 cell__title">${label}</h2>
</div></td><td class="cell cell--spacer">&nbsp;</td></tr>`;

const year2026 = [
	course(TOTAL_ROW_NAME, 0, []),
	course("Aardrijkskunde", 1, ["6,8/15", "2/2", "7,5/12"]),
	course("Bedrijfseconomie Totaal", 1, []),
	course("Bedrijfseconomie (deel 1)", 2, ["2/3", "14,5/22"]),
	course("Bedrijfseconomie stage", 2, []),
	course("Wiskunde", 1, ["7/15", "12,5/15"]),
].join("");

const year2025 = [
	course(TOTAL_ROW_NAME, 0, []),
	course("Aardrijkskunde", 1, ["8,5/20"]),
	course("Bedrijfseconomie Totaal", 1, []),
	course("Bedrijfseconomie (DGM)", 2, ["1,5/3", "10/10"]),
].join("");

const page = (rows: string) => `
<div class="table-page__header"><header class="table-page__header__title"><h1>Tabel</h1></header></div>
<div class="table-page__container">
	<div class="table-page__container__wrapper"><table id="results-table">${rows}</table></div>
</div>`;

let document: Document;

beforeEach(() => {
	document = new Window().document as unknown as Document;
});

const badge = (name: string, nth = 0) =>
	[...document.querySelectorAll(".cell__course-name")]
		.filter((el) => el.getAttribute("aria-label") === name)
		[nth]?.querySelector(".sg-inline-percentage")?.textContent ?? null;

const totalRowCount = () =>
	[...document.querySelectorAll(".cell__course-name")].filter(
		(el) => el.getAttribute("aria-label") === TOTAL_ROW_NAME,
	).length;

describe("single school year", () => {
	beforeEach(() => {
		document.body.innerHTML = page(year2026);
	});

	test("labels every course and the TOTAALPERCENTAGE row", () => {
		const summary = renderGrid(document);
		// 6,8+2+7,5+2+14,5+7+12,5 = 52,3 over 15+2+12+3+22+15+15 = 84
		expect(summary?.total?.percentage).toBeCloseTo((52.3 / 84) * 100, 5);
		expect(badge(TOTAL_ROW_NAME)).toBe("62.3%");
		expect(badge("Aardrijkskunde")).toBe("56.2%");
		expect(badge("Bedrijfseconomie Totaal")).toBe("66.0%");
		expect(badge("Bedrijfseconomie stage")).toBeNull();
		// One year: the row is the only total, no bar or title badge repeating it.
		expect(document.querySelector(".sg-total-sticky")).toBeNull();
		expect(document.querySelector(".sg-total-badge")).toBeNull();
	});

	test("the title badge is opt-in", () => {
		renderGrid(document, { ...DEFAULT_SETTINGS, headerBadge: true });
		expect(document.querySelector(".sg-total-badge")?.textContent).toBe(
			"Totaal 62.3%",
		);
	});

	test("rendering again keeps Smartschool's TOTAALPERCENTAGE row", () => {
		renderGrid(document);
		renderGrid(document);
		renderGrid(document);
		expect(totalRowCount()).toBe(1);
		expect(badge(TOTAL_ROW_NAME)).toBe("62.3%");
		expect(document.querySelectorAll(".sg-inline-percentage")).toHaveLength(5);
		expect(document.querySelectorAll(".sg-meter")).toHaveLength(1);
	});

	test("updates when Smartschool changes a score", () => {
		renderGrid(document);
		const cell = document.querySelector('[title="2/2"]');
		cell?.setAttribute("title", "0/2");
		renderGrid(document);
		expect(badge("Aardrijkskunde")).toBe("49.3%");
	});
});

describe("several school years", () => {
	beforeEach(() => {
		document.body.innerHTML = page(
			yearHeader("6BO-A • 2026-2027") +
				year2026 +
				yearHeader("5BO-A • 2025-2026") +
				year2025,
		);
	});

	test("each year gets its own TOTAALPERCENTAGE", () => {
		renderGrid(document);
		renderGrid(document);
		expect(totalRowCount()).toBe(2);
		expect(badge(TOTAL_ROW_NAME, 0)).toBe("62.3%");
		// 8,5+1,5+10 = 20 over 20+3+10 = 33
		expect(badge(TOTAL_ROW_NAME, 1)).toBe("60.6%");
	});

	test("same-named parents keep their own year's numbers", () => {
		renderGrid(document);
		expect(badge("Bedrijfseconomie Totaal", 0)).toBe("66.0%");
		expect(badge("Bedrijfseconomie Totaal", 1)).toBe("88.5%");
	});

	test("the bar above the table lists every year", () => {
		renderGrid(document);
		renderGrid(document);
		expect(document.querySelectorAll(".sg-total-sticky")).toHaveLength(1);
		const items = [...document.querySelectorAll(".sg-sticky-item")].map(
			(el) => el.textContent,
		);
		// (52,3 + 20) / (84 + 33)
		expect(items).toEqual([
			"2 jaar samen 61.8%",
			"6BO-A • 2026-2027 62.3%",
			"5BO-A • 2025-2026 60.6%",
		]);
	});
});

describe("school without a TOTAALPERCENTAGE course", () => {
	test("adds one total row per year, once", () => {
		document.body.innerHTML = page(
			yearHeader("A") +
				course("Wiskunde", 0, ["5/10"]) +
				yearHeader("B") +
				course("Wiskunde", 0, ["10/10"]),
		);
		renderGrid(document);
		renderGrid(document);
		expect(document.querySelectorAll("tr[data-sg-synthetic]")).toHaveLength(2);
		expect(badge(TOTAL_ROW_NAME, 0)).toBe("50.0%");
		expect(badge(TOTAL_ROW_NAME, 1)).toBe("100.0%");
		const rows = [...document.querySelectorAll("tr")].map((row) =>
			row.classList.contains("row--class")
				? "year"
				: row.querySelector(".cell__course-name")?.getAttribute("aria-label"),
		);
		expect(rows).toEqual([
			"year",
			TOTAL_ROW_NAME,
			"Wiskunde",
			"year",
			TOTAL_ROW_NAME,
			"Wiskunde",
		]);
	});
});
