interface Score {
	numerator: number;
	denominator: number;
}

function init() {
	checkAndInject();
	installNavigationHooks();
	startUrlPolling();
}

const URL_POLL_INTERVAL_MS = 1000;
let lastUrl = window.location.href;
let urlPollTimer: number | null = null;
let toolbarObserver: MutationObserver | null = null;

function startUrlPolling() {
	if (urlPollTimer !== null) {
		return;
	}

	urlPollTimer = window.setInterval(() => {
		const currentUrl = window.location.href;
		if (currentUrl !== lastUrl) {
			lastUrl = currentUrl;
			checkAndInject();
		}
	}, URL_POLL_INTERVAL_MS);
}

let navigationHooksInstalled = false;

function installNavigationHooks() {
	if (navigationHooksInstalled) {
		return;
	}
	navigationHooksInstalled = true;

	const notifyNavigation = () => {
		const currentUrl = window.location.href;
		if (currentUrl !== lastUrl) {
			lastUrl = currentUrl;
		}
		checkAndInject();
	};

	window.addEventListener("popstate", notifyNavigation);
	window.addEventListener("hashchange", notifyNavigation);

	const originalPushState = history.pushState;
	history.pushState = function (...args) {
		const result = originalPushState.apply(this, args);
		notifyNavigation();
		return result;
	};

	const originalReplaceState = history.replaceState;
	history.replaceState = function (...args) {
		const result = originalReplaceState.apply(this, args);
		notifyNavigation();
		return result;
	};
}

function checkAndInject() {
	maybeInjectToolbarButton();
	scheduleToolbarCheck();

	if (!window.location.href.includes("/results/main/table")) {
		stopTableObserver();
		return;
	}

	console.log("Puntenlijst pagina gedetecteerd!");

	maybeInjectRecalculateButton();
	installTableScrollListener();
	setupTableObserver();
	scheduleTableCheck();
}

function maybeInjectToolbarButton() {
	const toolbar = document.querySelector(".wide-toolbar.js-wide-toolbar");
	if (!toolbar) {
		return;
	}

	ensureToolbarStyles();

	if (toolbar.querySelector(".sg-toolbar-button")) {
		stopToolbarCheck();
		return;
	}

	const button = document.createElement("button");
	button.className = "wide-toolbar__item sg-toolbar-button";
	button.type = "button";
	button.addEventListener("click", () => {
		window.location.href = "/results/main/table";
	});

	const icon = document.createElement("div");
	icon.className = "wide-toolbar__item__icon sg-toolbar-icon";
	const iconUrl = getExtensionIconUrl("icons/icon128.png");
	if (iconUrl) {
		icon.style.backgroundImage = `url("${iconUrl}")`;
	} else {
		icon.style.backgroundImage = "";
	}

	const label = document.createElement("span");
	label.className = "wide-toolbar__item__name";
	label.textContent = "Grid";

	button.appendChild(icon);
	button.appendChild(label);
	toolbar.appendChild(button);
	stopToolbarCheck();
}

function maybeInjectRecalculateButton() {
	const filtersContainer = document.querySelector(
		".table-page__header__filters",
	);
	if (!filtersContainer) {
		return;
	}

	if (filtersContainer.querySelector(".sg-recalc-button")) {
		return;
	}

	const button = document.createElement("button");
	button.className = "btn btn--warning sg-recalc-button";
	button.type = "button";
	button.textContent = "Herbereken manueel percentages";
	button.addEventListener("click", () => {
		injectCoursePercentages();
	});

	const resetContainer = filtersContainer.querySelector(
		".table-page__header__filters-reset-btn",
	);
	if (resetContainer?.parentElement === filtersContainer) {
		filtersContainer.insertBefore(button, resetContainer);
	} else {
		filtersContainer.appendChild(button);
	}
}

