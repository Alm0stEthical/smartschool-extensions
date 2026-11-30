import {
	getProfilePicture,
	getSettings,
	removeProfilePicture,
	saveProfilePicture,
	saveSettings,
} from "./storage";
import { DEFAULT_SETTINGS, parseCounterInput, type Settings } from "./utils";

const SMARTSCHOOL_TABS = "https://*.smartschool.be/*";
const FIREFOX_REVIEWS =
	"https://addons.mozilla.org/firefox/addon/tweaks@davidtanasescu.com/reviews/";
// Smartschool shows the photo at most about 100px wide, so 256px is plenty and keeps storage small.
const MAX_PHOTO_SIZE = 256;
// Where the square crop sits in a tall photo: 0 is the top, 0.5 the middle.
const FACE_HEIGHT = 0.3;
// How long the Reset button waits for the second click.
const RESET_CONFIRM_MS = 4000;

function element<T extends HTMLElement>(selector: string): T {
	const found = document.querySelector<T>(selector);
	if (!found) {
		throw new Error(`popup element ${selector} is missing`);
	}
	return found;
}

const form = element<HTMLFormElement>("#settings");
const nameToggle = element<HTMLInputElement>('[name="nameChanger"]');
const nameInput = element<HTMLInputElement>('[name="customName"]');
const photoToggle = element<HTMLInputElement>('[name="pfpChanger"]');
const counterToggle = element<HTMLInputElement>('[name="fakeMsgCounter"]');
const counterInput = element<HTMLInputElement>('[name="msgCounterValue"]');
const nameField = element<HTMLElement>("#name-field");
const counterField = element<HTMLElement>("#counter-field");
const photoDrop = element<HTMLElement>("#photo-drop");
const photoFile = element<HTMLInputElement>("#photo-file");
const photoPreview = element<HTMLImageElement>("#photo-preview");
const photoPlaceholder = element<HTMLElement>("#photo-placeholder");
const photoLabel = element<HTMLElement>("#photo-label");
// Not named "status": Bun emits a top-level var, and window.status would swallow it.
const statusLine = element<HTMLElement>("#status");
const resetButton = element<HTMLButtonElement>("#reset");

let statusTimer: ReturnType<typeof setTimeout> | undefined;
let resetTimer: ReturnType<typeof setTimeout> | undefined;

function fill(settings: Settings): void {
	nameToggle.checked = settings.nameChanger;
	nameInput.value = settings.customName;
	photoToggle.checked = settings.pfpChanger;
	counterToggle.checked = settings.fakeMsgCounter;
	counterInput.value = String(settings.msgCounterValue);
	showSections();
}

function showSections(): void {
	nameField.hidden = !nameToggle.checked;
	photoDrop.hidden = !photoToggle.checked;
	counterField.hidden = !counterToggle.checked;
}

function showPhoto(dataUrl: string): void {
	photoPreview.hidden = !dataUrl;
	photoPlaceholder.hidden = Boolean(dataUrl);
	if (dataUrl) {
		photoPreview.src = dataUrl;
		photoLabel.textContent = "Klik of sleep om te vervangen";
	} else {
		photoPreview.removeAttribute("src");
		photoLabel.textContent = "Kies een afbeelding of sleep ze hierheen";
	}
}

function read(): Settings {
	return {
		customName: nameInput.value.trim(),
		fakeMsgCounter: counterToggle.checked,
		msgCounterValue: parseCounterInput(counterInput.value),
		nameChanger: nameToggle.checked,
		pfpChanger: photoToggle.checked,
	};
}

function showStatus(message: string): void {
	statusLine.textContent = message;
	clearTimeout(statusTimer);
	statusTimer = setTimeout(() => {
		statusLine.textContent = "";
	}, 1500);
}

/** The content script sets everything up at page load, so the open Smartschool tab reloads to show the change. */
async function reloadActiveSmartschoolTab(): Promise<void> {
	const [tab] = await chrome.tabs.query({
		active: true,
		currentWindow: true,
		url: SMARTSCHOOL_TABS,
	});
	if (tab?.id !== undefined) {
		await chrome.tabs.reload(tab.id);
	}
}

async function save(): Promise<void> {
	try {
		await saveSettings(read());
		showStatus("Opgeslagen");
		await reloadActiveSmartschoolTab();
	} catch (error) {
		console.error("[smartschool tweaks] could not save settings:", error);
		showStatus("Opslaan mislukt");
	}
}

