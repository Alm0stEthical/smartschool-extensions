/**
 * Reads Smartschool's own results API (the same requests the results page
 * makes) for what the table cells don't show: the period of an evaluation,
 * whether it counts, and which school years the student has.
 *
 * Results are cached per school and per student in chrome.storage.local, so
 * the next visit shows everything at once and refreshes in the background.
 */

export interface EvaluationInfo {
	name: string;
	period: string | null;
	doesCount: boolean;
	/** "YYYY-MM-DD" */
	date: string | null;
	/** Smartschool's kind of evaluation, for example "Gespreide evaluatie". */
	component: string | null;
}

/** One school year the student has results in, as Smartschool reports it. */
export interface WorkYear {
	id: number;
	className: string;
	/** "YYYY-MM-DD" */
	start: string;
	/** "YYYY-MM-DD" */
	end: string;
}

interface ApiPeriod {
	name?: unknown;
	class?: { name?: unknown } | null;
	skoreWorkYear?: {
		id?: unknown;
		dateRange?: { start?: unknown; end?: unknown } | null;
	} | null;
}

interface ApiEvaluation {
	identifier?: unknown;
	name?: unknown;
	doesCount?: unknown;
	date?: unknown;
	component?: unknown;
	period?: ApiPeriod | null;
}

const CACHE_VERSION = 2;

interface CacheEntry {
	version: typeof CACHE_VERSION;
	yearsAt: number;
	evaluationsAt: number;
	workYears: WorkYear[];
	/** [identifier, name, period, doesCount, date, component] */
	evaluations: Array<
		[string, string, string | null, boolean, string | null, string | null]
	>;
}

const BASE = "/results/api/v1";
/** Wide enough for every school year a student can select. */
const RANGE = { startDate: "2000-01-01", endDate: "2100-12-31" };
const YEARS_FRESH_MS = 6 * 60 * 60 * 1000;
const EVALUATIONS_FRESH_MS = 10 * 60 * 1000;
const RETRY_AFTER_MS = 30_000;
const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

const index = new Map<string, EvaluationInfo>();
const workYears = new Map<number, WorkYear>();

let cacheKey: string | null = null;
let cache: CacheEntry | null = null;
let syncing: Promise<void> | null = null;
let lastAttemptAt = 0;

function readWorkYear(period: ApiPeriod | null | undefined): WorkYear | null {
	const year = period?.skoreWorkYear;
	const className = period?.class?.name;
	const start = year?.dateRange?.start;
	const end = year?.dateRange?.end;
	if (
		typeof year?.id !== "number" ||
		typeof className !== "string" ||
		typeof start !== "string" ||
		typeof end !== "string"
	) {
		return null;
	}
	const startDay = start.match(DATE_PREFIX)?.[0];
	const endDay = end.match(DATE_PREFIX)?.[0];
	return startDay && endDay
		? { id: year.id, className, start: startDay, end: endDay }
		: null;
}

export function parsePeriods(json: unknown): WorkYear[] {
	const years = new Map<number, WorkYear>();
	if (Array.isArray(json)) {
		for (const period of json as ApiPeriod[]) {
			const year = readWorkYear(period);
			if (year && !years.has(year.id)) {
				years.set(year.id, year);
			}
		}
	}
	return [...years.values()];
}

/** The API sends some labels as a string and others as `{ name }`. */
function textOrName(value: unknown): string | null {
	if (typeof value === "string") {
		return value;
	}
	const name = (value as { name?: unknown } | null)?.name;
	return typeof name === "string" ? name : null;
}

export function parseEvaluations(json: unknown): Map<string, EvaluationInfo> {
	const evaluations = new Map<string, EvaluationInfo>();
	if (!Array.isArray(json)) {
		return evaluations;
	}
	for (const item of json as ApiEvaluation[]) {
		if (typeof item?.identifier !== "string") {
			continue;
		}
		evaluations.set(item.identifier, {
			name: typeof item.name === "string" ? item.name : "",
			period: typeof item.period?.name === "string" ? item.period.name : null,
			doesCount: item.doesCount !== false,
			date:
				typeof item.date === "string"
					? (item.date.match(DATE_PREFIX)?.[0] ?? null)
					: null,
			component: textOrName(item.component),
		});
	}
	return evaluations;
}

/** "4997_5240_0_normal_414094" -> "4997_5240": the school platform and the student. */
export function studentKey(evaluationId: string): string | null {
	const [platform, student] = evaluationId.split("_");
	return platform && student ? `${platform}_${student}` : null;
}

/** Every school year with results, oldest first. Empty until known. */
export function getWorkYears(): WorkYear[] {
	return [...workYears.values()].sort((a, b) => a.start.localeCompare(b.start));
}

export function getEvaluationInfo(id: string | null): EvaluationInfo | null {
	return id ? (index.get(id) ?? null) : null;
}

