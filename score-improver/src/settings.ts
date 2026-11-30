// The keys and defaults match earlier versions so users keep their settings.
export interface Settings {
	colorEnhancementsEnabled: boolean;
	flexModeEnabled: boolean;
	keepRedPoints: boolean;
	realismModeEnabled: boolean;
}

export const SETTING_KEYS = [
	"colorEnhancementsEnabled",
	"keepRedPoints",
	"flexModeEnabled",
	"realismModeEnabled",
] as const;

export const DEFAULT_SETTINGS: Readonly<Settings> = {
	colorEnhancementsEnabled: true,
	flexModeEnabled: false,
	keepRedPoints: false,
	realismModeEnabled: false,
};

/** "perfect" is the 100% mode (stored as flexModeEnabled), "realism" gives 80 to 100%. */
export type ScoreMode = "off" | "perfect" | "realism";

export function normalizeSettings(raw: Record<string, unknown>): Settings {
	const flag = (key: keyof Settings) =>
		typeof raw[key] === "boolean"
			? (raw[key] as boolean)
			: DEFAULT_SETTINGS[key];
	return {
		colorEnhancementsEnabled: flag("colorEnhancementsEnabled"),
		flexModeEnabled: flag("flexModeEnabled"),
		keepRedPoints: flag("keepRedPoints"),
		realismModeEnabled: flag("realismModeEnabled"),
	};
}

export function scoreMode(settings: Settings): ScoreMode {
	if (settings.realismModeEnabled) {
		return "realism";
	}
	return settings.flexModeEnabled ? "perfect" : "off";
}

export async function loadSettings(): Promise<Settings> {
	return normalizeSettings(await chrome.storage.sync.get([...SETTING_KEYS]));
}
