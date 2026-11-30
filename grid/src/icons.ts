/**
 * Line icons drawn on a 24px grid, 2px stroke, in the text color, so they
 * follow Smartschool's colors and themes. Built with DOM calls, no innerHTML.
 */

const PATHS = {
	calendar: [
		"M8 2v4",
		"M16 2v4",
		"M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
		"M3 10h18",
	],
	layers: ["M12 2 2 7l10 5 10-5-10-5z", "m2 17 10 5 10-5", "m2 12 10 5 10-5"],
	range: [
		"M8 2v4",
		"M16 2v4",
		"M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
		"M3 10h18",
		"M7 15h10",
		"M7 15l2-2",
		"M7 15l2 2",
		"M17 15l-2-2",
		"M17 15l-2 2",
	],
	bolt: ["M13 2 3 14h9l-1 8 10-12h-9l1-8z"],
	grid: [
		"M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
		"M3 9h18",
		"M3 15h18",
		"M9 3v18",
	],
	sigma: ["M18 7V4H6l6 8-6 8h12v-3"],
	download: [
		"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
		"m7 10 5 5 5-5",
		"M12 15V3",
	],
	doc: [
		"M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
		"M14 2v6h6",
		"M8 13h8",
		"M8 17h8",
	],
} as const;

export type IconName = keyof typeof PATHS;

const SVG = "http://www.w3.org/2000/svg";

export function icon(doc: Document, name: IconName): SVGSVGElement {
	const svg = doc.createElementNS(SVG, "svg");
	svg.setAttribute("viewBox", "0 0 24 24");
	svg.setAttribute("aria-hidden", "true");
	svg.setAttribute("class", `sg-icon sg-icon--${name}`);
	for (const d of PATHS[name]) {
		const path = doc.createElementNS(SVG, "path");
		path.setAttribute("d", d);
		svg.append(path);
	}
	return svg;
}
