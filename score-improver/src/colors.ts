/** Score colors swapped by the color enhancer. Red only when "Keep Red Points" is off. */
const SOFT_SWAPS: Record<string, string> = {
	orange: "green",
	tangerine: "green",
	yellow: "green",
};
const RED_SWAP: Record<string, string> = { red: "black" };

export type Swaps = Record<string, string>;

export function swapsFor(keepRedPoints: boolean): Swaps {
	return keepRedPoints ? { ...SOFT_SWAPS } : { ...SOFT_SWAPS, ...RED_SWAP };
}

const CLASS_PATTERN =
	/^(?<prefix>c-|smsc-svg--message_feedback_)(?<color>[a-z]+)(?<suffix>-combo.*|--16)$/u;
const STYLE_PATTERN = /--c-(?<color>[a-z]+)--/gu;

/** "c-orange-combo--100" becomes "c-green-combo--100". Returns null when nothing changes. */
export function swapClass(className: string, swaps: Swaps): string | null {
	const match = CLASS_PATTERN.exec(className);
	const color = match?.groups?.color;
	const to = color ? swaps[color] : undefined;
	if (!(match?.groups && to)) {
		return null;
	}
	return `${match.groups.prefix}${to}${match.groups.suffix}`;
}

/** "stroke: var(--c-red--500)" becomes "stroke: var(--c-black--500)". */
export function swapStyle(style: string, swaps: Swaps): string {
	return style.replace(STYLE_PATTERN, (whole, color: string) => {
		const to = swaps[color];
		return to ? `--c-${to}--` : whole;
	});
}

const CANDIDATES =
	'[class*="-combo"], [class*="message_feedback_"], [style*="--c-"]';

export function enhanceColors(root: ParentNode, swaps: Swaps): void {
	for (const element of root.querySelectorAll(CANDIDATES)) {
		for (const className of [...element.classList]) {
			const next = swapClass(className, swaps);
			if (next) {
				element.classList.replace(className, next);
			}
		}
		const style = element.getAttribute("style");
		if (style) {
			const next = swapStyle(style, swaps);
			if (next !== style) {
				element.setAttribute("style", next);
			}
		}
	}
}
