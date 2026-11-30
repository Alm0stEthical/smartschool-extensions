import { describe, expect, test } from "bun:test";
import {
	DEFAULT_SETTINGS,
	isSamePhoto,
	MAX_COUNTER_VALUE,
	normalizeSettings,
	parseCounterInput,
	parseMessagesCounter,
	replaceName,
	replaceStyleUrls,
	replaceTitleName,
} from "./utils";

const BASE = "https://emmaus.smartschool.be/";

describe("normalizeSettings", () => {
	test("returns defaults for missing or broken storage", () => {
		expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
		expect(normalizeSettings("nope")).toEqual(DEFAULT_SETTINGS);
	});

	test("keeps saved values and fills in missing keys", () => {
		expect(
			normalizeSettings({ customName: " Jan ", nameChanger: true }),
		).toEqual({
			...DEFAULT_SETTINGS,
			customName: "Jan",
			nameChanger: true,
		});
	});

	test("reads a counter that was stored as a string", () => {
		expect(normalizeSettings({ msgCounterValue: "12" }).msgCounterValue).toBe(
			12,
		);
	});
});

test("parseCounterInput clamps to a whole number in range", () => {
	expect(parseCounterInput("7")).toBe(7);
	expect(parseCounterInput("2.9")).toBe(2);
	expect(parseCounterInput("-3")).toBe(0);
	expect(parseCounterInput("")).toBe(0);
	expect(parseCounterInput("abc")).toBe(0);
	expect(parseCounterInput("99999999")).toBe(MAX_COUNTER_VALUE);
});

test("isSamePhoto compares path, not query string", () => {
	const photo =
		"https://emmaus.smartschool.be/smsc/svg/userpicture/abc?size=64";
	expect(isSamePhoto("/smsc/svg/userpicture/abc?size=128", photo, BASE)).toBe(
		true,
	);
	expect(isSamePhoto("/smsc/svg/userpicture/xyz", photo, BASE)).toBe(false);
	expect(isSamePhoto("data:image/png;base64,AAA", photo, BASE)).toBe(false);
	expect(
		isSamePhoto(
			"/hashimage/hash/4997_abc/plain/1/res/128",
			"/hashimage/hash/4997_abc/plain/1/res/48",
			BASE,
		),
	).toBe(true);
	expect(isSamePhoto("", photo, BASE)).toBe(false);
});

test("replaceStyleUrls only swaps matching urls", () => {
	const style =
		"color: red; background-image: url('/userpicture/abc'), url(\"/other.png\")";
	const result = replaceStyleUrls(
		style,
		(url) => url.includes("userpicture"),
		"data:image/png;base64,AAA",
	);
	expect(result).toBe(
		'color: red; background-image: url("data:image/png;base64,AAA"), url("/other.png")',
	);
});

test("replaceTitleName swaps the name after 'Smartschool |'", () => {
	expect(replaceTitleName("Smartschool | Jan Peeters", "Bob")).toBe(
		"Smartschool | Bob",
	);
	expect(replaceTitleName("Berichten", "Bob")).toBe("Berichten");
	expect(replaceTitleName("Smartschool | Jan", "")).toBe("Smartschool | Jan");
});

test("replaceName swaps every occurrence of the real name", () => {
	expect(replaceName("Welkom Jan Peeters!", "Jan Peeters", "Bob")).toBe(
		"Welkom Bob!",
	);
	expect(replaceName("Welkom", "", "Bob")).toBe("Welkom");
});

test("parseMessagesCounter accepts only the Messages entry", () => {
	expect(parseMessagesCounter('{"module":"Messages","counter":3}')).toEqual({
		counter: 3,
		module: "Messages",
	});
	expect(parseMessagesCounter('{"module":"Other","counter":3}')).toBeNull();
	expect(parseMessagesCounter("not json")).toBeNull();
	expect(parseMessagesCounter(null)).toBeNull();
});
