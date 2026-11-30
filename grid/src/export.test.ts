import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { buildSheets, exportFileName, yearLabel } from "./export";
import { readSections, TOTAL_ROW_NAME } from "./grid";
import { buildCsv, buildXlsx, crc32, excelDate, type Sheet } from "./xlsx";

const course = (name: string, indentation: number, scores: string[]) => `
<tr class="row row--course">
	<th class="cell cell--course"><div class="cell__content">
		<span style="--indentation: ${indentation};" class="cell__icon"></span>
		<span aria-label="${name}" class="cell__course-name">${name}</span>
	</div></th>
	${scores
		.map(
			(score) =>
				`<td class="cell cell--evaluation"><div class="evaluation-graphic" aria-label="Toets ${score} ma 3 nov 2026 ${score}"><span title="${score}" class="graphic__text">${score}</span></div></td>`,
		)
		.join("")}
</tr>`;

const yearHeader = (label: string) =>
	`<tr class="row row--class"><td class="cell"><h2 class="cell__title">${label}</h2></td></tr>`;

function sections(rows: string) {
	const document = new Window().document as unknown as Document;
	document.body.innerHTML = `<table id="results-table">${rows}</table>`;
	const table = document.querySelector("table") as HTMLTableElement;
	return readSections(table);
}

/** Reads a stored zip back: name to text, after checking every CRC. */
function unzip(bytes: Uint8Array): Map<string, string> {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const files = new Map<string, string>();
	const decoder = new TextDecoder();
	let at = 0;
	while (view.getUint32(at, true) === 0x04034b50) {
		const crc = view.getUint32(at + 14, true);
		const size = view.getUint32(at + 18, true);
		const nameLength = view.getUint16(at + 26, true);
		const name = decoder.decode(bytes.subarray(at + 30, at + 30 + nameLength));
		const data = bytes.subarray(
			at + 30 + nameLength,
			at + 30 + nameLength + size,
		);
		expect(crc32(data)).toBe(crc);
		files.set(name, decoder.decode(data));
		at += 30 + nameLength + size;
	}
	expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
	expect(view.getUint16(bytes.length - 12, true)).toBe(files.size);
	return files;
}

describe("crc32 and dates", () => {
	test("crc32 matches the standard check value", () => {
		expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
	});

	test("Excel day numbers", () => {
		expect(excelDate("1900-03-01")).toBe(61);
		expect(excelDate("2026-11-30")).toBe(46356);
		expect(excelDate("nope")).toBeNull();
	});
});

describe("buildSheets", () => {
	const table = [
		yearHeader("6BO-A • 2026-2027"),
		course(TOTAL_ROW_NAME, 0, []),
		course("Aardrijkskunde", 1, ["6,8/15", "2/2"]),
		course("Bedrijfseconomie Totaal", 1, []),
		course("Bedrijfseconomie (deel 1)", 2, ["2/3", "14,5/22"]),
		yearHeader("5BO-A • 2025-2026"),
		course("Wiskunde", 1, ["7/15"]),
	].join("");
	const { evaluations, courses } = buildSheets(sections(table), "", true);

	test("one row per evaluation, with the top course and the part", () => {
		expect(evaluations.rows).toHaveLength(5);
		expect(evaluations.rows[0]?.slice(0, 4)).toEqual([
			"6BO-A • 2026-2027",
			"Aardrijkskunde",
			"",
			"Toets 6,8/15",
		]);
		expect(evaluations.rows[2]?.slice(1, 3)).toEqual([
			"Bedrijfseconomie Totaal",
			"Bedrijfseconomie (deel 1)",
		]);
		const [score, maximum, percentage, counts] =
			evaluations.rows[0]?.slice(7) ?? [];
		expect([score, maximum, counts]).toEqual([6.8, 15, "Ja"]);
		expect(percentage).toBeCloseTo(6.8 / 15);
	});

	test("per course, parents summed, one bold total per year", () => {
		const names = courses.rows.map((row) => `${row[1]}|${row[2]}`);
		expect(names).toEqual([
			"Aardrijkskunde|",
			"Bedrijfseconomie Totaal|",
			"Bedrijfseconomie Totaal|Bedrijfseconomie (deel 1)",
			`${TOTAL_ROW_NAME}|`,
			"Wiskunde|",
			`${TOTAL_ROW_NAME}|`,
		]);
		// 6,8+2+2+14,5 = 25,3 over 15+2+3+22 = 42
		expect(courses.rows[3]?.slice(3, 5)).toEqual([25.3, 42]);
		expect(courses.rows[3]?.[5]).toBeCloseTo(25.3 / 42);
		expect([...(courses.boldRows ?? [])]).toEqual([3, 5]);
	});

	test("a single-year table uses the title as the year", () => {
		const single = buildSheets(
			sections(course("Wiskunde", 1, ["7/15"])),
			"Huidig schooljaar",
			true,
		);
		expect(single.evaluations.rows[0]?.[0]).toBe("Huidig schooljaar");
	});
});