async function getJson(path: string, params: Record<string, string>) {
	const response = await fetch(
		`${BASE}${path}?${new URLSearchParams(params)}`,
		{
			credentials: "same-origin",
			headers: { Accept: "application/json" },
		},
	);
	if (!response.ok) {
		throw new Error(`${path}: HTTP ${response.status}`);
	}
	return response.json();
}

function applyYears(years: readonly WorkYear[]) {
	workYears.clear();
	for (const year of years) {
		workYears.set(year.id, year);
	}
}

function applyEvaluations(entries: Iterable<[string, EvaluationInfo]>) {
	for (const [id, info] of entries) {
		index.set(id, info);
	}
}

const lastKeyName = () => `results:last:${location.hostname}`;

function applyCache(key: string, entry: CacheEntry) {
	cacheKey = key;
	cache = entry;
	index.clear();
	applyYears(entry.workYears);
	applyEvaluations(
		entry.evaluations.map(([id, name, period, doesCount, date, component]) => [
			id,
			{ name, period, doesCount, date, component },
		]),
	);
}

/**
 * Loads the cache of the student who used this browser last, before the table
 * exists. If someone else turns out to be logged in, syncResults swaps it out.
 */
export async function preloadCache(): Promise<void> {
	try {
		const name = lastKeyName();
		const stored = await chrome.storage.local.get(name);
		const key = stored[name];
		if (typeof key !== "string") {
			return;
		}
		const entry = await readCache(key);
		if (entry) {
			applyCache(key, entry);
		}
	} catch {
		// No cache: the first render just has fewer details.
	}
}

async function readCache(key: string): Promise<CacheEntry | null> {
	try {
		const stored = await chrome.storage.local.get(key);
		const entry = stored[key] as CacheEntry | undefined;
		return entry?.version === CACHE_VERSION ? entry : null;
	} catch {
		return null;
	}
}

async function writeCache() {
	if (!(cacheKey && cache)) {
		return;
	}
	try {
		await chrome.storage.local.set({ [cacheKey]: cache });
	} catch {
		// Storage full or unavailable: next visit just fetches again.
	}
}

/**
 * Brings years and evaluation details up to date for the evaluations in the
 * table. Calls onChange every time new data is ready to draw: first from the
 * cache, then from the network. Fails quietly: without the API the grid
 * still works, only without periods, quick picks and the "telt niet mee" check.
 */
export function syncResults(ids: readonly string[], onChange: () => void) {
	const firstId = ids[0];
	const student = firstId ? studentKey(firstId) : null;
	if (!student || syncing) {
		return;
	}
	const key = `results:${location.hostname}:${student}`;
	const missing = ids.some((id) => !index.has(id));
	const now = Date.now();
	const stale =
		!cache ||
		now - cache.yearsAt > YEARS_FRESH_MS ||
		now - cache.evaluationsAt > EVALUATIONS_FRESH_MS;
	if (key === cacheKey && !missing && !stale) {
		return;
	}
	if (key === cacheKey && now - lastAttemptAt < RETRY_AFTER_MS) {
		return;
	}
	lastAttemptAt = now;

	syncing = (async () => {
		if (key !== cacheKey) {
			// Another student on this browser: forget everything in memory first.
			cacheKey = key;
			cache = null;
			index.clear();
			workYears.clear();
			const entry = await readCache(key);
			if (entry) {
				applyCache(key, entry);
			}
			onChange();
			try {
				await chrome.storage.local.set({ [lastKeyName()]: key });
			} catch {
				// Only affects how fast the next visit starts.
			}
		}
		cache ??= {
			version: CACHE_VERSION,
			yearsAt: 0,
			evaluationsAt: 0,
			workYears: [],
			evaluations: [],
		};

		if (Date.now() - cache.yearsAt > YEARS_FRESH_MS || workYears.size === 0) {
			try {
				const years = parsePeriods(await getJson("/periods/", RANGE));
				if (years.length > 0) {
					applyYears(years);
					cache.workYears = years;
					cache.yearsAt = Date.now();
					await writeCache();
					onChange();
				}
			} catch {
				// Keep the cached years.
			}
		}

		const stillMissing = ids.some((id) => !index.has(id));
		if (
			stillMissing ||
			Date.now() - cache.evaluationsAt > EVALUATIONS_FRESH_MS
		) {
			try {
				const evaluations = parseEvaluations(
					await getJson("/evaluations/", {
						pageNumber: "1",
						itemsOnPage: "9999",
						...RANGE,
					}),
				);
				if (evaluations.size > 0) {
					index.clear();
					applyEvaluations(evaluations);
					cache.evaluations = [...evaluations].map(([id, info]) => [
						id,
						info.name,
						info.period,
						info.doesCount,
						info.date,
						info.component,
					]);
					cache.evaluationsAt = Date.now();
					await writeCache();
					onChange();
				}
			} catch {
				// Keep the cached evaluations.
			}
		}
	})().finally(() => {
		syncing = null;
	});
}