function startToolbarObserver() {
	if (toolbarObserver) {
		return;
	}

	toolbarObserver = new MutationObserver(() => {
		maybeInjectToolbarButton();
	});

	if (document.body) {
		toolbarObserver.observe(document.body, { childList: true, subtree: true });
		maybeInjectToolbarButton();
		scheduleToolbarCheck();
	} else {
		setTimeout(() => startToolbarObserver(), 100);
	}
}

type ExtensionRuntime = {
	runtime?: {
		getURL?: (path: string) => string;
	};
};

function getExtensionRuntime(): ExtensionRuntime | null {
	const extensionGlobal = globalThis as typeof globalThis & {
		browser?: ExtensionRuntime;
	};

	if (globalThis.chrome?.runtime) {
		return globalThis.chrome;
	}
	if (extensionGlobal.browser?.runtime) {
		return extensionGlobal.browser;
	}
	return null;
}

function getExtensionIconUrl(path: string): string | null {
	try {
		const runtime = getExtensionRuntime();
		if (runtime?.runtime?.getURL) {
			return runtime.runtime.getURL(path);
		}
	} catch {
		return null;
	}
	return null;
}

const TOOLBAR_CHECK_INTERVAL_MS = 500;
const TOOLBAR_CHECK_MAX_MS = 5000;
let toolbarCheckTimer: number | null = null;
let toolbarCheckStart: number | null = null;

function scheduleToolbarCheck() {
	const attempt = () => {
		maybeInjectToolbarButton();
		if (document.querySelector(".sg-toolbar-button")) {
			stopToolbarCheck();
			return;
		}

		const now = Date.now();
		if (!toolbarCheckStart) {
			toolbarCheckStart = now;
		}
		if (now - toolbarCheckStart < TOOLBAR_CHECK_MAX_MS) {
			toolbarCheckTimer = window.setTimeout(attempt, TOOLBAR_CHECK_INTERVAL_MS);
		} else {
			stopToolbarCheck();
		}
	};

	if (toolbarCheckTimer === null) {
		toolbarCheckStart = null;
		toolbarCheckTimer = window.setTimeout(attempt, TOOLBAR_CHECK_INTERVAL_MS);
	}
}

const TABLE_SCROLL_DEBOUNCE_MS = 150;
let tableScrollTimer: number | null = null;

function installTableScrollListener() {
	if (tableScrollListenerInstalled) {
		return;
	}

	const container =
		document.querySelector(".table-page__container") ??
		document.querySelector(".table-page__container__wrapper");
	if (!container) {
		setTimeout(() => installTableScrollListener(), 200);
		return;
	}

	const onScroll = () => {
		if (tableScrollTimer !== null) {
			window.clearTimeout(tableScrollTimer);
		}
		tableScrollTimer = window.setTimeout(() => {
			tableScrollTimer = null;
			ensureTotalRowPercentage();
		}, TABLE_SCROLL_DEBOUNCE_MS);
	};

	container.addEventListener("scroll", onScroll, { passive: true });
	window.addEventListener("scroll", onScroll, { passive: true });

	tableScrollListenerInstalled = true;
}

function ensureTotalRowPercentage() {
	if (!lastTotalScore) {
		return;
	}

	injectStyles();
	updateHeaderTotalBadge(lastTotalScore);
	updateStickyTotalBar(lastTotalScore);

	const totalRow = Array.from(document.querySelectorAll(".row--course")).find(
		(row) => {
			const nameEl = row.querySelector(".cell__course-name");
			return nameEl?.getAttribute("aria-label") === "TOTAALPERCENTAGE";
		},
	) as HTMLElement | undefined;

	if (!totalRow) {
		return;
	}

	totalRow.classList.add("sg-total-row", "sg-total-row--top");
	const courseNameElement = totalRow.querySelector(".cell__course-name");
	if (
		!courseNameElement ||
		courseNameElement.querySelector(".sg-inline-percentage")
	) {
		return;
	}

	const inlinePercentage = document.createElement("span");
	inlinePercentage.className = `sg-inline-percentage sg-inline-percentage--total ${getColorClass(lastTotalScore.percentage)}`;
	inlinePercentage.textContent = ` (${lastTotalScore.percentage.toFixed(1)}%)`;
	inlinePercentage.title = `Totaal: ${lastTotalScore.numerator.toFixed(1)}/${lastTotalScore.denominator} = ${lastTotalScore.percentage.toFixed(1)}%`;
	courseNameElement.appendChild(inlinePercentage);
}