const sample: Sheet = {
	name: "Evaluaties",
	columns: [
		{ header: "Vak", kind: "text", width: 20 },
		{ header: "Datum", kind: "date", width: 12 },
		{ header: "Score", kind: "number", width: 8 },
		{ header: "Percentage", kind: "percent", width: 10 },
	],
	rows: [
		['Frans; "oral" & <toets>', excelDate("2026-11-30"), 8.5, 0.425],
		["Wiskunde", null, 0.1 + 0.2, null],
	],
};

describe("buildCsv", () => {
	test("semicolons, decimal commas, quoted text, Belgian dates", () => {
		expect(buildCsv(sample)).toBe(
			'﻿Vak;Datum;Score;Percentage (%)\r\n"Frans; ""oral"" & <toets>";30/11/2026;8,5;42,5\r\nWiskunde;;0,3;\r\n',
		);
	});
});

describe("buildXlsx", () => {
	const files = unzip(buildXlsx([sample, { ...sample, name: "Per vak" }]));

	test("has the parts Excel needs", () => {
		expect([...files.keys()]).toEqual([
			"[Content_Types].xml",
			"_rels/.rels",
			"xl/workbook.xml",
			"xl/_rels/workbook.xml.rels",
			"xl/styles.xml",
			"xl/worksheets/sheet1.xml",
			"xl/worksheets/sheet2.xml",
		]);
		expect(files.get("xl/workbook.xml")).toContain('<sheet name="Per vak"');
	});

	test("drops characters XML does not allow", () => {
		const odd = unzip(
			buildXlsx([
				{
					...sample,
					rows: [
						[
							`a${String.fromCharCode(1)}b${String.fromCharCode(0xffff)}c`,
							null,
							null,
							null,
						],
					],
				},
			]),
		);
		expect(odd.get("xl/worksheets/sheet1.xml")).toContain(">abc</t>");
	});

	test("escapes text and writes numbers with their format", () => {
		const sheet = files.get("xl/worksheets/sheet1.xml") ?? "";
		expect(sheet).toContain(
			'<t xml:space="preserve">Frans; &quot;oral&quot; &amp; &lt;toets&gt;</t>',
		);
		expect(sheet).toContain('<c r="B2" s="3"><v>46356</v></c>');
		expect(sheet).toContain('<c r="D2" s="2"><v>0.425</v></c>');
		expect(sheet).not.toContain('r="B3"');
		expect(sheet).toContain('<autoFilter ref="A1:D3"/>');
	});
});

describe("yearLabel", () => {
	const years = [
		{ id: 1, className: "5BO-A", start: "2025-09-01", end: "2026-08-31" },
		{ id: 2, className: "6BO-A", start: "2026-09-01", end: "2027-08-31" },
	];
	const today = new Date(2026, 10, 30);

	test("names the current year after the class", () => {
		expect(yearLabel("Huidig schooljaar", years, today)).toBe(
			"6BO-A • 2026-2027",
		);
	});

	test("matches a date range of exactly one year", () => {
		expect(yearLabel("1 sep 2025 tot en met 31 aug 2026", years, today)).toBe(
			"5BO-A • 2025-2026",
		);
	});

	test("keeps the title for anything else", () => {
		const range = "1 sep 2025 tot en met 31 aug 2027";
		expect(yearLabel(range, years, today)).toBe(range);
		expect(yearLabel("Huidig schooljaar", [], today)).toBe("Huidig schooljaar");
	});
});

describe("exportFileName", () => {
	test("names the file after the school years", () => {
		expect(exportFileName("1 sep 2025 tot en met 31 aug 2026", "xlsx")).toBe(
			"smartschool-resultaten-2025-2026.xlsx",
		);
		expect(exportFileName("Huidig schooljaar", "csv")).toMatch(
			/^smartschool-resultaten-\d{4}-\d{2}-\d{2}\.csv$/,
		);
	});
});
