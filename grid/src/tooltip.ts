import { type Breakdown, getBreakdown } from "./grid";
import {
	type ColorScheme,
	colorLevel,
	formatNumber,
	formatPercentage,
	formatScore,
	type Total,
} from "./scores";

const MAX_FORMULA_TERMS = 8;
const MAX_LINES = 14;
const GAP_PX = 8;

let tooltip: HTMLElement | null = null;
let currentTarget: Element | null = null;
let scheme: ColorScheme = "smartschool";

function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className: string,
	text?: string,
): HTMLElementTagNameMap[K] {
	const element = document.createElement(tag);
	element.className = className;
	if (text !== undefined) {
		element.textContent = text;
	}
	return element;
}

function percentage(total: Total) {
	return el(
		"span",
		`sg-tip-pct sg-level--${colorLevel(total.percentage, scheme)}`,
		formatPercentage(total.percentage),
	);
}

/** "(6,8 + 2 + 7,5) / (15 + 2 + 12)" when it fits, so the sum can be checked by hand. */
function formula(breakdown: Breakdown): string | null {
	const { lines } = breakdown;
	if (lines.length < 2 || lines.length > MAX_FORMULA_TERMS) {
		return null;
	}
	const top = lines.map((l) => formatNumber(l.total.numerator)).join(" + ");
	const bottom = lines
		.map((l) => formatNumber(l.total.denominator))
		.join(" + ");
	return `(${top}) / (${bottom})`;
}

export function buildTooltipContent(breakdown: Breakdown): HTMLElement {
	const root = el("div", "sg-tip-content");

	const head = el("div", "sg-tip-head");
	head.append(
		el("span", "sg-tip-title", breakdown.title),
		percentage(breakdown.total),
	);
	root.append(head);

	const list = el("div", "sg-tip-lines");
	const hidden = breakdown.lines.length - MAX_LINES;
	const shown =
		hidden > 1 ? breakdown.lines.slice(0, MAX_LINES - 1) : breakdown.lines;
	for (const line of shown) {
		const row = el("div", "sg-tip-line");
		const label = el("span", "sg-tip-label", line.label);
		label.title = line.label;
		row.append(label);
		row.append(
			el("span", "sg-tip-period", line.period ?? ""),
			el("span", "sg-tip-score", formatScore(line.total)),
			percentage(line.total),
		);
		list.append(row);
	}
	root.append(list);
	if (hidden > 1) {
		root.append(
			el(
				"div",
				"sg-tip-more",
				`+ ${breakdown.lines.length - shown.length} meer`,
			),
		);
	}

	const math = el("div", "sg-tip-math");
	const sum = formula(breakdown);
	if (sum) {
		math.append(el("div", "sg-tip-formula", `${sum} =`));
	}
	math.append(
		el(
			"div",
			"sg-tip-result",
			`${formatScore(breakdown.total)} = ${formatPercentage(breakdown.total.percentage)}`,
		),
	);
	root.append(math);

	const what =
		breakdown.kind === "course"
			? "Alle punten van dit vak opgeteld, gedeeld door het maximum."
			: "Punten van alle vakken samen opgeteld, gedeeld door het maximum. Een toets op 40 weegt dus meer dan een toets op 5.";
	root.append(el("p", "sg-tip-note", what));

	if (breakdown.skipped.length > 0) {
		const skipped = el("div", "sg-tip-skipped");
		skipped.append(
			el("div", "sg-tip-skipped-title", "Telt niet mee volgens Smartschool:"),
		);
		for (const evaluation of breakdown.skipped) {
			skipped.append(
				el(
					"div",
					"sg-tip-skipped-line",
					`${evaluation.label ?? "Evaluatie"} · ${formatScore(evaluation)}`,
				),
			);
		}
		root.append(skipped);
	}

	return root;
}

function position(target: Element) {
	if (!tooltip) {
		return;
	}
	const rect = target.getBoundingClientRect();
	const tip = tooltip.getBoundingClientRect();
	const viewportWidth = document.documentElement.clientWidth;
	const viewportHeight = document.documentElement.clientHeight;
	let left = rect.left;
	let top = rect.bottom + GAP_PX;
	tooltip.dataset.side = "below";
	if (left + tip.width > viewportWidth - GAP_PX) {
		left = Math.max(GAP_PX, viewportWidth - tip.width - GAP_PX);
	}
	if (top + tip.height > viewportHeight - GAP_PX) {
		top = Math.max(GAP_PX, rect.top - tip.height - GAP_PX);
		tooltip.dataset.side = "above";
	}
	tooltip.style.left = `${Math.round(left)}px`;
	tooltip.style.top = `${Math.round(top)}px`;
}

function show(target: Element, breakdown: Breakdown) {
	if (!tooltip) {
		tooltip = el("div", "sg-tooltip");
		tooltip.id = "sg-tooltip";
		tooltip.setAttribute("role", "tooltip");
		document.body.append(tooltip);
	}
	const wasOpen = tooltip.classList.contains("sg-tooltip--open");
	currentTarget = target;
	target.setAttribute("aria-describedby", tooltip.id);
	tooltip.replaceChildren(buildTooltipContent(breakdown));
	tooltip.classList.toggle("sg-tooltip--moving", wasOpen);
	position(target);
	// Opening: start from the closed state for one frame, then transition in.
	requestAnimationFrame(() => tooltip?.classList.add("sg-tooltip--open"));
}

function hide() {
	currentTarget?.removeAttribute("aria-describedby");
	currentTarget = null;
	tooltip?.classList.remove("sg-tooltip--open", "sg-tooltip--moving");
}

function findTarget(node: EventTarget | null): [Element, Breakdown] | null {
	let element = node instanceof Element ? node : null;
	for (let depth = 0; element && depth < 4; depth++) {
		const breakdown = getBreakdown(element);
		if (breakdown) {
			return [element, breakdown];
		}
		element = element.parentElement;
	}
	return null;
}

let installed = false;

export function installTooltips(colorScheme: ColorScheme) {
	scheme = colorScheme;
	if (installed) {
		return;
	}
	installed = true;

	const onEnter = (event: Event) => {
		const found = findTarget(event.target);
		if (found && found[0] !== currentTarget) {
			show(...found);
		}
	};
	const onLeave = (event: Event) => {
		const related = (event as FocusEvent | PointerEvent).relatedTarget;
		if (
			currentTarget &&
			!(related instanceof Node && currentTarget.contains(related))
		) {
			hide();
		}
	};

	document.addEventListener("pointerover", onEnter);
	document.addEventListener("focusin", onEnter);
	document.addEventListener("pointerout", (event) => {
		if (findTarget(event.target)) {
			onLeave(event);
		}
	});
	document.addEventListener("focusout", onLeave);
	document.addEventListener("keydown", (event) => {
		if (event.key === "Escape") {
			hide();
		}
	});
	window.addEventListener("scroll", hide, { passive: true, capture: true });
}

export function setTooltipScheme(colorScheme: ColorScheme) {
	scheme = colorScheme;
}