function stopToolbarCheck() {
	if (toolbarCheckTimer !== null) {
		window.clearTimeout(toolbarCheckTimer);
		toolbarCheckTimer = null;
	}
	toolbarCheckStart = null;
}

let tableObserver: MutationObserver | null = null;
let tableCheckTimer: number | null = null;
let tableCheckStart: number | null = null;
let recalcTimer: number | null = null;
let isInjecting = false;
let tableScrollListenerInstalled = false;
let lastRecalcAt = 0;
let lastTotalScore: {
	percentage: number;
	numerator: number;
	denominator: number;
} | null = null;

const TABLE_CHECK_INTERVAL_MS = 500;
const TABLE_CHECK_MAX_MS = 8000;

function setupTableObserver() {
	stopTableObserver();

	tableObserver = new MutationObserver((mutations) => {
		if (isInjecting) {
			return;
		}

		let hasRelevantMutation = false;
		for (const mutation of mutations) {
			if (isRelevantMutation(mutation)) {
				hasRelevantMutation = true;
				break;
			}
		}

		if (!hasRelevantMutation) {
			return;
		}

		maybeInjectRecalculateButton();

		const evaluations = document.querySelectorAll(".cell--evaluation");
		if (evaluations.length > 0) {
			scheduleRecalculate();
		}
	});

	if (document.body) {
		tableObserver.observe(document.body, { childList: true, subtree: true });
	} else {
		setTimeout(() => setupTableObserver(), 100);
	}
}

function stopTableObserver() {
	if (tableObserver) {
		tableObserver.disconnect();
		tableObserver = null;
	}
	if (recalcTimer !== null) {
		window.clearTimeout(recalcTimer);
		recalcTimer = null;
	}
	if (tableCheckTimer !== null) {
		window.clearTimeout(tableCheckTimer);
		tableCheckTimer = null;
	}
	tableCheckStart = null;
}

function scheduleTableCheck() {
	const attemptInject = () => {
		const evaluations = document.querySelectorAll(
			".cell--evaluation .graphic__text[title]",
		);
		if (evaluations.length > 0) {
			console.log(`Tabel check - ${evaluations.length} evaluaties gevonden`);
			injectCoursePercentages();
			tableCheckTimer = null;
			return;
		}

		const now = Date.now();
		if (!tableCheckStart) {
			tableCheckStart = now;
		}
		if (now - tableCheckStart < TABLE_CHECK_MAX_MS) {
			tableCheckTimer = window.setTimeout(
				attemptInject,
				TABLE_CHECK_INTERVAL_MS,
			);
		} else {
			tableCheckTimer = null;
			console.log("Tabel check - timeout bereikt, geen evaluaties gevonden");
		}
	};

	if (tableCheckTimer === null) {
		tableCheckStart = null;
		tableCheckTimer = window.setTimeout(attemptInject, TABLE_CHECK_INTERVAL_MS);
	}
}

const RECALC_DEBOUNCE_MS = 250;
const RECALC_MIN_INTERVAL_MS = 800;

function scheduleRecalculate() {
	const now = Date.now();
	if (now - lastRecalcAt < RECALC_MIN_INTERVAL_MS) {
		return;
	}
	if (recalcTimer !== null) {
		window.clearTimeout(recalcTimer);
	}
	recalcTimer = window.setTimeout(() => {
		recalcTimer = null;
		injectCoursePercentages();
	}, RECALC_DEBOUNCE_MS);
}

function isRelevantMutation(mutation: MutationRecord): boolean {
	if (mutation.type !== "childList") {
		return true;
	}

	const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
	if (nodes.length === 0) {
		return false;
	}

	for (const node of nodes) {
		if (node.nodeType !== Node.ELEMENT_NODE) {
			return true;
		}
		const element = node as Element;
		if (element.classList.contains("sg-inline-percentage")) {
			continue;
		}
		return true;
	}

	return false;
}

