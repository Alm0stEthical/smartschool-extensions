export interface Score {
	numerator: number;
	denominator: number;
}

/** A score read from one table cell, with what the tooltip needs to explain it. */
export interface Evaluation extends Score {
	id: string | null;
	label: string | null;
	period: string | null;
}

export interface Total extends Score {
	percentage: number;
	count: number;
}

/** One course row as read from the table, before any math. */
export interface CourseRow {
	name: string;
	indentation: number;
	scores: Score[];
}

export interface CourseResult {
	/** Percentage for this row, or null when it has no scored evaluations. */
	total: Total | null;
	/** True when the row has no evaluations of its own and sums its children. */
	isParent: boolean;
}

const SCORE_PATTERN = /(-?\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/;

/** Parses "8,5/20" or "8.5 / 20". Returns null for text without a usable score. */
export function parseScore(text: string | null | undefined): Score | null {
	if (!text) {
		return null;
	}
	const match = text.match(SCORE_PATTERN);
	if (!match?.[1] || !match[2]) {
		return null;
	}
	const numerator = Number.parseFloat(match[1].replace(",", "."));
	const denominator = Number.parseFloat(match[2].replace(",", "."));
	if (
		!(Number.isFinite(numerator) && Number.isFinite(denominator)) ||
		denominator <= 0
	) {
		return null;
	}
	return { numerator, denominator };
}

export function sumScores(scores: readonly Score[]): Total | null {
	let numerator = 0;
	let denominator = 0;
	for (const score of scores) {
		numerator += score.numerator;
		denominator += score.denominator;
	}
	if (denominator <= 0) {
		return null;
	}
	return {
		numerator,
		denominator,
		percentage: (numerator / denominator) * 100,
		count: scores.length,
	};
}

/**
 * Works out a percentage per row and one overall total for a single block of
 * rows (one school year). Rows are in table order; a row followed by rows
 * with a deeper indentation is a parent and, when it has no evaluations of its
 * own, gets the sum of all of its descendants.
 */
export function computeSection(rows: readonly CourseRow[]): {
	results: CourseResult[];
	total: Total | null;
} {
	const results: CourseResult[] = rows.map((row) => ({
		total: sumScores(row.scores),
		isParent: false,
	}));

	for (let i = 0; i < rows.length; i++) {
		const row = rows[i];
		if (!row || row.scores.length > 0) {
			continue;
		}
		const descendantScores: Score[] = [];
		for (let j = i + 1; j < rows.length; j++) {
			const child = rows[j];
			if (!child || child.indentation <= row.indentation) {
				break;
			}
			descendantScores.push(...child.scores);
		}
		if (
			i + 1 < rows.length &&
			(rows[i + 1]?.indentation ?? 0) > row.indentation
		) {
			results[i] = { total: sumScores(descendantScores), isParent: true };
		}
	}

	const allScores = rows.flatMap((row) => row.scores);
	return { results, total: sumScores(allScores) };
}

/** Smartschool's order: DW1, EX1, DW2, EX2. By the number in the name, then by name. */
export function comparePeriods(a: string, b: string): number {
	const number = (period: string) =>
		Number(period.match(/\d+/)?.[0] ?? Number.POSITIVE_INFINITY);
	return number(a) - number(b) || a.localeCompare(b, "nl", { numeric: true });
}

export type ColorScheme = "smartschool" | "classic";

/** Smartschool's own result colors: the same bands the table cells use. */
const SMARTSCHOOL_LEVELS = [
	[90, "blue"],
	[75, "olive"],
	[60, "green"],
	[50, "orange"],
	[0, "red"],
] as const;

/** The colors Smartschool Grid used up to version 3.0. */
const CLASSIC_LEVELS = [
	[90, "top"],
	[70, "high"],
	[60, "medium"],
	[50, "low"],
	[0, "fail"],
] as const;

export type ColorLevel =
	| (typeof SMARTSCHOOL_LEVELS)[number][1]
	| (typeof CLASSIC_LEVELS)[number][1];

export function colorLevel(
	percentage: number,
	scheme: ColorScheme = "smartschool",
): ColorLevel {
	const levels = scheme === "classic" ? CLASSIC_LEVELS : SMARTSCHOOL_LEVELS;
	for (const [minimum, level] of levels) {
		if (percentage >= minimum) {
			return level;
		}
	}
	return levels.at(-1)?.[1] ?? "red";
}

export function formatPercentage(percentage: number): string {
	return `${percentage.toFixed(1)}%`;
}

/** 16.25 -> "16,25", 8 -> "8". Belgian decimal comma, at most two decimals. */
export function formatNumber(value: number): string {
	return String(Number(value.toFixed(2))).replace(".", ",");
}

export function formatScore(score: Score): string {
	return `${formatNumber(score.numerator)}/${formatNumber(score.denominator)}`;
}

export function describeTotal(total: Total): string {
	return `${formatScore(total)} = ${formatPercentage(total.percentage)} (${total.count} ${total.count === 1 ? "evaluatie" : "evaluaties"})`;
}
