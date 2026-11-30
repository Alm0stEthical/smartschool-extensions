import { describe, expect, test } from "bun:test";
import {
	type CourseRow,
	colorLevel,
	computeSection,
	describeTotal,
	formatNumber,
	parseScore,
} from "./scores";

const s = (numerator: number, denominator: number) => ({
	numerator,
	denominator,
});

describe("parseScore", () => {
	test("reads Belgian decimal commas", () => {
		expect(parseScore("8,5/20")).toEqual(s(8.5, 20));
		expect(parseScore("16,9/30")).toEqual(s(16.9, 30));
	});

	test("reads dots and spaces", () => {
		expect(parseScore("8.5 / 20")).toEqual(s(8.5, 20));
	});

	test("reads decimal denominators", () => {
		expect(parseScore("7/12,5")).toEqual(s(7, 12.5));
	});

	test("keeps zero scores", () => {
		expect(parseScore("0/3")).toEqual(s(0, 3));
	});

	test("rejects text without a score", () => {
		expect(parseScore("")).toBeNull();
		expect(parseScore(null)).toBeNull();
		expect(parseScore("AFW")).toBeNull();
		expect(parseScore("ZG")).toBeNull();
		expect(parseScore("-/20")).toBeNull();
	});

	test("rejects a zero denominator", () => {
		expect(parseScore("5/0")).toBeNull();
	});
});

describe("computeSection", () => {
	test("sums points, not averages of percentages", () => {
		const rows: CourseRow[] = [
			{
				name: "Wiskunde",
				indentation: 0,
				scores: [s(7, 15), s(12.5, 15), s(6, 10), s(4, 10)],
			},
		];
		const { results, total } = computeSection(rows);
		expect(results[0]?.total?.percentage).toBeCloseTo(59.0, 1);
		expect(total?.percentage).toBeCloseTo(59.0, 1);
	});

	test("a parent without evaluations sums all of its children", () => {
		const rows: CourseRow[] = [
			{ name: "Bedrijfseconomie Totaal", indentation: 0, scores: [] },
			{ name: "deel 1", indentation: 1, scores: [s(2, 3), s(14.5, 22)] },
			{ name: "deel 2", indentation: 1, scores: [s(6, 21)] },
			{ name: "stage", indentation: 1, scores: [] },
			{ name: "Duits", indentation: 0, scores: [s(10, 20)] },
		];
		const { results, total } = computeSection(rows);
		expect(results[0]?.isParent).toBe(true);
		expect(results[0]?.total?.numerator).toBe(22.5);
		expect(results[0]?.total?.denominator).toBe(46);
		expect(results[3]?.total).toBeNull();
		expect(results[4]?.isParent).toBe(false);
		// Parent rows hold no scores of their own, so nothing is counted twice.
		expect(total?.numerator).toBe(32.5);
		expect(total?.denominator).toBe(66);
	});

	test("nested parents each get their own sum", () => {
		const rows: CourseRow[] = [
			{ name: "A", indentation: 0, scores: [] },
			{ name: "A1", indentation: 1, scores: [] },
			{ name: "A1a", indentation: 2, scores: [s(5, 10)] },
			{ name: "A2", indentation: 1, scores: [s(10, 10)] },
		];
		const { results } = computeSection(rows);
		expect(results[0]?.total?.percentage).toBe(75);
		expect(results[1]?.total?.percentage).toBe(50);
	});

	test("an empty row is not a parent", () => {
		const { results, total } = computeSection([
			{ name: "Zin- en Levensverkenning", indentation: 0, scores: [] },
		]);
		expect(results[0]).toEqual({ total: null, isParent: false });
		expect(total).toBeNull();
	});
});

test("Smartschool colors follow the bands seen on the results table", () => {
	// Measured on a live table: red 0-46.7, orange 50-56.3, green 60-73.3, olive 75-87.5, blue 90-100.
	expect(colorLevel(46.7)).toBe("red");
	expect(colorLevel(49.9)).toBe("red");
	expect(colorLevel(50)).toBe("orange");
	expect(colorLevel(59.9)).toBe("orange");
	expect(colorLevel(60)).toBe("green");
	expect(colorLevel(74.9)).toBe("green");
	expect(colorLevel(75)).toBe("olive");
	expect(colorLevel(89.9)).toBe("olive");
	expect(colorLevel(90)).toBe("blue");
	expect(colorLevel(100)).toBe("blue");
});

test("classic colors keep the 3.0 bands", () => {
	expect(colorLevel(90, "classic")).toBe("top");
	expect(colorLevel(89.9, "classic")).toBe("high");
	expect(colorLevel(70, "classic")).toBe("high");
	expect(colorLevel(60, "classic")).toBe("medium");
	expect(colorLevel(50, "classic")).toBe("low");
	expect(colorLevel(49.9, "classic")).toBe("fail");
});

test("formatNumber keeps two decimals and drops trailing zeros", () => {
	expect(formatNumber(16.25)).toBe("16,25");
	expect(formatNumber(8)).toBe("8");
	expect(formatNumber(52.300000000000004)).toBe("52,3");
});

test("describeTotal uses decimal commas", () => {
	expect(
		describeTotal({
			numerator: 22.5,
			denominator: 46,
			percentage: 48.913,
			count: 3,
		}),
	).toBe("22,5/46 = 48.9% (3 evaluaties)");
});