/**
 * Haal score uit title attribuut (bijv. "8,5/20" -> {numerator: 8.5, denominator: 20})
 */
function parseScore(titleText: string): Score | null {
	if (!titleText) return null;

	const match = titleText.match(/([\d,.]+)\/([\d,.]+)/);
	if (!match) return null;

	const numerator = parseFloat(match[1].replace(",", "."));
	const denominator = parseFloat(match[2].replace(",", "."));

	if (
		Number.isNaN(numerator) ||
		Number.isNaN(denominator) ||
		denominator === 0
	) {
		return null;
	}

	return { numerator, denominator };
}

/**
 * haal kleur op basis van percentage
 */
function getColorClass(percentage: number): string {
	if (percentage >= 90) return "sg-percentage--top";
	if (percentage >= 70) return "sg-percentage--high";
	if (percentage >= 60) return "sg-percentage--medium";
	if (percentage >= 50) return "sg-percentage--low";
	return "sg-percentage--fail";
}

function injectCoursePercentages() {
	if (isInjecting) {
		return;
	}

	isInjecting = true;
	try {
		lastRecalcAt = Date.now();
		const evaluationTexts = document.querySelectorAll(
			".cell--evaluation .graphic__text[title]",
		);
		if (evaluationTexts.length === 0) {
			ensureTotalRowPercentage();
			return;
		}
		clearInlinePercentages();
		injectStyles();

		const courseRows = document.querySelectorAll(".row--course");
		let injectedCount = 0;

		let overallNumerator = 0;
		let overallDenominator = 0;
		let totalRowElement: HTMLElement | null = null;

		const parentSubjects = new Map<string, { rows: HTMLElement[] }>();

		const rowsData: Array<{
			element: HTMLElement;
			name: string;
			indentation: number;
		}> = [];

		for (const row of courseRows) {
			const rowElement = row as HTMLElement;
			const courseNameElement = row.querySelector(".cell__course-name");
			if (!courseNameElement) continue;

			const courseName = courseNameElement.getAttribute("aria-label");
			if (!courseName) continue;

			const iconElement = courseNameElement.parentElement?.querySelector(
				".cell__icon",
			) as HTMLElement | null;
			const indentationStyle = iconElement?.getAttribute("style") || "";
			const indentationMatch = indentationStyle.match(/--indentation:\s*(\d+)/);
			const indentation = indentationMatch?.[1]
				? parseInt(indentationMatch[1], 10)
				: 0;

			rowsData.push({ element: rowElement, name: courseName, indentation });
		}

		for (let i = 0; i < rowsData.length; i++) {
			const {
				element: rowElement,
				name: courseName,
				indentation,
			} = rowsData[i];

			if (rowElement.querySelector(".sg-percentage-cell")) {
				continue;
			}

			const isTotalRow = courseName === "TOTAALPERCENTAGE";
			if (isTotalRow) {
				rowElement.classList.add("sg-total-row", "sg-total-row--top");
				totalRowElement = rowElement;
				continue;
			}

			const evaluationCells = rowElement.querySelectorAll(".cell--evaluation");

			let isParent = false;
			const childRows: HTMLElement[] = [];

			if (
				i + 1 < rowsData.length &&
				rowsData[i + 1].indentation > indentation
			) {
				isParent = true;
				for (let j = i + 1; j < rowsData.length; j++) {
					if (rowsData[j].indentation > indentation) {
						childRows.push(rowsData[j].element);
					} else {
						break;
					}
				}
			}

			if (isParent && evaluationCells.length === 0) {
				parentSubjects.set(courseName, { rows: childRows });
				continue;
			}

			if (evaluationCells.length === 0) {
				continue;
			}

			let totalNumerator = 0;
			let totalDenominator = 0;
			let scoreCount = 0;

			for (const cell of evaluationCells) {
				const graphicText = cell.querySelector(".graphic__text");
				if (!graphicText) continue;

				const titleText = graphicText.getAttribute("title");
				if (!titleText) continue;

				const score = parseScore(titleText);
				if (score) {
					totalNumerator += score.numerator;
					totalDenominator += score.denominator;
					scoreCount++;

					overallNumerator += score.numerator;
					overallDenominator += score.denominator;
				}
			}

			if (totalDenominator > 0) {
				const percentage = (totalNumerator / totalDenominator) * 100;

				const courseNameElement =
					rowElement.querySelector(".cell__course-name");
				if (
					courseNameElement &&
					!courseNameElement.querySelector(".sg-inline-percentage")
				) {
					const inlinePercentage = document.createElement("span");
					inlinePercentage.className = `sg-inline-percentage ${getColorClass(percentage)}`;
					inlinePercentage.textContent = ` (${percentage.toFixed(1)}%)`;
					inlinePercentage.title = `${totalNumerator.toFixed(1)}/${totalDenominator} = ${percentage.toFixed(1)}% (${scoreCount} evaluaties)`;
					courseNameElement.appendChild(inlinePercentage);
				}
				injectedCount++;
			}
		}

		for (const [parentName, { rows: childRows }] of parentSubjects) {
			let parentNumerator = 0;
			let parentDenominator = 0;

			for (const childRow of childRows) {
				const evaluationCells = childRow.querySelectorAll(".cell--evaluation");

				for (const cell of evaluationCells) {
					const graphicText = cell.querySelector(".graphic__text");
					if (!graphicText) continue;

					const titleText = graphicText.getAttribute("title");
					if (!titleText) continue;

					const score = parseScore(titleText);
					if (score) {
						parentNumerator += score.numerator;
						parentDenominator += score.denominator;
					}
				}
			}

			if (parentDenominator > 0) {
				const percentage = (parentNumerator / parentDenominator) * 100;

				const parentRow = Array.from(courseRows).find((row) => {
					const nameEl = row.querySelector(".cell__course-name");
					return nameEl?.getAttribute("aria-label") === parentName;
				});
				if (parentRow) {
					const courseNameElement =
						parentRow.querySelector(".cell__course-name");
					if (
						courseNameElement &&
						!courseNameElement.querySelector(".sg-inline-percentage")
					) {
						const inlinePercentage = document.createElement("span");
						inlinePercentage.className = `sg-inline-percentage ${getColorClass(percentage)}`;
						inlinePercentage.textContent = ` (${percentage.toFixed(1)}%)`;
						inlinePercentage.title = `${parentName}: ${parentNumerator.toFixed(1)}/${parentDenominator} = ${percentage.toFixed(1)}%`;
						courseNameElement.appendChild(inlinePercentage);
					}
				}
				injectedCount++;
			}
		}

		let totalData: {
			percentage: number;
			numerator: number;
			denominator: number;
		} | null = null;
		if (overallDenominator > 0) {
			const totalPercentage = (overallNumerator / overallDenominator) * 100;
			totalData = {
				percentage: totalPercentage,
				numerator: overallNumerator,
				denominator: overallDenominator,
			};
			lastTotalScore = totalData;
		} else if (lastTotalScore) {
			totalData = lastTotalScore;
		}

		if (totalData) {
			updateHeaderTotalBadge(totalData);
			updateStickyTotalBar(totalData);
		}

		if (totalRowElement && totalData) {
			const totalCourseNameElement =
				totalRowElement.querySelector(".cell__course-name");
			if (
				totalCourseNameElement &&
				!totalCourseNameElement.querySelector(".sg-inline-percentage")
			) {
				const inlinePercentage = document.createElement("span");
				inlinePercentage.className = `sg-inline-percentage sg-inline-percentage--total ${getColorClass(totalData.percentage)}`;
				inlinePercentage.textContent = ` (${totalData.percentage.toFixed(1)}%)`;
				inlinePercentage.title = `Totaal: ${totalData.numerator.toFixed(1)}/${totalData.denominator} = ${totalData.percentage.toFixed(1)}%`;
				totalCourseNameElement.appendChild(inlinePercentage);
			}

			appendBottomTotalRow(
				totalData.percentage,
				totalData.numerator,
				totalData.denominator,
			);
		}

		console.log(`% berekend voor ${injectedCount} vakken + totaal`);
	} finally {
		isInjecting = false;
	}
}

