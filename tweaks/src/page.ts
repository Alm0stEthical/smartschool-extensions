// DOM changes on Smartschool pages. Kept apart from content.ts so tests can run them on a fake page.
import {
	isSamePhoto,
	replaceName,
	replaceStyleUrls,
	replaceTitleName,
} from "./utils";

export const PROFILE_NAME =
	".topnav__btn--profile .hlp-vert-box > span:first-child";
const PROFILE_PHOTO = ".topnav__btn--profile img";
const NAME_SELECTORS = [
	PROFILE_NAME,
	".username",
	".user-fullname",
	".user-name",
	".profile-name",
	".account-name",
	".top-username",
	".navbar-username",
	"[id*='username']",
	"[id*='user_name']",
	"[id*='fullname']",
].join(",");
const GREETING_SELECTORS =
	".authentication__welcome, .welcome-message, .login-welcome";
const MESSAGE_BADGE = ".js-badge-msg";
export const PHOTO_URL_PARTS = ["userpicture", "hashimage/hash"];

/** Reads the real name from the profile button, so greetings can be updated too. */
export function readRealName(document: Document, customName: string): string {
	const text = document.querySelector(PROFILE_NAME)?.textContent?.trim() ?? "";
	return text === customName ? "" : text.replace(/\s+/g, " ");
}

export function replaceNames(
	document: Document,
	customName: string,
	realName: string,
): void {
	for (const element of document.querySelectorAll<HTMLElement>(
		NAME_SELECTORS,
	)) {
		// Only elements that hold just text, so a wrapper with an id like "username-box" keeps its children.
		const isTextOnly =
			element.childElementCount === 0 &&
			element.tagName !== "INPUT" &&
			element.tagName !== "TEXTAREA";
		if (isTextOnly && element.textContent?.trim() !== customName) {
			element.textContent = customName;
		}
	}

	if (realName) {
		for (const element of document.querySelectorAll(GREETING_SELECTORS)) {
			replaceTextNodes(document, element, realName, customName);
		}
	}

	const title = replaceTitleName(document.title, customName);
	if (title !== document.title) {
		document.title = title;
	}
}

function replaceTextNodes(
	document: Document,
	root: Element,
	from: string,
	to: string,
): void {
	// 4 is NodeFilter.SHOW_TEXT; the number keeps this usable outside a browser.
	const walker = document.createTreeWalker(root, 4);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const text = node.nodeValue ?? "";
		const next = replaceName(text, from, to);
		if (next !== text) {
			node.nodeValue = next;
		}
	}
}

export function isPhotoUrl(url: string): boolean {
	return PHOTO_URL_PARTS.some((part) => url.includes(part));
}

/** The URL of the user's own photo, taken from the profile button in the top bar. */
export function findPhotoUrl(document: Document): string {
	const img = document.querySelector<HTMLImageElement>(PROFILE_PHOTO);
	const src = img?.getAttribute("src") ?? "";
	return isPhotoUrl(src) ? src : "";
}

/** Swaps every copy of the user's photo, in <img> tags and in inline background images. */
export function replacePhotos(
	document: Document,
	photoUrl: string,
	picture: string,
	base: string,
): void {
	const matches = (url: string) => isSamePhoto(url, photoUrl, base);

	for (const img of document.querySelectorAll("img")) {
		if (matches(img.getAttribute("src") ?? "")) {
			img.removeAttribute("srcset");
			img.setAttribute("src", picture);
			img.style.objectFit = "cover";
		}
	}

	for (const element of document.querySelectorAll<HTMLElement>(
		"[style*='url(']",
	)) {
		const style = element.getAttribute("style") ?? "";
		const next = replaceStyleUrls(style, matches, picture);
		if (next !== style) {
			element.setAttribute("style", next);
		}
	}
}

/** Sets the unread messages badge in the top bar. */
export function setMessageBadge(document: Document, value: number): void {
	const badge = document.querySelector<HTMLElement>(MESSAGE_BADGE);
	const text = String(value);
	if (!badge || badge.textContent === text) {
		return;
	}
	badge.textContent = text;
	badge.dataset.value = text;
	badge.setAttribute("aria-label", `${text} Ongelezen meldingen`);
}

/** Smartschool keeps the unread count in sessionStorage and draws the badge from it at page load. */
export function setStoredMessageCount(
	storage: Storage,
	value: number,
	parse: (raw: string | null) => { counter: number } | null,
): void {
	for (let i = 0; i < storage.length; i += 1) {
		const key = storage.key(i);
		if (!key?.endsWith("MessagesCounter")) {
			continue;
		}
		const data = parse(storage.getItem(key));
		if (data && data.counter !== value) {
			storage.setItem(key, JSON.stringify({ ...data, counter: value }));
		}
	}
}
