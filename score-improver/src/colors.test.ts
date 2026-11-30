import { expect, test } from "bun:test";
import { swapClass, swapStyle, swapsFor } from "./colors";

test("swapClass turns warning colors green and red black", () => {
	const swaps = swapsFor(false);
	expect(swapClass("c-orange-combo--100", swaps)).toBe("c-green-combo--100");
	expect(swapClass("c-yellow-combo--200", swaps)).toBe("c-green-combo--200");
	expect(swapClass("c-red-combo--100", swaps)).toBe("c-black-combo--100");
	expect(swapClass("smsc-svg--message_feedback_red--16", swaps)).toBe(
		"smsc-svg--message_feedback_black--16",
	);
	expect(swapClass("c-blue-combo--100", swaps)).toBeNull();
	expect(swapClass("evaluation-list-item", swaps)).toBeNull();
});

test("Keep Red Points leaves red alone", () => {
	expect(swapClass("c-red-combo--100", swapsFor(true))).toBeNull();
});

test("swapStyle replaces color variables only", () => {
	const style =
		"stroke: var(--c-orange--500); stroke-width: 5px; fill: var(--c-blue--200)";
	expect(swapStyle(style, swapsFor(false))).toBe(
		"stroke: var(--c-green--500); stroke-width: 5px; fill: var(--c-blue--200)",
	);
});