function clearInlinePercentages() {
	document.querySelectorAll(".sg-inline-percentage").forEach((element) => {
		element.remove();
	});
	document.querySelectorAll(".sg-total-row").forEach((element) => {
		element.remove();
	});
}

function appendBottomTotalRow(
	totalPercentage: number,
	totalNumerator: number,
	totalDenominator: number,
) {
	const table = document.querySelector("#results-table");
	if (!table) {
		return;
	}

	if (table.querySelector(".sg-total-row")) {
		return;
	}

	const firstRow = table.querySelector("tr");
	const columnCount = firstRow?.children.length ?? 0;
	if (columnCount === 0) {
		return;
	}

	const row = document.createElement("tr");
	row.className = "row row--course js-row-course sg-total-row";

	const th = document.createElement("th");
	th.scope = "row";
	th.className = "cell cell--course js-cell-fixed cell--fixed";

	const content = document.createElement("div");
	content.className = "cell__content";

	const icon = document.createElement("span");
	icon.className = "cell__icon sg-total-icon";
	icon.setAttribute("aria-hidden", "true");

	const name = document.createElement("span");
	name.className = "cell__course-name";
	name.setAttribute("aria-label", "TOTAALPERCENTAGE");
	name.textContent = "TOTAALPERCENTAGE";

	const inlinePercentage = document.createElement("span");
	inlinePercentage.className = `sg-inline-percentage sg-inline-percentage--total ${getColorClass(totalPercentage)}`;
	inlinePercentage.textContent = ` (${totalPercentage.toFixed(1)}%)`;
	inlinePercentage.title = `Totaal: ${totalNumerator.toFixed(1)}/${totalDenominator} = ${totalPercentage.toFixed(1)}%`;

	name.appendChild(inlinePercentage);
	content.appendChild(icon);
	content.appendChild(name);
	th.appendChild(content);
	row.appendChild(th);

	for (let i = 1; i < columnCount; i++) {
		const spacer = document.createElement("td");
		spacer.className = "cell cell--spacer";
		spacer.innerHTML = "&nbsp;";
		row.appendChild(spacer);
	}

	table.appendChild(row);
}

