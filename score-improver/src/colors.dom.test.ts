import { expect, test } from "bun:test";
import { Window } from "happy-dom";
import { enhanceColors, swapsFor } from "./colors";

// Markup copied from the Smartschool results list, November 2026.
const LIST = `
<button class="evaluation-list-item c-orange-combo--100">
	<svg><circle style="stroke: var(--c-orange--200); stroke-width: 5px;"></circle>
	<circle style="stroke: var(--c-orange--500); stroke-width: 5px; stroke-linecap: round;"></circle></svg>
</button>
<button class="evaluation-list-item c-red-combo--100">
	<svg><circle style="stroke: var(--c-red--500); stroke-width: 5px;"></circle></svg>
</button>
<button class="evaluation-list-item c-blue-combo--100 selected"></button>`;

function page(): Document {
	const document = new Window().document as unknown as Document;
	document.body.innerHTML = LIST;
	return document;
}

test("enhanceColors swaps classes and stroke colors in the list", () => {
	const document = page();
	enhanceColors(document, swapsFor(false));
	const [orange, red, blue] = document.querySelectorAll("button");
	expect(orange?.className).toBe("evaluation-list-item c-green-combo--100");
	expect(orange?.querySelector("circle")?.getAttribute("style")).toContain(
		"var(--c-green--200)",
	);
	expect(red?.className).toBe("evaluation-list-item c-black-combo--100");
	expect(blue?.className).toBe(
		"evaluation-list-item c-blue-combo--100 selected",
	);
});

test("enhanceColors keeps red when asked", () => {
	const document = page();
	enhanceColors(document, swapsFor(true));
	expect(document.querySelectorAll("button")[1]?.className).toContain(
		"c-red-combo--100",
	);
});
