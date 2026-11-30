import { expect, test } from "bun:test";
import { parseEvaluations, parsePeriods, studentKey } from "./api";

test("parsePeriods keeps one entry per school year", () => {
	const year = (id: number, className: string, start: string) => ({
		name: "DW1",
		class: { name: className },
		skoreWorkYear: {
			id,
			dateRange: {
				start: `${start}-09-01T00:00:00+02:00`,
				end: `${Number(start) + 1}-08-31T00:00:00+02:00`,
			},
		},
	});
	expect(
		parsePeriods([
			year(24, "6BO-A", "2026"),
			year(24, "6BO-A", "2026"),
			year(23, "5BO-A", "2025"),
			{ name: "broken" },
		]),
	).toEqual([
		{ id: 24, className: "6BO-A", start: "2026-09-01", end: "2027-08-31" },
		{ id: 23, className: "5BO-A", start: "2025-09-01", end: "2026-08-31" },
	]);
	expect(parsePeriods(null)).toEqual([]);
});

test("parseEvaluations reads doesCount and the period", () => {
	const parsed = parseEvaluations([
		{
			identifier: "4997_5240_0_normal_1",
			name: "Toets",
			doesCount: true,
			period: { name: "DW1" },
		},
		{
			identifier: "4997_5240_0_normal_2",
			name: "Oefening",
			doesCount: false,
			date: "2026-11-30T00:00:00+01:00",
			component: "Gespreide evaluatie",
			period: { name: "DW2" },
		},
		{ name: "no id" },
	]);
	expect(parsed.size).toBe(2);
	expect(parsed.get("4997_5240_0_normal_2")).toEqual({
		name: "Oefening",
		period: "DW2",
		doesCount: false,
		date: "2026-11-30",
		component: "Gespreide evaluatie",
	});
});

test("studentKey scopes the cache to one student", () => {
	expect(studentKey("4997_5240_0_normal_414094")).toBe("4997_5240");
	expect(studentKey("garbage")).toBeNull();
});
