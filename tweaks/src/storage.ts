import type { Settings } from "./utils";
import { normalizeSettings } from "./utils";

// Storage keys stay the same as in earlier versions so users keep their settings.
const SETTINGS_KEY = "settings";
const PROFILE_PICTURE_KEY = "profilePicture";

export async function getSettings(): Promise<Settings> {
	const result = await chrome.storage.sync.get(SETTINGS_KEY);
	return normalizeSettings(result[SETTINGS_KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
	await chrome.storage.sync.set({ [SETTINGS_KEY]: settings });
}

export async function getProfilePicture(): Promise<string> {
	const result = await chrome.storage.local.get(PROFILE_PICTURE_KEY);
	const value = result[PROFILE_PICTURE_KEY];
	return typeof value === "string" ? value : "";
}

export async function saveProfilePicture(dataUrl: string): Promise<void> {
	await chrome.storage.local.set({ [PROFILE_PICTURE_KEY]: dataUrl });
}

export async function removeProfilePicture(): Promise<void> {
	await chrome.storage.local.remove(PROFILE_PICTURE_KEY);
}
