import type { Settings } from "./types";

let globalSettings: Settings | null = null;
let globalProfilePicture = "";
let currentUserPhotoUrl = "";
const SMARTSCHOOL_TITLE_REGEX = /Smartschool \| [^|]+/;
const _nameChangeAttempts = 0;

console.log("[smartschool tweaks] content script loaded");

(async () => {
  try {
    globalSettings = await getSettings();
    console.log("[smartschool tweaks] settings loaded:", globalSettings);

    if (globalSettings?.nameChanger && globalSettings.customName) {
      console.log(
        "[smartschool tweaks] name changer enabled, custom name:",
        globalSettings.customName
      );

      applyNameChange(globalSettings.customName);

      setupMutationObserver();
    }

    if (globalSettings?.pfpChanger) {
      applyHidingStyle();

      globalProfilePicture = await getProfilePicture();

      if (globalProfilePicture) {
        setupImageReplacement();
      }
    }

    if (
      globalSettings?.fakeMsgCounter &&
      globalSettings.msgCounterValue !== undefined
    ) {
      console.log(
        "[smartschool tweaks] fake message counter enabled, value:",
        globalSettings.msgCounterValue
      );
      setupMessageCounterModification(globalSettings.msgCounterValue);
    }

    init();
  } catch (error) {
    console.error("[smartschool tweaks] error in early initialization:", error);
  }
})();

function detectCurrentUserPhotoUrl(): string {
  const profileButton = document.querySelector(".topnav__btn--profile img");
  if (profileButton instanceof HTMLImageElement && profileButton.src) {
    const { src } = profileButton;
    if (src.includes("userpicture") || src.includes("hashimage/hash")) {
      console.log("[smartschool tweaks] detected current user photo URL:", src);
      return src;
    }
  }

  const profileImages = document.querySelectorAll(
    'img[src*="userpicture"], img[src*="hashimage/hash"]'
  );
  for (const img of profileImages) {
    if (img instanceof HTMLImageElement) {
      const parent = img.closest(
        ".topnav__btn--profile, .user-profile, .profile-header"
      );
      if (parent) {
        console.log(
          "[smartschool tweaks] detected current user photo URL from profile area:",
          img.src
        );
        return img.src;
      }
    }
  }

  return "";
}

function setupImageReplacement(): void {
  if (!globalProfilePicture) {
    return;
  }

  currentUserPhotoUrl = detectCurrentUserPhotoUrl();

  if (!currentUserPhotoUrl) {
    console.log(
      "[smartschool tweaks] could not detect current user photo URL, will retry..."
    );
    setTimeout(() => {
      currentUserPhotoUrl = detectCurrentUserPhotoUrl();
      if (currentUserPhotoUrl) {
        console.log(
          "[smartschool tweaks] current user photo URL detected on retry"
        );
        requestAnimationFrame(() => {
          replaceAllProfileImages();
          setTimeout(removeHidingStyle, 300);
        });
      }
    }, 500);
  }

  requestAnimationFrame(() => {
    replaceAllProfileImages();
    setupImageObservers();
    setupPeriodicChecker();

    setTimeout(removeHidingStyle, 300);
  });
}

let hidingStyleElement: HTMLStyleElement | null = null;