function readAsDataUrl(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.addEventListener("load", () => resolve(String(reader.result)));
		reader.addEventListener("error", () => reject(reader.error));
		reader.readAsDataURL(file);
	});
}

/**
 * Smartschool shows profile photos as squares and circles, so still images are cropped to a square
 * (a bit above the middle, where a face usually is) and scaled down. Animated GIFs are kept as they are.
 */
async function toDataUrl(file: File): Promise<string> {
	if (file.type === "image/gif") {
		return await readAsDataUrl(file);
	}
	const bitmap = await createImageBitmap(file);
	const side = Math.min(bitmap.width, bitmap.height);
	const left = (bitmap.width - side) / 2;
	const top = (bitmap.height - side) * FACE_HEIGHT;
	const size = Math.min(side, MAX_PHOTO_SIZE);
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	canvas
		.getContext("2d")
		?.drawImage(bitmap, left, top, side, side, 0, 0, size, size);
	bitmap.close();
	// WebP keeps transparency and is much smaller than PNG; browsers without it return PNG.
	return canvas.toDataURL("image/webp", 0.9);
}

async function usePhoto(file: File): Promise<void> {
	if (!file.type.startsWith("image/")) {
		showStatus("Kies een afbeelding");
		return;
	}
	try {
		const dataUrl = await toDataUrl(file);
		await saveProfilePicture(dataUrl);
		showPhoto(dataUrl);
		await save();
	} catch (error) {
		console.error("[smartschool tweaks] could not save photo:", error);
		showStatus("Foto opslaan mislukt");
	}
}

function bindPhotoDrop(): void {
	const highlight = (on: boolean) =>
		photoDrop.classList.toggle("drag-over", on);
	for (const type of ["dragenter", "dragover"]) {
		photoDrop.addEventListener(type, (event) => {
			event.preventDefault();
			highlight(true);
		});
	}
	photoDrop.addEventListener("dragleave", () => highlight(false));
	photoDrop.addEventListener("drop", (event) => {
		event.preventDefault();
		highlight(false);
		const file = event.dataTransfer?.files[0];
		if (file) {
			usePhoto(file);
		}
	});
	photoFile.addEventListener("change", () => {
		const file = photoFile.files?.[0];
		if (file) {
			usePhoto(file);
		}
	});
}

/** Reset asks for a second click instead of a dialog, because a dialog closes the popup in some browsers. */
async function onReset(): Promise<void> {
	if (!resetButton.dataset.armed) {
		resetButton.dataset.armed = "true";
		resetButton.textContent = "Zeker? Klik nog eens";
		resetTimer = setTimeout(disarmReset, RESET_CONFIRM_MS);
		return;
	}
	disarmReset();
	await removeProfilePicture();
	await saveSettings({ ...DEFAULT_SETTINGS });
	fill({ ...DEFAULT_SETTINGS });
	showPhoto("");
	showStatus("Alles gereset");
	const tabs = await chrome.tabs.query({ url: SMARTSCHOOL_TABS });
	await Promise.all(
		tabs.map((tab) =>
			tab.id === undefined ? undefined : chrome.tabs.reload(tab.id),
		),
	);
}

function disarmReset(): void {
	clearTimeout(resetTimer);
	delete resetButton.dataset.armed;
	resetButton.textContent = "Reset";
}

function pointReviewLink(): void {
	const link = document.querySelector<HTMLAnchorElement>("#review");
	if (link && navigator.userAgent.includes("Firefox/")) {
		link.href = FIREFOX_REVIEWS;
	}
}

async function main(): Promise<void> {
	pointReviewLink();
	const [settings, photo] = await Promise.all([
		getSettings(),
		getProfilePicture(),
	]);
	fill(settings);
	showPhoto(photo);
	bindPhotoDrop();

	form.addEventListener("change", (event) => {
		if (event.target === photoFile) {
			return;
		}
		showSections();
		save();
	});
	form.addEventListener("submit", (event) => event.preventDefault());
	counterInput.addEventListener("input", () => {
		if (counterInput.value !== "") {
			counterInput.value = String(parseCounterInput(counterInput.value));
		}
	});
	resetButton.addEventListener("click", onReset);
}

main().catch((error: unknown) => {
	console.error("[smartschool tweaks] popup failed to load:", error);
	showStatus("Laden mislukt");
});
