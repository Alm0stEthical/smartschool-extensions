import { getWorkYears, preloadCache, syncResults } from "./api";
import { renderExportButton } from "./export";
import { loadFont } from "./font";
import { readEvaluationIds, renderGrid } from "./grid";
import { getListIds, renderListTotal, watchListRequests } from "./listview";
import { renderOverview } from "./overview";
import {
	DEFAULT_SETTINGS,
	loadSettings,
	onSettingsChanged,
	type Settings,
} from "./settings";
import { installTooltips, setTooltipScheme } from "./tooltip";
import { injectYearPresets } from "./yearpicker";

const TABLE_PATH = "/results/main/table";
const LIST_PATH = "/results/main/results";
let settings: Settings = DEFAULT_SETTINGS;
let frame: number | undefined;

/** Anything this extension draws. Changes inside it (a counting number, the tooltip) are ours. */
const OWN_ELEMENTS =
	".sg-inline-percentage, .sg-total-sticky, .sg-total-badge, .sg-overview, .sg-tooltip, .sg-year-presets, .sg-list-total, .sg-export";

const isOwn = (node: Node) =>
	node instanceof Element
		? node.matches(OWN_ELEMENTS) || node.closest(OWN_ELEMENTS) !== null
		: node.parentElement?.closest(OWN_ELEMENTS) != null;

function isSmartschoolChange(mutation: MutationRecord): boolean {
	if (isOwn(mutation.target)) {
		return false;
	}
	// Anything removed counts, also our own elements: Smartschool may have wiped them.
	if (mutation.removedNodes.length > 0) {
		return true;
	}
	// Only our own additions (the tooltip joining <body>) are ignored.
	return [...mutation.addedNodes].some(
		(node) => !(node instanceof Element && node.matches(OWN_ELEMENTS)),
	);
}

/*
 * Mutation callbacks run before the browser paints, so rendering right here
 * means Smartschool's freshly drawn rows never show up without percentages.
 */
const observer = new MutationObserver((mutations) => {
	if (mutations.some(isSmartschoolChange)) {
		update();
	}
});

function observe() {
	observer.observe(document.documentElement, {
		childList: true,
		subtree: true,
	});
}

/** For changes that don't come from the DOM (API data, settings): render on the next frame. */
function schedule() {
	if (frame === undefined) {
		frame = requestAnimationFrame(() => {
			frame = undefined;
			update();
		});
	}
}

/**
 * Runs with the observer switched off, so our own DOM writes never trigger
 * another render. Smartschool's changes (new year, filter, period) do.
 */
/** Smartschool++ puts its theme colors on <html>; our CSS follows them when they are there. */
function markTheme() {
	const root = document.documentElement;
	const smpp =
		getComputedStyle(root).getPropertyValue("--color-base01").trim() !== "";
	if (smpp !== root.hasAttribute("data-sg-smpp")) {
		root.toggleAttribute("data-sg-smpp", smpp);
	}
}

function update() {
	const path = location.pathname;
	const onTable = path.startsWith(TABLE_PATH);
	const onList = path.startsWith(LIST_PATH);
	if (!(onTable || onList)) {
		return;
	}
	observer.disconnect();
	try {
		markTheme();
		let ids: string[] = [];
		if (onTable) {
			const summary = renderGrid(document, settings);
			renderOverview(
				document,
				summary,
				settings.periodOverview,
				settings.colorScheme,
			);
			renderExportButton(document, settings);
			ids = readEvaluationIds(document);
		} else {
			watchListRequests(schedule);
			renderListTotal(document, settings, schedule);
			ids = getListIds();
		}
		injectYearPresets(document, getWorkYears());
		// Periods, "telt niet mee" and the school-year list: cached, then refreshed from Smartschool's API.
		syncResults(ids, schedule);
	} catch (error) {
		console.error("[Smartschool Grid]", error);
	} finally {
		observe();
	}
}

async function start() {
	loadFont();
	// Settings and the cached API data first, so the very first render is the final one.
	[settings] = await Promise.all([loadSettings(), preloadCache()]);
	if (settings.tooltips) {
		installTooltips(settings.colorScheme);
	}
	onSettingsChanged((next) => {
		settings = next;
		if (next.tooltips) {
			installTooltips(next.colorScheme);
		}
		setTooltipScheme(next.colorScheme);
		update();
	});
	// The total row's bar is sized to the visible table.
	addEventListener("resize", schedule, { passive: true });
	observe();
	update();
}

start();