function applyHidingStyle(): void {
  if (hidingStyleElement) {
    return;
  }

  hidingStyleElement = document.createElement("style");
  hidingStyleElement.setAttribute("data-smartschool-tweaks", "hiding");
  hidingStyleElement.textContent = `
    .topnav__btn--profile img[src*="userpicture"],
    .topnav__btn--profile img[src*="hashimage/hash"],
    .topnav__menuitem--img img[src*="userpicture"],
    .topnav__menuitem--img img[src*="hashimage/hash"] {
      opacity: 0 !important;
      transition: none !important;
    }
  `;

  if (document.head) {
    document.head.appendChild(hidingStyleElement);
  } else {
    const observer = new MutationObserver(() => {
      if (document.head && hidingStyleElement) {
        document.head.appendChild(hidingStyleElement);
        observer.disconnect();
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }
}

function removeHidingStyle(): void {
  if (hidingStyleElement) {
    hidingStyleElement.remove();
    hidingStyleElement = null;
  }
}

function handleChildListMutation(mutation: MutationRecord): boolean {
  let elementsChanged = false;

  for (const node of mutation.addedNodes) {
    if (node instanceof HTMLElement) {
      if (replaceProfileImagesInElement(node)) {
        elementsChanged = true;
      }

      if (replaceBackgroundImages(node)) {
        elementsChanged = true;
      }
    }
  }

  return elementsChanged;
}

function handleAttributeMutation(mutation: MutationRecord): boolean {
  const { target } = mutation;

  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (
    mutation.attributeName === "src" &&
    target instanceof HTMLImageElement &&
    shouldReplaceImage(target)
  ) {
    replaceImage(target);
    return true;
  }

  if (
    (mutation.attributeName === "style" ||
      mutation.attributeName === "class") &&
    replaceBackgroundImages(target)
  ) {
    return true;
  }

  return false;
}

function setupImageObservers(): void {
  const domObserver = new MutationObserver((mutations) => {
    requestAnimationFrame(() => {
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          handleChildListMutation(mutation);
        }

        if (mutation.type === "attributes") {
          handleAttributeMutation(mutation);
        }
      }
    });
  });

  domObserver.observe(document.documentElement, {
    attributeFilter: ["src", "style", "class"],
    attributes: true,
    childList: true,
    subtree: true,
  });
}

function setupPeriodicChecker(): void {
  requestAnimationFrame(() => replaceAllProfileImages());

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () =>
      requestAnimationFrame(replaceAllProfileImages)
    );
  } else {
    requestAnimationFrame(replaceAllProfileImages);
  }

  window.addEventListener("load", () =>
    requestAnimationFrame(replaceAllProfileImages)
  );

  let checksRemaining = 5;
  const interval = setInterval(() => {
    requestAnimationFrame(replaceAllProfileImages);
    checksRemaining -= 1;
    if (checksRemaining <= 0) {
      clearInterval(interval);
    }
  }, 400);
}

function replaceAllProfileImages(): void {
  replaceProfileImagesInElement(document.documentElement);

  replaceBackgroundImages(document.documentElement);
}

function shouldReplaceImage(img: HTMLImageElement): boolean {
  if (img.hasAttribute("data-pfp-replaced")) {
    return false;
  }

  const src = img.src || "";

  if (!currentUserPhotoUrl) {
    return false;
  }

  if (src === currentUserPhotoUrl) {
    return true;
  }

  try {
    const currentUserPhotoUrlObj = new URL(currentUserPhotoUrl);
    const srcUrlObj = new URL(src);

    if (currentUserPhotoUrlObj.pathname === srcUrlObj.pathname) {
      return true;
    }
  } catch (error) {
    console.error("[smartschool tweaks] error comparing URLs:", error);
  }

  return false;
}

function replaceImage(img: HTMLImageElement): void {
  if (!globalProfilePicture) {
    return;
  }

  img.setAttribute("data-original-src", img.src);
  img.setAttribute("data-pfp-replaced", "true");

  img.src = globalProfilePicture;

  img.style.opacity = "1";
}

function replaceProfileImagesInElement(element: HTMLElement): boolean {
  if (!globalProfilePicture) {
    return false;
  }

  let foundImages = false;

  const images = element.querySelectorAll("img");
  for (const img of images) {
    if (shouldReplaceImage(img)) {
      replaceImage(img);
      foundImages = true;
    }
  }

  return foundImages;
}

