import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { $ } from "bun";

const rootDir = join(import.meta.dir, "..");
const args = process.argv.slice(2);
const target = args.includes("--firefox") ? "firefox" : "chrome";
const buildDir = join(rootDir, "build");
const distZip = join(
	rootDir,
	target === "firefox"
		? "smartschool-grid-firefox.zip"
		: "smartschool-grid.zip",
);
const manifestSource =
	target === "firefox" ? "manifest.firefox.json" : "manifest.json";

if (existsSync(buildDir)) {
	rmSync(buildDir, { recursive: true });
}
if (existsSync(distZip)) {
	rmSync(distZip);
}

mkdirSync(buildDir);

const filesToCopy = [
	{ src: manifestSource, dest: "manifest.json" },
	{ src: "dist/content.js", dest: "dist/content.js" },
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
		console.log(`Copied ${file.src}`);
	} else {
		console.warn(`Missing ${file.src}`);
	}
}

console.log("\nCreating ZIP archive...");
const isWindows = process.platform === "win32";

if (isWindows) {
	await $`powershell -Command "Compress-Archive -Path '${buildDir}\\*' -DestinationPath '${distZip}' -Force"`;
} else {
	await $`cd ${buildDir} && zip -r ${distZip} .`;
}

rmSync(buildDir, { recursive: true });

console.log(`\nProduction build created: ${distZip}`);
if (target === "firefox") {
	console.log("Ready to upload to Firefox Add-ons!");
} else {
	console.log("Ready to upload to Chrome Web Store!");
}
