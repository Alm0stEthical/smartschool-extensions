/**
 * A small writer for .xlsx and .csv files, so the export needs no library.
 * An .xlsx file is a zip of XML parts; this stores them without compression.
 */

export type CellValue = string | number | null;

export type ColumnKind = "text" | "number" | "percent" | "date";

export interface Column {
	header: string;
	kind: ColumnKind;
	/** Width in characters. */
	width: number;
}

export interface Sheet {
	name: string;
	columns: Column[];
	rows: CellValue[][];
	/** Indexes into `rows` drawn in bold, such as totals. */
	boldRows?: ReadonlySet<number>;
}

// ---------------------------------------------------------------- zip

const CRC_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) {
			c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		}
		table[n] = c >>> 0;
	}
	return table;
})();

export function crc32(bytes: Uint8Array): number {
	let crc = 0xffffffff;
	for (const byte of bytes) {
		crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

/** A zip archive with every file stored as is (method 0). */
export function zip(files: ReadonlyArray<[name: string, content: string]>) {
	const encoder = new TextEncoder();
	const local: Uint8Array[] = [];
	const central: Uint8Array[] = [];
	let offset = 0;
	// 1 jan 2026, 00:00 in DOS format. A fixed date keeps the output stable.
	const dosTime = 0;
	const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

	for (const [name, content] of files) {
		const nameBytes = encoder.encode(name);
		const data = encoder.encode(content);
		const crc = crc32(data);

		const header = new DataView(new ArrayBuffer(30));
		header.setUint32(0, 0x04034b50, true);
		header.setUint16(4, 20, true); // version needed
		header.setUint16(6, 0x0800, true); // UTF-8 names
		header.setUint16(8, 0, true); // stored
		header.setUint16(10, dosTime, true);
		header.setUint16(12, dosDate, true);
		header.setUint32(14, crc, true);
		header.setUint32(18, data.length, true);
		header.setUint32(22, data.length, true);
		header.setUint16(26, nameBytes.length, true);
		header.setUint16(28, 0, true);
		local.push(new Uint8Array(header.buffer), nameBytes, data);

		const entry = new DataView(new ArrayBuffer(46));
		entry.setUint32(0, 0x02014b50, true);
		entry.setUint16(4, 20, true); // version made by
		entry.setUint16(6, 20, true);
		entry.setUint16(8, 0x0800, true);
		entry.setUint16(10, 0, true);
		entry.setUint16(12, dosTime, true);
		entry.setUint16(14, dosDate, true);
		entry.setUint32(16, crc, true);
		entry.setUint32(20, data.length, true);
		entry.setUint32(24, data.length, true);
		entry.setUint16(28, nameBytes.length, true);
		entry.setUint32(42, offset, true);
		central.push(new Uint8Array(entry.buffer), nameBytes);

		offset += 30 + nameBytes.length + data.length;
	}

	const centralSize = central.reduce((sum, part) => sum + part.length, 0);
	const end = new DataView(new ArrayBuffer(22));
	end.setUint32(0, 0x06054b50, true);
	end.setUint16(8, files.length, true);
	end.setUint16(10, files.length, true);
	end.setUint32(12, centralSize, true);
	end.setUint32(16, offset, true);

	const parts = [...local, ...central, new Uint8Array(end.buffer)];
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

// ---------------------------------------------------------------- xlsx

/**
 * Drops characters XML 1.0 does not allow, even escaped. Checked by code
 * point instead of a regex: Biome writes such a regex with the raw
 * characters, and Chrome refuses a content script that contains U+FFFE.
 */
function xmlSafe(text: string): string {
	let out = "";
	for (const char of text) {
		const code = char.codePointAt(0) ?? 0;
		const allowed =
			code === 0x9 ||
			code === 0xa ||
			code === 0xd ||
			(code >= 0x20 && code !== 0xfffe && code !== 0xffff);
		if (allowed) {
			out += char;
		}
	}
	return out;
}

function escapeXml(text: string): string {
	return xmlSafe(text)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

function columnName(index: number): string {
	let name = "";
	for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
		name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
	}
	return name;
}

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** "2026-11-30" to Excel's day number. */
export function excelDate(isoDay: string): number | null {
	const match = isoDay.match(/^(\d{4})-(\d{2})-(\d{2})/);
	if (!match) {
		return null;
	}
	const [, year, month, day] = match.map(Number) as [
		number,
		number,
		number,
		number,
	];
	return (Date.UTC(year, month - 1, day) - EXCEL_EPOCH) / 86_400_000;
}

// Style indexes into cellXfs below.
const STYLE = {
	text: 0,
	header: 1,
	percent: 2,
	date: 3,
	number: 4,
	boldText: 5,
	boldPercent: 6,
	boldNumber: 7,
} as const;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="0.0%"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="0.##"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFF2F5"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFB8C0C8"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
<xf numFmtId="166" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function cellXml(
	ref: string,
	value: CellValue,
	kind: ColumnKind,
	bold: boolean,
): string {
	if (value === null || value === "") {
		return "";
	}
	if (typeof value === "string" || kind === "text") {
		const style = bold ? STYLE.boldText : STYLE.text;
		return `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`;
	}
	if (!Number.isFinite(value)) {
		return "";
	}
	const style =
		kind === "percent"
			? bold
				? STYLE.boldPercent
				: STYLE.percent
			: kind === "date"
				? STYLE.date
				: bold
					? STYLE.boldNumber
					: STYLE.number;
	// Sums of decimals drift (153.39999999999998); scores never need more than 6 places.
	const shown = kind === "number" ? Math.round(value * 1e6) / 1e6 : value;
	return `<c r="${ref}" s="${style}"><v>${shown}</v></c>`;
}

function sheetXml(sheet: Sheet, selected: boolean): string {
	const { columns, rows } = sheet;
	const lastColumn = columnName(Math.max(columns.length - 1, 0));
	const lastRow = rows.length + 1;
	const header = `<row r="1">${columns
		.map(
			(column, index) =>
				`<c r="${columnName(index)}1" t="inlineStr" s="${STYLE.header}"><is><t xml:space="preserve">${escapeXml(column.header)}</t></is></c>`,
		)
		.join("")}</row>`;
	const body = rows
		.map((row, rowIndex) => {
			const r = rowIndex + 2;
			const bold = sheet.boldRows?.has(rowIndex) ?? false;
			const cells = columns
				.map((column, index) =>
					cellXml(
						`${columnName(index)}${r}`,
						row[index] ?? null,
						column.kind,
						bold,
					),
				)
				.join("");
			return `<row r="${r}">${cells}</row>`;
		})
		.join("");
	const cols = columns
		.map(
			(column, index) =>
				`<col min="${index + 1}" max="${index + 1}" width="${column.width}" customWidth="1"/>`,
		)
		.join("");
	return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:${lastColumn}${lastRow}"/>
<sheetViews><sheetView workbookViewId="0"${selected ? ' tabSelected="1"' : ""}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${cols}</cols>
<sheetData>${header}${body}</sheetData>
<autoFilter ref="A1:${lastColumn}${lastRow}"/>
</worksheet>`;
}

/** Excel refuses sheet names over 31 characters or with []:*?/\. */
function sheetName(name: string): string {
	return name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Blad";
}

export function buildXlsx(sheets: readonly Sheet[]): Uint8Array {
	const names = sheets.map((sheet) => sheetName(sheet.name));
	const lastCells = sheets.map(
		(sheet) =>
			`$A$1:$${columnName(Math.max(sheet.columns.length - 1, 0))}$${sheet.rows.length + 1}`,
	);
	const files: Array<[string, string]> = [
		[
			"[Content_Types].xml",
			`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
				.map(
					(_, index) =>
						`<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
				)
				.join("")}</Types>`,
		],
		[
			"_rels/.rels",
			`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
		],
		[
			"xl/workbook.xml",
			`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${names
				.map(
					(name, index) =>
						`<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
				)
				.join("")}</sheets><definedNames>${names
				.map(
					(name, index) =>
						`<definedName name="_xlnm._FilterDatabase" localSheetId="${index}" hidden="1">'${escapeXml(name.replace(/'/g, "''"))}'!${lastCells[index]}</definedName>`,
				)
				.join("")}</definedNames></workbook>`,
		],
		[
			"xl/_rels/workbook.xml.rels",
			`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
				.map(
					(_, index) =>
						`<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
				)
				.join(
					"",
				)}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
		],
		["xl/styles.xml", STYLES_XML],
		...sheets.map(
			(sheet, index) =>
				[
					`xl/worksheets/sheet${index + 1}.xml`,
					sheetXml(sheet, index === 0),
				] as [string, string],
		),
	];
	return zip(files);
}

// ---------------------------------------------------------------- csv

function csvNumber(value: number, kind: ColumnKind): string {
	if (kind === "date") {
		const date = new Date(EXCEL_EPOCH + value * 86_400_000);
		const day = String(date.getUTCDate()).padStart(2, "0");
		const month = String(date.getUTCMonth() + 1).padStart(2, "0");
		return `${day}/${month}/${date.getUTCFullYear()}`;
	}
	// Rounded so 0.1 + 0.2 never shows up as 0,30000000000000004.
	const shown =
		kind === "percent"
			? Math.round(value * 1e4) / 100
			: Math.round(value * 1e4) / 1e4;
	return String(shown).replace(".", ",");
}

function csvField(text: string): string {
	return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Semicolons and decimal commas, the way Excel opens a CSV with Belgian
 * settings. The byte order mark makes Excel read it as UTF-8 (é, ë).
 */
export function buildCsv(sheet: Sheet): string {
	const lines = [
		sheet.columns
			.map((column) =>
				csvField(
					column.kind === "percent" ? `${column.header} (%)` : column.header,
				),
			)
			.join(";"),
		...sheet.rows.map((row) =>
			sheet.columns
				.map((column, index) => {
					const value = row[index] ?? null;
					if (value === null) {
						return "";
					}
					return typeof value === "number"
						? csvNumber(value, column.kind)
						: csvField(value);
				})
				.join(";"),
		),
	];
	return `﻿${lines.join("\r\n")}\r\n`;
}
