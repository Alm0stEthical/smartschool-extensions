import { loadSettings, type Settings } from "./settings";

const form = document.querySelector<HTMLFormElement>("#settings");
// Not named "status": Bun emits a top-level var, and window.status would swallow it.
const statusLine = document.querySelector<HTMLElement>("#status");
let statusTimer: ReturnType<typeof setTimeout> | undefined;

const FIREFOX_REVIEWS =
	"https://addons.mozilla.org/firefox/addon/score-improver@davidtanasescu.com/reviews/";

function toggles(): HTMLInputElement[] {
	return form ? [...form.querySelectorAll<HTMLInputElement>("input")] : [];
}

/** A score mode replaces the colors, so the color options are off while one is on, as in earlier versions. */
function fill(settings: Settings) {
	const scoreModeOn = settings.flexModeEnabled || settings.realismModeEnabled;
	for (const input of toggles()) {
		const key = input.name as keyof Settings;
		input.checked = settings[key];
		input.disabled =
			(scoreModeOn &&
				(key === "colorEnhancementsEnabled" || key === "keepRedPoints")) ||
			(key === "flexModeEnabled" && settings.realismModeEnabled) ||
			(key === "realismModeEnabled" && settings.flexModeEnabled);
	}
}

/** Turning on a score mode turns the color options off, like earlier versions did. */
function changesFor(input: HTMLInputElement): Partial<Settings> {
	const key = input.name as keyof Settings;
	const on = input.checked;
	if (on && (key === "flexModeEnabled" || key === "realismModeEnabled")) {
		return {
			colorEnhancementsEnabled: false,
			flexModeEnabled: key === "flexModeEnabled",
			keepRedPoints: false,
			realismModeEnabled: key === "realismModeEnabled",
		};
	}
	return { [key]: on };
}

/** Reviews help other students find the extension; link to the store this copy came from. */
function pointReviewLink() {
	const link = document.querySelector<HTMLAnchorElement>("#review");
	if (link && navigator.userAgent.includes("Firefox/")) {
		link.href = FIREFOX_REVIEWS;
	}
}

async function main() {
	pointReviewLink();
	fill(await loadSettings());
	form?.addEventListener("change", async (event) => {
		if (!(event.target instanceof HTMLInputElement)) {
			return;
		}
		// One write, so open results tabs reload once.
		await chrome.storage.sync.set(changesFor(event.target));
		fill(await loadSettings());
		if (statusLine) {
			statusLine.textContent = "Opgeslagen";
			clearTimeout(statusTimer);
			statusTimer = setTimeout(() => {
				statusLine.textContent = "";
			}, 1500);
		}
	});
}

main();
