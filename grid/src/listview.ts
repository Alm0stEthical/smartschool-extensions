import { markEntrance, setAnimatedValue } from "./animate";
import type { Breakdown } from "./grid";
import { registerBreakdown } from "./grid";
import { icon } from "./icons";
import {
	colorLevel,
	describeTotal,
	formatPercentage,
	formatScore,
	parseScore,
	type Score,
	sumScores,
	type Total,
} from "./scores";
import type { Settings } from "./settings";

/**
 * Total for the "Resultaten" list page (the list of evaluations, not the
 * table). Smartschool only renders the rows on screen, so the DOM can't be
 * summed. Instead this reads the list's own API request from the page's
 * performance timeline and fetches that same filtered query in full.
 */

const LIST_REQUEST = /\/results\/api\/v1\/evaluations\/\?/;
const TABLE_PAGE_SIZE = "9999";

interface ListEvaluation extends Score {
	name: string;
	course: string;
	doesCount: boolean;
}

interface ListResult {
	query: string;
	ids: string[];
	total: Total | null;
	skipped: number;
	breakdown: Breakdown | null;
}

let latestQuery: string | null = null;
let result: ListResult | null = null;
let loadingQuery: string | null = null;
let watching = false;

/** The list's request without paging, so page 1, 2, ... of one filter count as one query. */
export function listQueryKey(url: string): string | null {
	const parsed = new URL(url, "https://x.invalid");
	if (!LIST_REQUEST.test(parsed.pathname + parsed.search)) {
		return null;
	}
	if (parsed.searchParams.get("itemsOnPage") === TABLE_PAGE_SIZE) {
		return null; // The table page's request, not the list's.
	}
	parsed.searchParams.delete("pageNumber");
	parsed.searchParams.delete("itemsOnPage");
	parsed.searchParams.sort();
	return `${parsed.pathname}?${parsed.searchParams}`;
}

export function watchListRequests(onChange: () => void) {
	if (watching || typeof PerformanceObserver !== "function") {
		return;
	}
	watching = true;
	const take = (entries: PerformanceEntryList) => {
		for (const entry of entries) {
			const key = listQueryKey(entry.name);
			if (key && key !== latestQuery) {
				latestQuery = key;
				onChange();
			}
		}
	};
	take(performance.getEntriesByType("resource"));
	new PerformanceObserver((list) => take(list.getEntries())).observe({
		type: "resource",
		buffered: false,
	});
}

export function summariseList(json: unknown, skipNonCounting: boolean) {
	const counted: ListEvaluation[] = [];
	let skipped = 0;
	if (Array.isArray(json)) {
		for (const item of json) {
			const score = parseScore(item?.graphic?.description);
			if (!score) {
				continue;
			}
			const evaluation: ListEvaluation = {
				...score,
				name: typeof item?.name === "string" ? item.name : "",
				course:
					typeof item?.courses?.[0]?.name === "string"
						? item.courses[0].name
						: "Onbekend vak",
				doesCount: item?.doesCount !== false,
			};
			if (skipNonCounting && !evaluation.doesCount) {
				skipped++;
			} else {
				counted.push(evaluation);
			}
		}
	}
	const byCourse = new Map<string, ListEvaluation[]>();
	for (const evaluation of counted) {
		byCourse.set(evaluation.course, [
			...(byCourse.get(evaluation.course) ?? []),
			evaluation,
		]);
	}
	return { counted, skipped, byCourse, total: sumScores(counted) };
}

