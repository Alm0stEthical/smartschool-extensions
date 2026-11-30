// Runs in the page's own JavaScript world at document_start, before Smartschool's scripts,
// so it can wrap window.fetch and rewrite the evaluations API responses.
import { MODE_ATTRIBUTE, MODE_EVENT } from "./bridge";
import type { Palette } from "./scores";
import { learnPalette, rewriteScores } from "./scores";
import type { ScoreMode } from "./settings";

const EVALUATIONS_PATH = "/results/api/v1/evaluations/";
// If the content script never answers (extension updated or disabled), pass responses through.
const MODE_TIMEOUT_MS = 2000;

const root = document.documentElement;
const palette: Palette = new Map();

function readMode(): ScoreMode | null {
	const value = root.getAttribute(MODE_ATTRIBUTE);
	return value === "off" || value === "perfect" || value === "realism"
		? value
		: null;
}

const modeReady = new Promise<ScoreMode>((resolve) => {
	const current = readMode();
	if (current) {
		resolve(current);
		return;
	}
	document.addEventListener(MODE_EVENT, () => resolve(readMode() ?? "off"), {
		once: true,
	});
	setTimeout(() => resolve(readMode() ?? "off"), MODE_TIMEOUT_MS);
});

function requestUrl(input: RequestInfo | URL): string {
	if (typeof input === "string") {
		return input;
	}
	return input instanceof URL ? input.href : input.url;
}

async function rewrite(response: Response): Promise<Response> {
	const mode = await modeReady;
	if (mode === "off" || !response.ok) {
		return response;
	}
	let data: unknown;
	try {
		data = await response.clone().json();
	} catch {
		return response;
	}
	learnPalette(data, palette);
	rewriteScores(data, mode, palette);
	const headers = new Headers(response.headers);
	headers.set("Content-Type", "application/json");
	headers.delete("Content-Length");
	const rewritten = new Response(JSON.stringify(data), {
		headers,
		status: response.status,
		statusText: response.statusText,
	});
	Object.defineProperty(rewritten, "url", { value: response.url });
	return rewritten;
}

const originalFetch = window.fetch;
async function patchedFetch(
	this: unknown,
	input: RequestInfo | URL,
	init?: RequestInit,
): Promise<Response> {
	const response = await originalFetch.call(this, input, init);
	if (!requestUrl(input).includes(EVALUATIONS_PATH)) {
		return response;
	}
	try {
		return await rewrite(response);
	} catch {
		return response;
	}
}
window.fetch = patchedFetch as typeof window.fetch;