function replaceBackgroundImages(element: HTMLElement): boolean {
  if (!(globalProfilePicture && currentUserPhotoUrl)) {
    return false;
  }

  let foundBackgroundImages = false;

  try {
    const currentUserPhotoUrlObj = new URL(currentUserPhotoUrl);
    const currentUserPhotoPath = currentUserPhotoUrlObj.pathname;

    const processElement = (el: HTMLElement) => {
      if (el.hasAttribute("data-bg-replaced")) {
        return false;
      }

      const style = el.getAttribute("style");
      if (
        style &&
        (style.includes("userpicture") || style.includes("hashimage/hash")) &&
        (style.includes(currentUserPhotoPath) ||
          style.includes(currentUserPhotoUrl))
      ) {
        el.setAttribute("data-original-style", style);

        const escapedUrl = currentUserPhotoUrl.replace(
          /[.*+?^${}()|[\]\\]/g,
          "\\$&"
        );
        const escapedPath = currentUserPhotoPath.replace(
          /[.*+?^${}()|[\]\\]/g,
          "\\$&"
        );

        let newStyle = style.replace(
          new RegExp(
            `(background-image:\\s*url\\(['"]?)${escapedUrl}(['"]?\\))`,
            "gi"
          ),
          `$1${globalProfilePicture}$2`
        );

        newStyle = newStyle.replace(
          new RegExp(
            `(background-image:\\s*url\\(['"]?)[^'"')]*${escapedPath}([^'"')]*['"]?\\))`,
            "gi"
          ),
          `$1${globalProfilePicture}$2`
        );

        el.setAttribute("style", newStyle);
        el.setAttribute("data-bg-replaced", "true");

        return true;
      }
      return false;
    };

    if (processElement(element)) {
      foundBackgroundImages = true;
    }

    const elementsWithBg = element.querySelectorAll("[style*=background]");
    for (const bgEl of elementsWithBg) {
      if (bgEl instanceof HTMLElement && processElement(bgEl)) {
        foundBackgroundImages = true;
      }
    }
  } catch (error) {
    console.error(
      "[smartschool tweaks] error replacing background images:",
      error
    );
  }

  return foundBackgroundImages;
}

function setupMutationObserver(): void {
  if (!globalSettings) {
    return;
  }
  console.log(
    "[smartschool tweaks] setting up mutation observer for name changes"
  );

  const shouldApplyNameChange = (
    mutation: MutationRecord,
    customName: string
  ): boolean => {
    if (
      mutation.type !== "childList" ||
      !(mutation.target instanceof HTMLElement)
    ) {
      return false;
    }

    if (
      isNameElement(mutation.target) &&
      mutation.target.textContent !== customName &&
      !isAlreadyHandled(mutation.target)
    ) {
      console.log(
        "[smartschool tweaks] found name element in mutation:",
        mutation.target
      );
      return true;
    }

    for (const node of mutation.addedNodes) {
      if (
        node instanceof HTMLElement &&
        isNameElement(node) &&
        !isAlreadyHandled(node)
      ) {
        console.log(
          "[smartschool tweaks] found name element in added node:",
          node
        );
        return true;
      }
    }

    return false;
  };

  const textObserver = new MutationObserver((mutations) => {
    if (!(globalSettings?.nameChanger && globalSettings.customName)) {
      return;
    }

    const { customName } = globalSettings;
    let needsNameChange = false;
    for (const mutation of mutations) {
      if (shouldApplyNameChange(mutation, customName)) {
        needsNameChange = true;
        break;
      }
    }

    if (needsNameChange) {
      requestAnimationFrame(() => {
        console.log(
          "[smartschool tweaks] applying name change from mutation observer"
        );
        applyNameChange(customName);
      });
    }
  });

  textObserver.observe(document.documentElement, {
    characterData: true,
    childList: true,
    subtree: true,
  });

  setupPeriodicNameChecker();
}

function setupPeriodicNameChecker(): void {
  if (!(globalSettings?.nameChanger && globalSettings?.customName)) {
    return;
  }
  console.log("[smartschool tweaks] setting up periodic name checker");

  const { customName } = globalSettings;

  const hasMismatchedNameElements = (): boolean => {
    const nameElements = document.querySelectorAll(".username, .user-fullname");
    for (const el of nameElements) {
      if (
        el instanceof HTMLElement &&
        el.textContent !== customName &&
        !isAlreadyHandled(el)
      ) {
        return true;
      }
    }
    return false;
  };

  const hasMismatchedWelcomeElements = (): boolean => {
    const welcomeElements = document.querySelectorAll(
      ".authentication__welcome, .welcome-message, .login-welcome"
    );
    for (const el of welcomeElements) {
      if (
        el instanceof HTMLElement &&
        el.textContent &&
        el.textContent.includes("Welkom") &&
        !el.textContent.includes(customName) &&
        !isAlreadyHandled(el)
      ) {
        return true;
      }
    }
    return false;
  };

  const hasMismatchedProfileButtonName = (): boolean => {
    const profileButtons = document.querySelectorAll(".topnav__btn--profile");
    for (const btn of profileButtons) {
      if (btn instanceof HTMLElement) {
        const nameEl = btn.querySelector(".hlp-vert-box > span:first-child");
        if (
          nameEl instanceof HTMLElement &&
          nameEl.textContent !== customName &&
          !isAlreadyHandled(nameEl)
        ) {
          return true;
        }
      }
    }
    return false;
  };

  const checkNames = () => {
    requestAnimationFrame(() => {
      if (updateDocumentTitle(customName)) {
        console.log(
          "[smartschool tweaks] updated document title:",
          document.title
        );
      }

      const nameElementsFound =
        hasMismatchedNameElements() ||
        hasMismatchedWelcomeElements() ||
        hasMismatchedProfileButtonName();

      if (nameElementsFound) {
        console.log(
          "[smartschool tweaks] found name elements in periodic check"
        );
        applyNameChange(customName);
      }
    });
  };

  checkNames();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", checkNames);
  }

  window.addEventListener("load", checkNames);

  let checksRemaining = 10;
  const interval = setInterval(() => {
    checkNames();
    checksRemaining -= 1;
    if (checksRemaining <= 0) {
      clearInterval(interval);
      console.log("[smartschool tweaks] finished periodic name checks");
    }
  }, 700);
}

