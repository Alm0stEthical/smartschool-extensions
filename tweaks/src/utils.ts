export interface Settings {
	customName: string;
	fakeMsgCounter: boolean;
	msgCounterValue: number;
	nameChanger: boolean;
	pfpChanger: boolean;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
	customName: "",
	fakeMsgCounter: false,
	msgCounterValue: 0,
	nameChanger: false,
	pfpChanger: false,
};

export const MAX_COUNTER_VALUE = 99_999;

const CSS_URL = /url\(\s*(?<quote>['"]?)(?<url>.*?)\k<quote>\s*\)/gu;
const TITLE_NAME = /Smartschool \| [^|]+/u;

/** Turns whatever is in storage into a full Settings object, so a missing or broken key falls back to its default. */
export function normalizeSettings(raw: unknown): Settings {
	if (!raw || typeof raw !== "object") {
		return { ...DEFAULT_SETTINGS };
	}
	const value = raw as Record<string, unknown>;
	return {
		customName:
			typeof value.customName === "string" ? value.customName.trim() : "",
		fakeMsgCounter: value.fakeMsgCounter === true,
		msgCounterValue: parseCounterInput(String(value.msgCounterValue ?? "")),
		nameChanger: value.nameChanger === true,
		pfpChanger: value.pfpChanger === true,
	};
}

/** Reads the message counter field as a whole number from 0 to MAX_COUNTER_VALUE. */
export function parseCounterInput(value: string): number {
	const number = Number.parseInt(value.trim(), 10);
	if (Number.isNaN(number) || number < 0) {
		return 0;
	}
	return Math.min(number, MAX_COUNTER_VALUE);
}

// Smartschool asks for the same photo in several sizes: .../plain/1/res/48, .../res/128.
const PHOTO_SIZE_SUFFIX = /\/res\/\d+$/u;

/** True when both URLs point at the same photo, ignoring size, query string and hash. */
export function isSamePhoto(a: string, b: string, base: string): boolean {
	if (!(a && b) || a.startsWith("data:") || b.startsWith("data:")) {
		return false;
	}
	try {
		const left = new URL(a, base);
		const right = new URL(b, base);
		const path = (url: URL) => url.pathname.replace(PHOTO_SIZE_SUFFIX, "");
		return left.origin === right.origin && path(left) === path(right);
	} catch {
		return false;
	}
}

/** Replaces every CSS url(...) in a style attribute for which `matches` returns true. */
export function replaceStyleUrls(
	style: string,
	matches: (url: string) => boolean,
	replacement: string,
): string {
	return style.replace(CSS_URL, (whole, _quote: string, url: string) =>
		matches(url) ? `url("${replacement}")` : whole,
	);
}

/** "Smartschool | Jan Peeters" becomes "Smartschool | <customName>". Other titles stay the same. */
export function replaceTitleName(title: string, customName: string): string {
	if (!customName) {
		return title;
	}
	return title.replace(TITLE_NAME, `Smartschool | ${customName}`);
}

/** Replaces the real name inside a text, for greetings like "Welkom Jan Peeters". */
export function replaceName(
	text: string,
	realName: string,
	customName: string,
): string {
	if (!(realName && customName) || realName === customName) {
		return text;
	}
	return text.split(realName).join(customName);
}

export interface MessagesCounter {
	counter: number;
	module: string;
}

/** Parses the MessagesCounter entry Smartschool keeps in sessionStorage. */
export function parseMessagesCounter(
	raw: string | null,
): MessagesCounter | null {
	if (!raw) {
		return null;
	}
	try {
		const data: unknown = JSON.parse(raw);
		if (
			data &&
			typeof data === "object" &&
			(data as MessagesCounter).module === "Messages"
		) {
			return data as MessagesCounter;
		}
	} catch {
		return null;
	}
	return null;
}
