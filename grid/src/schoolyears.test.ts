import { describe, expect, test } from "bun:test";
import type { WorkYear } from "./api";
import { buildPresets, gradeOf, ordinal } from "./schoolyears";
import { planSteps } from "./yearpicker";

// The years from a real account: joined in the 2nd year, now in the 6th.
const years: WorkYear[] = [
	{ id: 24, className: "6BO-A", start: "2026-09-01", end: "2027-08-31" },
	{ id: 23, className: "5BO-A", start: "2025-09-01", end: "2026-08-31" },
	{ id: 22, className: "4BO1A", start: "2024-09-01", end: "2025-08-31" },
	{ id: 21, className: "3BO1A", start: "2023-09-01", end: "2024-08-31" },
	{ id: 20, className: "2EO3A", start: "2022-09-01", end: "2023-08-31" },
];

test("gradeOf reads the year from the class name", () => {
	expect(gradeOf("6BO-A")).toBe(6);
	expect(gradeOf("2EO3A")).toBe(2);
	expect(gradeOf("7TSO")).toBe(7);
	expect(gradeOf("BO-A")).toBeNull();
	expect(gradeOf("2026")).toBeNull();
});

test("ordinal", () => {
	expect(ordinal(1)).toBe("1ste");
	expect(ordinal(2)).toBe("2de");
	expect(ordinal(6)).toBe("6de");
	expect(ordinal(8)).toBe("8ste");
});

test("only the years the student has, oldest first", () => {
	const labels = buildPresets(years).map((p) => p.label);
	expect(labels).toEqual([
		"2de middelbaar",
		"3de middelbaar",
		"4de middelbaar",
		"5de middelbaar",
		"6de middelbaar",
		"2de graad",
		"3de graad",
		"Alle jaren",
	]);
});

test("a graad with one year is left out", () => {
	const presets = buildPresets(years);
	expect(presets.find((p) => p.label === "1ste graad")).toBeUndefined();
	expect(presets.find((p) => p.label === "2de graad")).toMatchObject({
		start: "2023-09-01",
		end: "2025-08-31",
	});
});

test("a repeated year shows twice with its own dates", () => {
	const presets = buildPresets([
		{ id: 1, className: "3A", start: "2022-09-01", end: "2023-08-31" },
		{ id: 2, className: "3B", start: "2023-09-01", end: "2024-08-31" },
	]);
	expect(presets.map((p) => `${p.label} ${p.detail}`)).toEqual([
		"3de middelbaar 3A · 2022-2023",
		"3de middelbaar 3B · 2023-2024",
		"Alle jaren 2022-2024",
	]);
});

test("class names without a number fall back to the class name", () => {
	const presets = buildPresets([
		{ id: 1, className: "Kleuter", start: "2022-09-01", end: "2023-08-31" },
	]);
	expect(presets.map((p) => p.label)).toEqual(["Kleuter"]);
});

test("parsePickerText reads Smartschool's date buttons", async () => {
	const { parsePickerText } = await import("./yearpicker");
	expect(parsePickerText("1 sep 2025")).toBe("2025-09-01");
	expect(parsePickerText("31 aug 2027")).toBe("2027-08-31");
	expect(parsePickerText("3 mrt 2026")).toBe("2026-03-03");
	expect(parsePickerText("Huidig schooljaar")).toBeNull();
});

describe("planSteps", () => {
	const second = { start: "2022-09-01", end: "2023-08-31" };
	const fifth = { start: "2025-09-01", end: "2026-08-31" };
	const sixth = { start: "2026-09-01", end: "2027-08-31" };
	const secondGraad = { start: "2023-09-01", end: "2025-08-31" };
	const thirdGraad = { start: "2025-09-01", end: "2027-08-31" };
	const all = { start: "2022-09-01", end: "2027-08-31" };

	test("neighbouring years: the order that keeps the range in between valid", () => {
		// 6de to 5de: start first gives 2025-2027; end first would give 1 sep 2026 - 31 aug 2026.
		expect(planSteps(sixth, fifth, false)).toEqual(["start", "end"]);
		expect(planSteps(fifth, sixth, false)).toEqual(["end", "start"]);
	});

	test("only the date that changes is touched", () => {
		expect(planSteps(fifth, thirdGraad, false)).toEqual(["end"]);
		expect(planSteps(thirdGraad, sixth, false)).toEqual(["start"]);
		expect(planSteps(fifth, fifth, false)).toEqual([]);
	});

	test("shrinking both ends keeps the shortest range in between", () => {
		expect(planSteps(all, fifth, false)).toEqual(["start", "end"]);
	});

	test("far apart: the long but valid range in between, never an empty one", () => {
		// 2de to 6de: end first gives 2022-2027; start first would give 1 sep 2026 - 31 aug 2023.
		expect(planSteps(second, sixth, false)).toEqual(["end", "start"]);
		expect(planSteps(second, secondGraad, false)).toEqual(["end", "start"]);
		expect(planSteps(sixth, second, false)).toEqual(["start", "end"]);
	});

	test("from Huidig schooljaar the start goes first, it doesn't reload yet", () => {
		expect(planSteps(sixth, fifth, true)).toEqual(["start", "end"]);
		// Same end date: picking the custom option does the one load.
		expect(planSteps(sixth, thirdGraad, true)).toEqual(["start", "custom"]);
		// Old custom dates still in the fields: only switch them on.
		expect(planSteps(thirdGraad, thirdGraad, true)).toEqual(["custom"]);
	});
});