function isNameElement(element: HTMLElement): boolean {
  const nameClasses = [
    "username",
    "user-fullname",
    "user-name",
    "profile-name",
    "account-name",
  ];

  const isProfileButtonSpan =
    element.closest(".topnav__btn--profile") !== null &&
    element.tagName === "SPAN" &&
    (element.parentElement?.classList.contains("hlp-vert-box") ?? false);

  return (
    nameClasses.some((className) => element.classList.contains(className)) ||
    element.id.toLowerCase().includes("username") ||
    element.id.toLowerCase().includes("name") ||
    isProfileButtonSpan
  );
}

function isAlreadyHandled(element: HTMLElement): boolean {
  return element.hasAttribute("data-name-changed");
}

function markAsHandled(element: HTMLElement): void {
  element.setAttribute("data-name-changed", "true");
}

function updateDocumentTitle(customName: string): boolean {
  if (!document.title.includes("Smartschool")) {
    return false;
  }

  const newTitle = document.title.replace(
    SMARTSCHOOL_TITLE_REGEX,
    `Smartschool | ${customName}`
  );
  if (document.title === newTitle) {
    return false;
  }

  document.title = newTitle;
  return true;
}

function updateElementsForSelectors(
  selectors: string[],
  customName: string
): number {
  let changesCount = 0;

  for (const selector of selectors) {
    const elements = document.querySelectorAll(selector);
    for (const el of elements) {
      if (
        el instanceof HTMLElement &&
        !isAlreadyHandled(el) &&
        el.textContent !== customName
      ) {
        el.textContent = customName;
        markAsHandled(el);
        changesCount += 1;
      }
    }
  }

  return changesCount;
}

function updateProfileButtonNames(customName: string): number {
  let changesCount = 0;
  const profileButtons = document.querySelectorAll(".topnav__btn--profile");

  for (const btn of profileButtons) {
    if (btn instanceof HTMLElement) {
      const container = btn.querySelector(".hlp-vert-box");
      if (container) {
        const spans = container.querySelectorAll("span");

        if (
          spans.length > 0 &&
          spans[0] instanceof HTMLElement &&
          !isAlreadyHandled(spans[0]) &&
          spans[0].textContent !== customName
        ) {
          spans[0].textContent = customName;
          markAsHandled(spans[0]);
          changesCount += 1;
        }
      }
    }
  }

  return changesCount;
}

function updateFallbackNameElements(customName: string): number {
  let changesCount = 0;
  const fallbackElements = document.querySelectorAll(
    "[id*='username'],[id*='user_name'],[id*='fullname']"
  );

  for (const el of fallbackElements) {
    if (
      el instanceof HTMLElement &&
      !isAlreadyHandled(el) &&
      el.textContent !== customName
    ) {
      el.textContent = customName;
      markAsHandled(el);
      changesCount += 1;
    }
  }

  return changesCount;
}

