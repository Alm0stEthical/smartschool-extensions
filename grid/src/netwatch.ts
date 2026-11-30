/**
 * Runs in the page itself (not the extension's isolated world), before
 * Smartschool's own code, and reports when Smartschool's results requests
 * (periods, courses, evaluations, ...) start and finish. Responses pass
 * through untouched.
 *
 * The year presets use this to change one date at a time: two ranges loading
 * at once is a race in Smartschool where the last answer wins, even an old one.
 */
const EVENT = "sg-smartschool-fetch";
const WATCHED = "/results/api/v1/";

const original = window.fetch;
let next = 0;

window.fetch = function (this: unknown, ...args: Parameters<typeof fetch>) {
	const [input] = args;
	const url =
		typeof input === "string"
			? input
			: input instanceof URL
				? input.href
				: input.url;
	const result = original.apply(this, args);
	if (url.includes(WATCHED)) {
		const id = ++next;
		const tell = (phase: "start" | "end") =>
			document.dispatchEvent(
				new CustomEvent(EVENT, { detail: `${phase}|${id}|${url}` }),
			);
		tell("start");
		result.then(
			() => tell("end"),
			() => tell("end"),
		);
	}
	return result;
} as typeof fetch;
