import {
	findPhotoUrl,
	PHOTO_URL_PARTS,
	readRealName,
	replaceNames,
	replacePhotos,
	setMessageBadge,
	setStoredMessageCount,
} from "./page";
import { getProfilePicture, getSettings } from "./storage";
import { parseMessagesCounter, type Settings } from "./utils";

// If the photo can't be found in time, show the real one instead of an empty spot.
const HIDE_PHOTO_TIMEOUT_MS = 2000;

let settings: Settings;
let picture = "";
let realName = "";
let photoUrl = "";
let hidingStyle: HTMLStyleElement | null = null;
let frameRequested = false;

start().catch((error: unknown) => {
	console.error("[smartschool tweaks] could not start:", error);
});

async function start(): Promise<void> {
	settings = await getSettings();
	const wantsName = settings.nameChanger && settings.customName !== "";
	if (settings.pfpChanger) {
		picture = await getProfilePicture();
	}
	// Nothing to do on this page: no observer, no timers.
	if (!(wantsName || picture || settings.fakeMsgCounter)) {
		return;
	}

	if (picture) {
		hidePhotos();
		setTimeout(showPhotos, HIDE_PHOTO_TIMEOUT_MS);
	}
	if (settings.fakeMsgCounter) {
		setStoredMessageCount(
			sessionStorage,
			settings.msgCounterValue,
			parseMessagesCounter,
		);
	}

	// Photos can change through src and style attributes; names and the badge only through text.
	const watchAttributes = picture
		? { attributeFilter: ["src", "srcset", "style"] }
		: {};
	new MutationObserver(scheduleUpdate).observe(document.documentElement, {
		...watchAttributes,
		characterData: true,
		childList: true,
		subtree: true,
	});
	scheduleUpdate();
}

/** Runs one update per frame, however many mutations came in. Our own edits cause one extra pass that changes nothing. */
function scheduleUpdate(): void {
	if (frameRequested) {
		return;
	}
	frameRequested = true;
	requestAnimationFrame(update);
}

function update(): void {
	frameRequested = false;
	const { customName } = settings;
	if (settings.nameChanger && customName) {
		realName = readRealName(document, customName) || realName;
		replaceNames(document, customName, realName);
	}
	if (picture) {
		photoUrl = findPhotoUrl(document) || photoUrl;
		if (photoUrl) {
			replacePhotos(document, photoUrl, picture, location.href);
			showPhotos();
		}
	}
	if (settings.fakeMsgCounter) {
		setMessageBadge(document, settings.msgCounterValue);
	}
}

function hidePhotos(): void {
	const selectors = PHOTO_URL_PARTS.flatMap((part) => [
		`.topnav__btn--profile img[src*="${part}"]`,
		`.topnav__menuitem--img img[src*="${part}"]`,
	]);
	hidingStyle = document.createElement("style");
	hidingStyle.textContent = `${selectors.join(",")} { opacity: 0 !important; }`;
	// At document_start there may be no <head> yet; the root element always exists.
	(document.head ?? document.documentElement).append(hidingStyle);
}

function showPhotos(): void {
	hidingStyle?.remove();
	hidingStyle = null;
}
