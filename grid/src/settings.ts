import type { ColorScheme } from "./scores";

export interface Settings {
	/** "(56.2%)" after every course name. */
	coursePercentages: boolean;
	/** Percentage on the TOTAALPERCENTAGE row, and our own row when the school has none. */
	totalRow: boolean;
	/** Bar above the table with the combined and per-year totals, when several years are shown. */
	stickyBar: boolean;
	/** "TOTAAL 66.9%" next to the page title. */
	headerBadge: boolean;
	/** Hover a percentage to see how it was calculated. */
	tooltips: boolean;
	/** Table with a percentage per course and per period. */
	periodOverview: boolean;
	/** "Exporteren" button for Excel and CSV next to Smartschool's filters. */
	exportButton: boolean;
	/** Leave out evaluations that Smartschool marks as not counting. */
	skipNonCounting: boolean;
	colorScheme: ColorScheme;
}

export const DEFAULT_SETTINGS: Settings = {
	coursePercentages: true,
	totalRow: true,
	stickyBar: true,
	headerBadge: false,
	tooltips: true,
	periodOverview: true,
	exportButton: true,
	skipNonCounting: true,
	colorScheme: "smartschool",
};

const STORAGE_KEY = "settings";

function merge(stored: unknown): Settings {
	if (!stored || typeof stored !== "object") {
		return { ...DEFAULT_SETTINGS };
	}
	const result: Settings = { ...DEFAULT_SETTINGS };
	for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof Settings>) {
		const value = (stored as Record<string, unknown>)[key];
		if (typeof value === typeof DEFAULT_SETTINGS[key]) {
			Object.assign(result, { [key]: value });
		}
	}
	if (
		result.colorScheme !== "smartschool" &&
		result.colorScheme !== "classic"
	) {
		result.colorScheme = DEFAULT_SETTINGS.colorScheme;
	}
	return result;
}

export async function loadSettings(): Promise<Settings> {
	try {
		const stored = await chrome.storage.sync.get(STORAGE_KEY);
		return merge(stored[STORAGE_KEY]);
	} catch {
		return { ...DEFAULT_SETTINGS };
	}
}

export async function saveSettings(settings: Settings): Promise<void> {
	await chrome.storage.sync.set({ [STORAGE_KEY]: settings });
}

export function onSettingsChanged(callback: (settings: Settings) => void) {
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area === "sync" && changes[STORAGE_KEY]) {
			callback(merge(changes[STORAGE_KEY].newValue));
		}
	});
}