function updateHeaderTotalBadge(totalData: {
	percentage: number;
	numerator: number;
	denominator: number;
}) {
	const header = document.querySelector(".table-page__header__title");
	if (!header) {
		return;
	}

	let badge = header.querySelector(".sg-total-badge") as HTMLElement | null;
	if (!badge) {
		badge = document.createElement("span");
		badge.className = "sg-total-badge";
		header.appendChild(badge);
	}

	badge.textContent = `TOTAAL ${totalData.percentage.toFixed(1)}%`;
	badge.title = `Totaal: ${totalData.numerator.toFixed(1)}/${totalData.denominator} = ${totalData.percentage.toFixed(1)}%`;
}

function updateStickyTotalBar(totalData: {
	percentage: number;
	numerator: number;
	denominator: number;
}) {
	const container = document.querySelector(".table-page__container");
	if (!container) {
		return;
	}

	let bar = container.querySelector(".sg-total-sticky") as HTMLElement | null;
	if (!bar) {
		bar = document.createElement("div");
		bar.className = "sg-total-sticky";
		container.prepend(bar);
	}

	bar.textContent = `TOTAALPERCENTAGE ${totalData.percentage.toFixed(1)}%`;
	bar.title = `Totaal: ${totalData.numerator.toFixed(1)}/${totalData.denominator} = ${totalData.percentage.toFixed(1)}%`;
}