async function load(query: string, settings: Settings, onChange: () => void) {
	loadingQuery = query;
	try {
		const url = new URL(query, location.origin);
		url.searchParams.set("pageNumber", "1");
		url.searchParams.set("itemsOnPage", TABLE_PAGE_SIZE);
		const response = await fetch(url, {
			credentials: "same-origin",
			headers: { Accept: "application/json" },
		});
		if (!response.ok) {
			return;
		}
		const json = await response.json();
		const { counted, skipped, byCourse, total } = summariseList(
			json,
			settings.skipNonCounting,
		);
		const ids = Array.isArray(json)
			? json.flatMap((item) =>
					typeof item?.identifier === "string" ? [item.identifier] : [],
				)
			: [];
		const single = byCourse.size === 1;
		result = {
			query,
			ids,
			total,
			skipped,
			breakdown: total
				? {
						title: single
							? ([...byCourse.keys()][0] ?? "Resultaten")
							: "Resultaten in deze lijst",
						kind: single ? "course" : "total",
						total,
						lines: single
							? counted.map((e) => ({
									label: e.name || "Evaluatie",
									total: {
										...e,
										percentage: (e.numerator / e.denominator) * 100,
										count: 1,
									},
									period: null,
								}))
							: [...byCourse]
									.sort(([a], [b]) => a.localeCompare(b, "nl"))
									.flatMap(([course, list]) => {
										const t = sumScores(list);
										return t ? [{ label: course, total: t, period: null }] : [];
									}),
						skipped: [],
					}
				: null,
		};
		onChange();
	} catch {
		// Leave the previous total; the next filter change tries again.
	} finally {
		loadingQuery = null;
	}
}

/** Evaluation ids from the last list fetch, to find the student for the cache. */
export function getListIds(): string[] {
	return result?.ids ?? [];
}

/** Draws "Totaal van deze lijst" above the evaluation list. */
export function renderListTotal(
	doc: Document,
	settings: Settings,
	onChange: () => void,
) {
	const anchor = doc.querySelector(".results-evaluations__filters");
	let card = doc.querySelector<HTMLElement>(".sg-list-total");
	if (!(anchor && settings.stickyBar)) {
		card?.remove();
		return;
	}
	if (
		latestQuery &&
		latestQuery !== result?.query &&
		loadingQuery !== latestQuery
	) {
		load(latestQuery, settings, onChange);
	}
	const current = result?.query === latestQuery ? result : null;
	if (!current?.total) {
		card?.remove();
		return;
	}

	if (!card) {
		card = doc.createElement("div");
		card.className = "sg-list-total sg-total-sticky";
		markEntrance(card, "list-total");
		const label = doc.createElement("span");
		label.className = "sg-sticky-label";
		const value = doc.createElement("span");
		value.className = "sg-sticky-value";
		markEntrance(value, "list-total-value");
		const meta = doc.createElement("span");
		meta.className = "sg-list-total__meta";
		const item = doc.createElement("span");
		item.className = "sg-sticky-item sg-sticky-item--main";
		item.append(icon(doc, "sigma"), label, " ", value);
		card.append(item, meta);
	}
	const reset = doc.querySelector(
		".results-evaluations__content > .reset-filters-btn-container",
	);
	// Scrolling the list re-renders its rows; moving the card on every render would replay its entrance.
	const before = reset ?? anchor;
	if (before.nextElementSibling !== card) {
		before.after(card);
	}

	const item = card.querySelector<HTMLElement>(".sg-sticky-item");
	const label = card.querySelector<HTMLElement>(".sg-sticky-label");
	const value = card.querySelector<HTMLElement>(".sg-sticky-value");
	const meta = card.querySelector<HTMLElement>(".sg-list-total__meta");
	if (!(item && label && value && meta)) {
		return;
	}
	const single = current.breakdown?.kind === "course";
	label.textContent = single
		? `Totaal ${current.breakdown?.title}`
		: "Totaal van deze lijst";
	value.className = `sg-sticky-value sg-level--${colorLevel(current.total.percentage, settings.colorScheme)}`;
	setAnimatedValue(value, current.total.percentage, formatPercentage);
	const extra =
		current.skipped > 0 ? ` · ${current.skipped} telt niet mee` : "";
	meta.textContent = `${formatScore(current.total)} · ${current.total.count} evaluaties${extra}`;
	if (settings.tooltips && current.breakdown) {
		registerBreakdown(item, current.breakdown);
		item.tabIndex = 0;
		item.removeAttribute("title");
	} else {
		item.title = describeTotal(current.total);
	}
}