function applyNameChange(customName: string): void {
  if (!customName) {
    return;
  }

  console.log(`[smartschool tweaks] applying name change: "${customName}"`);

  let changesCount = 0;

  const nameSelectors = [
    ".username",
    ".user-fullname",
    ".user-name",
    ".profile-name",
    ".account-name",
    ".top-username",
    ".navbar-username",
    ".authentication__welcome",
    ".topnav__btn--profile > .hlp-vert-box > span:first-child",
  ];

  changesCount += updateElementsForSelectors(nameSelectors, customName);
  changesCount += updateProfileButtonNames(customName);
  changesCount += updateFallbackNameElements(customName);
  if (updateDocumentTitle(customName)) {
    changesCount += 1;
  }

  console.log(`[smartschool tweaks] applied ${changesCount} name changes`);
}

function setupMessageCounterModification(counterValue: number): void {
  const updateMessageCounter = () => {
    try {
      const messagesCounterKey = findMessagesCounterKey();
      if (!messagesCounterKey) {
        return;
      }

      const currentData = sessionStorage.getItem(messagesCounterKey);
      if (!currentData) {
        return;
      }

      const parsedData = parseMessagesCounterData(currentData);
      if (!parsedData) {
        return;
      }

      parsedData.counter = counterValue;
      sessionStorage.setItem(messagesCounterKey, JSON.stringify(parsedData));
      console.log(
        "[smartschool tweaks] updated message counter to:",
        counterValue
      );
    } catch (e) {
      console.error("[smartschool tweaks] error updating message counter:", e);
    }
  };

  updateMessageCounter();

  setInterval(updateMessageCounter, 5000);

  window.addEventListener("load", updateMessageCounter);
  window.addEventListener("popstate", updateMessageCounter);
}

interface MessagesCounterData {
  counter: number;
  module: string;
}

function findMessagesCounterKey(): string | null {
  for (let i = 0; i < sessionStorage.length; i += 1) {
    const key = sessionStorage.key(i);
    if (key?.includes("MessagesCounter")) {
      return key;
    }
  }

  return null;
}

function parseMessagesCounterData(rawData: string): MessagesCounterData | null {
  try {
    const parsedData = JSON.parse(rawData) as MessagesCounterData;
    if (
      parsedData &&
      typeof parsedData === "object" &&
      parsedData.module === "Messages"
    ) {
      return parsedData;
    }
  } catch (error) {
    console.error(
      "[smartschool tweaks] error parsing message counter data:",
      error
    );
  }

  return null;
}

function init(): void {
  try {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message.action === "applySettings" && message.settings) {
        console.log(
          "[smartschool tweaks] received new settings:",
          message.settings
        );
        globalSettings = message.settings;
        applySettings(message.settings);
        sendResponse({ success: true });
      }
    });
  } catch (error) {
    console.error("[smartschool tweaks] error in initialization:", error);
  }
}

function applyChanges(): void {
  const customName = globalSettings?.customName;
  const nameChangerEnabled = globalSettings?.nameChanger === true;
  const pfpChangerEnabled = globalSettings?.pfpChanger === true;

  if (pfpChangerEnabled && globalProfilePicture) {
    console.log("[smartschool tweaks] applying profile picture changes");
    setupImageReplacement();
  }

  if (nameChangerEnabled && customName) {
    console.log(
      "[smartschool tweaks] applying name changes from settings update"
    );
    applyNameChange(customName);
    setupMutationObserver();
  }
}

function applySettings(settings: Settings): void {
  globalSettings = settings;
  applyChanges();

  if (settings.fakeMsgCounter) {
    setupMessageCounterModification(settings.msgCounterValue);
  }

  location.reload();
}

function getSettings(): Promise<Settings> {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.get("settings", (result) => {
      if (chrome.runtime.lastError) {
        console.error("failed to get settings:", chrome.runtime.lastError);
        reject(chrome.runtime.lastError);
        return;
      }
      resolve(
        (result.settings as Settings) ||
          ({
            customName: "",
            fakeMsgCounter: false,
            msgCounterValue: 0,
            nameChanger: false,
            pfpChanger: false,
          } as Settings)
      );
    });
  });
}

function getProfilePicture(): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get("profilePicture", (result) => {
      if (chrome.runtime.lastError) {
        console.error(
          "failed to get profile picture:",
          chrome.runtime.lastError
        );
        reject(chrome.runtime.lastError);
        return;
      }
      resolve((result.profilePicture as string) || "");
    });
  });
}
