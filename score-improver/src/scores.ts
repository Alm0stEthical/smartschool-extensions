import { seededRandom } from "./random";
import type { ScoreMode } from "./settings";

interface Graphic {
	color?: unknown;
	description?: unknown;
	type?: unknown;
	value?: unknown;
}

/** Percentage to color, learned from the real scores. Each school sets its own color bands. */
export type Palette = Map<number, string>;

type Random = () => number;
/** Gives the random source for one score. The seed names the score, so it gets the same fake value every time. */
export type RandomFor = (seed: string) => Random;

const REALISM_MIN = 0.8;
// A learned color is only used when a real score lies this close to the fake one.
const PALETTE_REACH = 10;
// Colors Smartschool uses for evaluations that don't count; they say nothing about the bands.
const NEUTRAL_COLORS = new Set(["steel", "silver"]);

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function isNeutral(node: Record<string, unknown>): boolean {
	return isObject(node.graphic) && node.graphic.color === "steel";
}

/**
 * Calls `visit` for every score graphic. `path` names the graphic: the evaluation identifier
 * plus the keys below it, so the list and the details panel give the same path for the same score.
 */
function forEachGraphic(
	data: unknown,
	visit: (graphic: Graphic, path: string) => void,
	path = "",
): void {
	if (Array.isArray(data)) {
		for (const [index, item] of data.entries()) {
			forEachGraphic(item, visit, `${path}/${index}`);
		}
		return;
	}
	if (!isObject(data) || isNeutral(data)) {
		return;
	}
	const base = typeof data.identifier === "string" ? data.identifier : path;
	if (data.type === "percentage" || data.type === "text") {
		visit(data, base);
	}
	for (const [key, value] of Object.entries(data)) {
		forEachGraphic(value, visit, `${base}/${key}`);
	}
}

export function learnPalette(data: unknown, palette: Palette): void {
	forEachGraphic(data, (graphic) => {
		if (
			graphic.type === "percentage" &&
			typeof graphic.value === "number" &&
			typeof graphic.color === "string" &&
			!NEUTRAL_COLORS.has(graphic.color)
		) {
			palette.set(Math.round(graphic.value), graphic.color);
		}
	});
}

/** The color a real score of `percent` gets at this school, or the old default when we haven't seen one nearby. */
export function colorFor(percent: number, palette: Palette): string {
	let best: string | undefined;
	let bestDistance = PALETTE_REACH + 1;
	for (const [value, color] of palette) {
		const distance = Math.abs(value - percent);
		// On a tie, prefer the higher score so 95 between 90 (blue) and 100 (blue) stays blue.
		if (
			distance < bestDistance ||
			(distance === bestDistance && value > percent)
		) {
			best = color;
			bestDistance = distance;
		}
	}
	return best ?? (percent >= 90 ? "olive" : "green");
}

/** Parses "17,5" or "20" to a number. */
function parseScore(text: string): number {
	return Number(text.trim().replace(",", "."));
}

function formatScore(value: number, useComma: boolean): string {
	const text = String(Math.round(value * 10) / 10);
	return useComma ? text.replace(".", ",") : text;
}

/** Random score from 80% to 100% of `max`: whole numbers when max is whole, else one decimal. */
function realisticScore(max: number, random: Random): number {
	if (Number.isInteger(max)) {
		const min = Math.ceil(max * REALISM_MIN);
		return min + Math.floor(random() * (max - min + 1));
	}
	const min = Math.ceil(max * REALISM_MIN * 10);
	const top = Math.floor(max * 10);
	return (min + Math.floor(random() * (top - min + 1))) / 10;
}

function realisticPercent(random: Random): number {
	return 80 + Math.floor(random() * 21);
}

/** "X/Y" becomes a new score out of the same Y. Returns the new percentage, or null when Y isn't a number. */
function rewriteFraction(
	description: string,
	mode: Exclude<ScoreMode, "off">,
	random: Random,
): { description: string; percent: number } | null {
	const [, maxPart, ...rest] = description.split("/");
	const max = maxPart === undefined ? Number.NaN : parseScore(maxPart);
	if (rest.length > 0 || !Number.isFinite(max) || max <= 0) {
		return null;
	}
	const maxText = (maxPart ?? "").trim();
	if (mode === "perfect") {
		return { description: `${maxText}/${maxText}`, percent: 100 };
	}
	const score = realisticScore(max, random);
	const scoreText = formatScore(score, description.includes(","));
	return {
		description: `${scoreText}/${maxText}`,
		percent: Math.round((score / max) * 100),
	};
}

function rewriteGraphic(
	graphic: Graphic,
	mode: Exclude<ScoreMode, "off">,
	palette: Palette,
	random: Random,
): void {
	const { description, value } = graphic;
	const newPercent = () =>
		mode === "perfect" ? 100 : realisticPercent(random);

	if (
		graphic.type === "percentage" &&
		typeof description === "string" &&
		description
	) {
		const fraction = rewriteFraction(description, mode, random);
		const percent = fraction?.percent ?? newPercent();
		graphic.description = fraction?.description ?? `${percent}%`;
		graphic.value = percent;
		graphic.color = colorFor(percent, palette);
		return;
	}

	// Scores without a description only carry a number.
	if (typeof value === "number" && value !== 100 && !description) {
		const percent = newPercent();
		graphic.value = percent;
		graphic.color = colorFor(percent, palette);
	}
}

/** Rewrites every score in an evaluations API response in place. Evaluations marked steel are left alone. */
export function rewriteScores(
	data: unknown,
	mode: ScoreMode,
	palette: Palette,
	randomFor: RandomFor = seededRandom,
): void {
	if (mode === "off") {
		return;
	}
	forEachGraphic(data, (graphic, path) =>
		rewriteGraphic(graphic, mode, palette, randomFor(path)),
	);
}
