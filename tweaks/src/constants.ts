export const CONFIG = {
  IMAGE_CHECK_INTERVAL: 400,
  IMAGE_RETRY_ATTEMPTS: 5,
  MAX_NAME_CHANGE_ATTEMPTS: 10,
  MESSAGE_COUNTER_INTERVAL: 5000,
  NAME_INTERVAL_DELAY: 500,
  NAME_RETRY_ATTEMPTS: 5,
  PERIODIC_CHECK_INTERVAL: 700,
  STATUS_MESSAGE_TIMEOUT: 3000,
} as const;

export const SELECTORS = {
  NAME_ELEMENTS: [
    ".username",
    ".user-fullname",
    ".user-name",
    ".profile-name",
    ".account-name",
    ".top-username",
    ".navbar-username",
    ".authentication__welcome",
    ".topnav__btn--profile > .hlp-vert-box > span:first-child",
  ],
  PROFILE_BUTTON: ".topnav__btn--profile",
  PROFILE_CONTAINER: ".hlp-vert-box",
  USERNAME_IDS: "[id*='username'],[id*='user_name'],[id*='fullname']",
  WELCOME_ELEMENTS: [
    ".authentication__welcome",
    ".welcome-message",
    ".login-welcome",
  ],
} as const;

export const IMAGE_PATTERNS = {
  HASH_IMAGE: "hashimage/hash",
  USER_PICTURE: "userpicture",
} as const;

export const STORAGE_KEYS = {
  MESSAGES_COUNTER: "MessagesCounter",
  PROFILE_PICTURE: "profilePicture",
  SETTINGS: "settings",
} as const;

export const ATTRIBUTES = {
  BG_REPLACED: "data-bg-replaced",
  NAME_CHANGED: "data-name-changed",
  ORIGINAL_SRC: "data-original-src",
  ORIGINAL_STYLE: "data-original-style",
  PFP_REPLACED: "data-pfp-replaced",
} as const;

export const NETWORK_RULES = {
  HASH_IMAGE_BLOCK_ID: 2,
  PRIORITY: 1,
  PROFILE_PICTURE_BLOCK_ID: 1,
} as const;
