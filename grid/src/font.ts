const FAMILY = "Cal Sans";
const FILE = "fonts/CalSansVF.woff2";

let loading: Promise<void> | null = null;

/**
 * Registers Cal Sans (bundled, SIL Open Font License) for this page. Loaded
 * through the FontFace API because the file's URL depends on the browser and
 * the extension id.
 */
export function loadFont(): Promise<void> {
	if (loading) {
		return loading;
	}
	loading = (async () => {
		try {
			const face = new FontFace(
				FAMILY,
				`url("${chrome.runtime.getURL(FILE)}")`,
				{
					weight: "100 900",
					style: "normal",
					display: "swap",
				},
			);
			document.fonts.add(await face.load());
		} catch {
			// The system font fallback in styles.css takes over.
		}
	})();
	return loading;
}
