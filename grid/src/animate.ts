/**
 * Small motion helpers. Everything here is skipped when the user asked the
 * system for reduced motion.
 */

/** Apple-like ease-out: quick start, long soft landing, no overshoot. */
export const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
const COUNT_MS = 650;
const PULSE_MS = 700;

export function prefersReducedMotion(): boolean {
	return (
		typeof matchMedia === "function" &&
		matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

const frames = new WeakMap<HTMLElement, number>();

/** easeOutExpo, the curve iOS uses for numbers settling into place. */
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

/**
 * Shows a percentage in an element. When it changes, the number counts from
 * the old value to the new one and the element gets a soft highlight.
 * Repeated calls with the same value do nothing, so renders can call it freely.
 */
export function setAnimatedValue(
	element: HTMLElement,
	value: number,
	render: (value: number) => string,
): void {
	const text = render(value);
	if (element.dataset.sgText === text) {
		return;
	}
	const previous = element.dataset.sgValue;
	element.dataset.sgText = text;
	element.dataset.sgValue = String(value);
	if (element.dataset.sgKey) {
		seen.set(element.dataset.sgKey, { text, value: String(value) });
	}

	const running = frames.get(element);
	if (running !== undefined) {
		cancelAnimationFrame(running);
		frames.delete(element);
	}

	const from = previous === undefined ? null : Number(previous);
	if (
		from === null ||
		!Number.isFinite(from) ||
		prefersReducedMotion() ||
		typeof requestAnimationFrame !== "function"
	) {
		element.textContent = text;
		return;
	}

	const started = performance.now();
	const step = (now: number) => {
		const t = Math.min(1, (now - started) / COUNT_MS);
		element.textContent =
			t < 1 ? render(from + (value - from) * easeOutExpo(t)) : text;
		if (t < 1) {
			frames.set(element, requestAnimationFrame(step));
		} else {
			frames.delete(element);
		}
	};
	frames.set(element, requestAnimationFrame(step));
	pulse(element);
}

/** A soft gold ring that grows and fades around an element whose value just changed. */
export function pulse(element: HTMLElement): void {
	if (prefersReducedMotion() || typeof element.animate !== "function") {
		return;
	}
	element.animate(
		[
			{ boxShadow: "0 0 0 0 rgba(242, 201, 76, 0.55)" },
			{ boxShadow: "0 0 0 8px rgba(242, 201, 76, 0)" },
		],
		{ duration: PULSE_MS, easing: EASE_OUT },
	);
}

/** What was on screen per element key, so an element Smartschool re-created comes back as it was. */
const seen = new Map<string, { text?: string; value?: string }>();

/**
 * Call when creating an element. The first time a key appears, the element
 * plays its entrance. When Smartschool rebuilds the table and the element is
 * created again, it appears in place with its last value and no animation.
 */
export function markEntrance(element: HTMLElement, key: string): void {
	element.dataset.sgKey = key;
	const memory = seen.get(key);
	if (!memory) {
		seen.set(key, {});
		return;
	}
	element.dataset.sgSeen = "";
	if (memory.text !== undefined && memory.value !== undefined) {
		element.dataset.sgText = memory.text;
		element.dataset.sgValue = memory.value;
		element.textContent = memory.text;
	}
}
