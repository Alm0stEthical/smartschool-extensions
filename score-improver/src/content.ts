import { MODE_ATTRIBUTE, MODE_EVENT } from "./bridge";
import { enhanceColors, swapsFor } from "./colors";
import { loadSettings, SETTING_KEYS, scoreMode } from "./settings";

// The results list with its details panel. The color enhancer has always been limited to it,
// and it is the view that shows the evaluations API data.
const COLOR_PATH = "/results/main/results/";

start().catch((error: unknown) => {
	console.error("[score improver] could not start:", error);
});

async function start(): Promise<void> {
	const settings = await loadSettings();
	const mode = scoreMode(settings);
	document.documentElement.setAttribute(MODE_ATTRIBUTE, mode);
	document.dispatchEvent(new CustomEvent(MODE_EVENT));

	// Every setting changes what the page shows, so reload to apply it cleanly.
	chrome.storage.onChanged.addListener((changes, area) => {
		const relevant = SETTING_KEYS.some((key) => key in changes);
		if (
			area === "sync" &&
			relevant &&
			location.pathname.startsWith(COLOR_PATH)
		) {
			location.reload();
		}
	});

	if (mode === "off" && settings.colorEnhancementsEnabled) {
		watchColors(swapsFor(settings.keepRedPoints));
	}
}

function watchColors(swaps: ReturnType<typeof swapsFor>): void {
	let frameRequested = false;
	const update = () => {
		frameRequested = false;
		if (location.pathname.startsWith(COLOR_PATH)) {
			enhanceColors(document, swaps);
		}
	};
	// One pass per frame at most. Our own edits cause one extra pass that changes nothing.
	const schedule = () => {
		if (!frameRequested) {
			frameRequested = true;
			requestAnimationFrame(update);
		}
	};
	new MutationObserver(schedule).observe(document.documentElement, {
		attributeFilter: ["class", "style"],
		attributes: true,
		childList: true,
		subtree: true,
	});
	schedule();
}
