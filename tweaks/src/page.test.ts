import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import {
	findPhotoUrl,
	readRealName,
	replaceNames,
	replacePhotos,
	setMessageBadge,
	setStoredMessageCount,
} from "./page";
import { parseMessagesCounter } from "./utils";

const PHOTO =
	"https://userpicture20.smartschool.be/User/Userimage/hashimage/hash/4997_abc/plain/1/res/48";
const PICTURE = "data:image/png;base64,AAAA";
const BASE = "https://emmaus.smartschool.be/";

// Top bar markup as served in November 2026.
const TOPNAV = `
<button class="js-btn-profile topnav__btn topnav__btn--profile">
	<img src="${PHOTO}">
	<div class="hlp-vert-box"><span>Jan  Peeters</span><span class="topnav__btn__light"></span></div>
</button>
<a class="topnav__btn">Berichten<span class="js-badge-msg topnav__badge" data-value="854">854</span></a>
<div class="authentication__welcome">Welkom <b>Jan Peeters</b>!</div>
<div id="username-box"><span>keep me</span></div>
<img class="other" src="https://userpicture20.smartschool.be/User/Userimage/hashimage/hash/4997_abc/plain/1/res/128">
<img class="stranger" src="https://userpicture20.smartschool.be/User/Userimage/hashimage/hash/4997_xyz/plain/1/res/48">
<div class="avatar" style="background-image: url('${PHOTO}')"></div>`;

function page(): Document {
	const document = new Window({ url: BASE }).document as unknown as Document;
	document.body.innerHTML = TOPNAV;
	document.title = "Smartschool | Jan Peeters";
	return document;
}

describe("names", () => {
	test("replaces the profile button name, greeting and title", () => {
		const document = page();
		const realName = readRealName(document, "Bob");
		expect(realName).toBe("Jan Peeters");
		replaceNames(document, "Bob", realName);
		expect(document.querySelector(".hlp-vert-box span")?.textContent).toBe(
			"Bob",
		);
		expect(
			document.querySelector(".authentication__welcome")?.textContent,
		).toBe("Welkom Bob!");
		expect(document.title).toBe("Smartschool | Bob");
	});

	test("leaves wrappers with child elements alone", () => {
		const document = page();
		replaceNames(document, "Bob", "Jan Peeters");
		expect(document.querySelector("#username-box")?.textContent).toBe(
			"keep me",
		);
	});

	test("does not read our own name back as the real name", () => {
		const document = page();
		replaceNames(document, "Bob", "Jan Peeters");
		expect(readRealName(document, "Bob")).toBe("");
	});
});

describe("photos", () => {
	test("replaces the user's photo in every size, but not other people's", () => {
		const document = page();
		const photoUrl = findPhotoUrl(document);
		expect(photoUrl).toBe(PHOTO);
		replacePhotos(document, photoUrl, PICTURE, BASE);
		expect(
			document.querySelector(".topnav__btn--profile img")?.getAttribute("src"),
		).toBe(PICTURE);
		expect(document.querySelector("img.other")?.getAttribute("src")).toBe(
			PICTURE,
		);
		expect(
			document.querySelector("img.stranger")?.getAttribute("src"),
		).toContain("4997_xyz");
		expect(document.querySelector(".avatar")?.getAttribute("style")).toContain(
			PICTURE,
		);
	});
});

describe("message counter", () => {
	test("sets the badge text and data-value", () => {
		const document = page();
		setMessageBadge(document, 3);
		const badge = document.querySelector<HTMLElement>(".js-badge-msg");
		expect(badge?.textContent).toBe("3");
		expect(badge?.dataset.value).toBe("3");
	});

	test("rewrites only the MessagesCounter entry in sessionStorage", () => {
		const storage = new Window().sessionStorage as unknown as Storage;
		storage.setItem(
			"f834MessagesCounter",
			'{"module":"Messages","counter":854}',
		);
		storage.setItem("other", '{"module":"Messages","counter":854}');
		setStoredMessageCount(storage, 3, parseMessagesCounter);
		expect(storage.getItem("f834MessagesCounter")).toBe(
			'{"module":"Messages","counter":3}',
		);
		expect(storage.getItem("other")).toBe(
			'{"module":"Messages","counter":854}',
		);
	});
});
