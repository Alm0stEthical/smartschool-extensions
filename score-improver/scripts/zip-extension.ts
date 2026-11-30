import {
	copyFileSync,
	existsSync,
	mkdirSync,
	rmSync,
	utimesSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { $ } from "bun";

const rootDir = join(import.meta.dir, "..");
const args = process.argv.slice(2);
const target = args.includes("--firefox") ? "firefox" : "chrome";
const buildDir = join(rootDir, "build");
const distZip = join(
	rootDir,
	target === "firefox"
		? "smartschool-score-improver-firefox.zip"
		: "smartschool-score-improver.zip",
);
const manifestSource =
	target === "firefox" ? "manifest.firefox.json" : "manifest.json";
// Same timestamp on every file, so the same source gives the same zip.
const fixedTime = new Date("2026-01-01T00:00:00Z");

if (existsSync(buildDir)) {
	rmSync(buildDir, { recursive: true });
}
if (existsSync(distZip)) {
	rmSync(distZip);
}

mkdirSync(buildDir);

const scripts = ["dist/hook.js", "dist/content.js", "dist/popup.js"];

// Chrome refuses to load a content script with a Unicode noncharacter in it ("It isn't UTF-8 encoded").
for (const script of scripts) {
	const text = await Bun.file(join(rootDir, script)).text();
	for (const char of text) {
		const code = char.codePointAt(0) ?? 0;
		if ((code >= 0xfdd0 && code <= 0xfdef) || (code & 0xfffe) === 0xfffe) {
			console.error(
				`${script} contains U+${code.toString(16).toUpperCase()}, which Chrome refuses. Write it as an escape.`,
			);
			process.exit(1);
		}
	}
}

const filesToCopy = [
	{ src: manifestSource, dest: "manifest.json" },
	...scripts.map((script) => ({ src: script, dest: script })),
	{ src: "popup.html", dest: "popup.html" },
	{ src: "popup.css", dest: "popup.css" },
	{ src: "fonts/CalSansVF.woff2", dest: "fonts/CalSansVF.woff2" },
	{ src: "fonts/OFL.txt", dest: "fonts/OFL.txt" },
	{ src: "icons/icon16.png", dest: "icons/icon16.png" },
	{ src: "icons/icon32.png", dest: "icons/icon32.png" },
	{ src: "icons/icon48.png", dest: "icons/icon48.png" },
	{ src: "icons/icon128.png", dest: "icons/icon128.png" },
];

console.log("Creating production build...");

for (const file of filesToCopy) {
	const srcPath = join(rootDir, file.src);
	const destPath = join(buildDir, file.dest);

	const destDir = dirname(destPath);
	if (!existsSync(destDir)) {
		mkdirSync(destDir, { recursive: true });
	}

	if (existsSync(srcPath)) {
		copyFileSync(srcPath, destPath);
		utimesSync(destPath, fixedTime, fixedTime);
		console.log(`Copied ${file.src}`);
	} else {
		console.error(`Missing ${file.src}`);
		process.exit(1);
	}
}

console.log("\nCreating ZIP archive...");
const isWindows = process.platform === "win32";
const entries = filesToCopy.map((file) => file.dest).sort();

if (isWindows) {
	await $`powershell -Command "Compress-Archive -Path '${buildDir}\\*' -DestinationPath '${distZip}' -Force"`;
} else {
	await $`cd ${buildDir} && zip -X -q ${distZip} ${entries}`;
}

rmSync(buildDir, { recursive: true });

console.log(`\nProduction build created: ${distZip}`);
if (target === "firefox") {
	console.log("Ready to upload to Firefox Add-ons!");
} else {
	console.log("Ready to upload to Chrome Web Store!");
}
