import { describe, expect, test } from "bun:test";
import { seededRandom } from "./random";
import type { Palette } from "./scores";
import { colorFor, learnPalette, rewriteScores } from "./scores";

// Shape of /results/api/v1/evaluations/ as served in November 2026.
function evaluation(color: string, value: number, description: string) {
	return {
		graphic: { color, description, type: "percentage", value },
		name: "Toets",
	};
}

const schoolPalette = (): Palette => {
	const palette: Palette = new Map();
	learnPalette(
		[
			evaluation("red", 40, "4/10"),
			evaluation("orange", 56, "14/25"),
			evaluation("green", 70, "7/10"),
			evaluation("olive", 85, "8,5/10"),
			evaluation("blue", 92, "9,2/10"),
			evaluation("blue", 100, "10/10"),
		],
		palette,
	);
	return palette;
};

describe("rewriteScores in 100% mode", () => {
	test("sets X/Y to Y/Y and keeps the decimal format of Y", () => {
		const data = [
			evaluation("red", 37, "5,5/15"),
			evaluation("orange", 50, "3,5/7,5"),
		];
		rewriteScores(data, "perfect", schoolPalette());
		expect(data[0]?.graphic).toEqual({
			color: "blue",
			description: "15/15",
			type: "percentage",
			value: 100,
		});
		expect(data[1]?.graphic.description).toBe("7,5/7,5");
	});

	test("sets a plain percentage to 100%", () => {
		const data = {
			graphic: {
				color: "red",
				description: "45%",
				type: "percentage",
				value: 45,
			},
		};
		rewriteScores(data, "perfect", new Map());
		expect(data.graphic).toEqual({
			color: "olive",
			description: "100%",
			type: "percentage",
			value: 100,
		});
	});

	test("rewrites class averages in the details response too", () => {
		const data = {
			details: {
				centralTendencies: [
					{
						graphic: {
							color: "green",
							description: "6/10",
							type: "percentage",
							value: 60,
						},
					},
				],
			},
		};
		rewriteScores(data, "perfect", new Map());
		expect(data.details.centralTendencies[0]?.graphic.description).toBe(
			"10/10",
		);
	});

	test("leaves steel evaluations and non-score graphics alone", () => {
		const steel = evaluation("steel", 20, "2/10");
		const icon = { graphic: { type: "icon", value: "flag_germany" } };
		rewriteScores([steel, icon], "perfect", new Map());
		expect(steel.graphic.description).toBe("2/10");
		expect(icon.graphic).toEqual({ type: "icon", value: "flag_germany" });
	});
});

describe("rewriteScores in realism mode", () => {
	test("stays between 80% and 100% of the maximum", () => {
		for (const random of [0, 0.5, 0.999]) {
			const data = evaluation("red", 20, "4/20");
			rewriteScores(data, "realism", new Map(), () => () => random);
			const [score, max] = data.graphic.description.split("/").map(Number);
			expect(max).toBe(20);
			expect(score).toBeGreaterThanOrEqual(16);
			expect(score).toBeLessThanOrEqual(20);
			expect(data.graphic.value).toBe(Math.round(((score ?? 0) / 20) * 100));
		}
	});

	test("uses one decimal with a comma when the maximum has a decimal", () => {
		const data = evaluation("red", 20, "1,5/7,5");
		rewriteScores(data, "realism", new Map(), () => () => 0);
		expect(data.graphic.description).toBe("6/7,5");
		rewriteScores(data, "realism", new Map(), () => () => 0.999);
		expect(data.graphic.description).toBe("7,5/7,5");
	});

	test("picks the color the school uses for that percentage", () => {
		const data = evaluation("red", 20, "2/10");
		rewriteScores(data, "realism", schoolPalette(), () => () => 0);
		expect(data.graphic).toMatchObject({
			color: "olive",
			description: "8/10",
			value: 80,
		});
	});
});

test("realism gives the same score in the list and in the details response", () => {
	const listItem = { ...evaluation("red", 20, "2/10"), identifier: "4997_1" };
	const detail = { ...evaluation("red", 20, "2/10"), identifier: "4997_1" };
	rewriteScores([listItem], "realism", new Map());
	rewriteScores(detail, "realism", new Map());
	expect(detail.graphic.description).toBe(listItem.graphic.description);
});

test("seededRandom is stable per seed and stays in [0, 1)", () => {
	const a = seededRandom("4997_1/graphic");
	const b = seededRandom("4997_1/graphic");
	const values = Array.from({ length: 50 }, () => a());
	expect(values).toEqual(Array.from({ length: 50 }, () => b()));
	expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
	expect(seededRandom("other")()).not.toBe(values[0]);
});

test("off mode changes nothing", () => {
	const data = evaluation("red", 20, "2/10");
	rewriteScores(data, "off", new Map());
	expect(data.graphic.description).toBe("2/10");
});

test("colorFor falls back to the old colors when no real score is close", () => {
	expect(colorFor(95, new Map())).toBe("olive");
	expect(colorFor(85, new Map())).toBe("green");
	expect(colorFor(95, new Map([[40, "red"]]))).toBe("olive");
	expect(colorFor(95, schoolPalette())).toBe("blue");
	expect(colorFor(88, schoolPalette())).toBe("olive");
});
