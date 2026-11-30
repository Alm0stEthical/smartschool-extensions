import { loadSettings, type Settings, saveSettings } from "./settings";

const form = document.querySelector<HTMLFormElement>("#settings");
const status = document.querySelector<HTMLElement>("#status");
let statusTimer: ReturnType<typeof setTimeout> | undefined;

function fill(settings: Settings) {
	if (!form) {
		return;
	}
	for (const input of form.querySelectorAll<HTMLInputElement>("input")) {
		const value = settings[input.name as keyof Settings];
		if (input.type === "checkbox") {
			input.checked = Boolean(value);
		} else if (input.type === "radio") {
			input.checked = input.value === value;
		}
	}
}

function read(current: Settings): Settings {
	const next: Settings = { ...current };
	if (!form) {
		return next;
	}
	for (const input of form.querySelectorAll<HTMLInputElement>("input")) {
		const key = input.name as keyof Settings;
		if (input.type === "checkbox") {
			Object.assign(next, { [key]: input.checked });
		} else if (input.type === "radio" && input.checked) {
			Object.assign(next, { [key]: input.value });
		}
	}
	return next;
}

const FIREFOX_REVIEWS =
	"https://addons.mozilla.org/firefox/addon/smartschool-grid-percentages/reviews/";

/** Reviews help other students find the extension; link to the store this copy came from. */
function pointReviewLink() {
	const link = document.querySelector<HTMLAnchorElement>("#review");
	if (link && navigator.userAgent.includes("Firefox/")) {
		link.href = FIREFOX_REVIEWS;
	}
}

async function main() {
	pointReviewLink();
	let settings = await loadSettings();
	fill(settings);
	form?.addEventListener("change", async () => {
		settings = read(settings);
		await saveSettings(settings);
		if (status) {
			status.textContent = "Opgeslagen";
			clearTimeout(statusTimer);
			statusTimer = setTimeout(() => {
				status.textContent = "";
			}, 1500);
		}
	});
}

main();
