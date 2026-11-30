import type { WorkYear } from "./api";

export interface YearPreset {
	label: string;
	detail: string;
	/** "YYYY-MM-DD" */
	start: string;
	/** "YYYY-MM-DD" */
	end: string;
	kind: "year" | "graad" | "all";
}

/** "6BO-A" -> 6, "2EO3A" -> 2. Null when the class name doesn't start with a year number. */
export function gradeOf(className: string): number | null {
	const match = className.trim().match(/^(\d{1,2})(?!\d)/);
	if (!match?.[1]) {
		return null;
	}
	const grade = Number.parseInt(match[1], 10);
	return grade >= 1 && grade <= 7 ? grade : null;
}

/** 1 -> "1ste", 2 -> "2de", 8 -> "8ste" */
export function ordinal(n: number): string {
	return `${n}${n === 1 || n >= 8 ? "ste" : "de"}`;
}

const schoolYear = (year: WorkYear) =>
	`${year.start.slice(0, 4)}-${year.end.slice(0, 4)}`;

/**
 * Quick picks for the date range, built from the years the student actually
 * has results in. Someone who joined in the 2nd year gets no "1ste
 * middelbaar"; someone who stayed back gets both years, told apart by date.
 */
export function buildPresets(years: readonly WorkYear[]): YearPreset[] {
	const sorted = [...years].sort((a, b) => a.start.localeCompare(b.start));
	const presets: YearPreset[] = [];

	for (const year of sorted) {
		const grade = gradeOf(year.className);
		presets.push({
			label: grade ? `${ordinal(grade)} middelbaar` : year.className,
			detail: `${year.className} · ${schoolYear(year)}`,
			start: year.start,
			end: year.end,
			kind: "year",
		});
	}

	// A graad (1+2, 3+4, 5+6) only adds something when it covers two different years.
	const byGraad = new Map<number, WorkYear[]>();
	for (const year of sorted) {
		const grade = gradeOf(year.className);
		if (grade && grade <= 6) {
			const graad = Math.ceil(grade / 2);
			byGraad.set(graad, [...(byGraad.get(graad) ?? []), year]);
		}
	}
	for (const [graad, list] of [...byGraad].sort(([a], [b]) => a - b)) {
		const first = list[0];
		const last = list.at(-1);
		const distinctGrades = new Set(list.map((y) => gradeOf(y.className)));
		if (distinctGrades.size < 2 || !first || !last) {
			continue;
		}
		presets.push({
			label: `${ordinal(graad)} graad`,
			detail: `${schoolYear(first).slice(0, 4)}-${last.end.slice(0, 4)}`,
			start: first.start,
			end: last.end,
			kind: "graad",
		});
	}

	const first = sorted[0];
	const last = sorted.at(-1);
	const duplicate = presets.some(
		(p) => p.start === first?.start && p.end === last?.end,
	);
	if (sorted.length > 1 && first && last && !duplicate) {
		presets.push({
			label: "Alle jaren",
			detail: `${first.start.slice(0, 4)}-${last.end.slice(0, 4)}`,
			start: first.start,
			end: last.end,
			kind: "all",
		});
	}
	return presets;
}

/** "2025-09-01" -> local midnight, so the date picker's day buttons match. */
export function toLocalDate(day: string): Date {
	const [y, m, d] = day.split("-").map(Number);
	return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}