function injectStyles() {
	if (!document.head) {
		return;
	}
	if (document.getElementById("smartschool-grid-styles")) {
		return;
	}

	const style = document.createElement("style");
	style.id = "smartschool-grid-styles";
	style.textContent = `
    /* Inline percentage next to course names */
    .sg-inline-percentage {
      font-weight: 700;
      font-size: 13px;
      margin-left: 6px;
      white-space: nowrap;
      text-shadow: 0 0 0.25px currentColor;
    }

    .row--course .cell__course-name {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 2px;
    }

    .sg-inline-percentage--total {
      font-size: 15px;
      font-weight: 900;
      padding: 2px 6px;
      border-radius: 999px;
      border: 1px solid currentColor;
      text-shadow: none;
      background: rgba(255, 255, 255, 0.9);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    }

    .sg-total-row--top .sg-inline-percentage--total {
      font-size: 16px;
      padding: 3px 8px;
      border-width: 2px;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
    }

    .sg-total-row .cell__course-name {
      font-weight: 900;
      letter-spacing: 0.4px;
      text-transform: uppercase;
    }

    .sg-total-row--top .cell__course-name {
      font-size: 14px;
    }

    .sg-total-row .cell__content {
      background: linear-gradient(90deg, rgba(255, 232, 163, 0.7), rgba(255, 255, 255, 0));
      border-radius: 10px;
      padding: 6px 10px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    }

    .sg-total-row--top .cell__content {
      background: linear-gradient(90deg, rgba(255, 214, 92, 0.85), rgba(255, 255, 255, 0));
      border: 2px solid rgba(242, 201, 76, 0.9);
    }

    .sg-total-row .cell--course {
      border-left: 4px solid #f2c94c;
    }

    .sg-total-sticky {
      position: sticky;
      top: 0;
      z-index: 10;
      margin: 6px 0 10px;
      padding: 8px 12px;
      border-radius: 10px;
      font-weight: 900;
      font-size: 13px;
      letter-spacing: 0.6px;
      text-transform: uppercase;
      color: #1f2a3a;
      background: linear-gradient(90deg, #ffe28a, #fff2c6);
      border: 2px solid #f2c94c;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.12);
      width: fit-content;
      max-width: 100%;
    }

    .sg-total-badge {
      margin-left: 10px;
      padding: 4px 10px;
      border-radius: 999px;
      font-weight: 900;
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #1f2a3a;
      background: linear-gradient(90deg, #ffe28a, #fff2c6);
      border: 2px solid #f2c94c;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
      white-space: nowrap;
    }

    .sg-total-icon {
      width: 24px;
      height: 24px;
      display: inline-block;
      margin-right: 4px;
      border-radius: 6px;
      background: #ffe8a3;
      border: 1px solid #f2c94c;
    }


    @media (max-width: 1100px) {
      .row--course .cell__course-name {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        white-space: normal;
        text-overflow: unset;
      }

      .row--course .cell__content {
        overflow: visible;
      }

      .sg-inline-percentage {
        margin-left: 0;
        margin-top: 2px;
      }
    }

    .sg-inline-percentage.sg-percentage--high {
      color: #73D352;
    }

    .sg-inline-percentage.sg-percentage--medium {
      color: #F5D652;
    }

    .sg-inline-percentage.sg-percentage--low {
      color: #EB9832;
    }

    .sg-inline-percentage.sg-percentage--fail {
      color: #E43120;
    }

    .sg-inline-percentage.sg-percentage--top {
      color: #477F27;
    }
  `;

	document.head.appendChild(style);
}

function ensureToolbarStyles() {
	if (!document.head) {
		return;
	}
	if (document.getElementById("smartschool-grid-toolbar-styles")) {
		return;
	}

	const style = document.createElement("style");
	style.id = "smartschool-grid-toolbar-styles";
	style.textContent = `
    .sg-toolbar-icon {
      width: 20px;
      height: 20px;
      background-size: cover;
      background-repeat: no-repeat;
      background-position: center;
      border-radius: 4px;
    }
  `;

	document.head.appendChild(style);
}

init();

startToolbarObserver();

console.log("smsG inited!");
