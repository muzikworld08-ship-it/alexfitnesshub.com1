export const USERNAME_REGEX = /^[A-Za-z0-9_.]{3,20}$/;

export function sanitizeUsernameInput(raw: string): string {
  return (raw || "").replace(/^@+/, "").replace(/\s+/g, "");
}

export function normalizeUsername(raw: string): string {
  return sanitizeUsernameInput(raw).trim().toLowerCase();
}

export function validateUsername(raw: string): string {
  const clean = sanitizeUsernameInput(raw).trim();
  if (!clean) {
    return "Username is required.";
  }
  if (clean.length < 3) {
    return `Username must be at least 3 characters (${clean.length}/3).`;
  }
  if (clean.length > 20) {
    return `Username cannot exceed 20 characters (${clean.length}/20).`;
  }
  if (!USERNAME_REGEX.test(clean)) {
    return "Use only letters, numbers, underscores (_), or dots (.).";
  }
  return "";
}

export function formatAthleteHandle(
  user?: {
    username?: string | null;
    displayName?: string | null;
    email?: string | null;
  } | null,
  fallback = "Athlete"
): string {
  const uname = (user?.username || "").trim().replace(/^@+/, "");
  if (uname) return `@${uname}`;
  const dname = (user?.displayName || "").trim();
  if (dname) return dname;
  const emailPrefix = (user?.email || "").split("@")[0]?.trim();
  if (emailPrefix) return emailPrefix;
  return fallback;
}

const PROMPT_KEY_PREFIX = "afh_username_prompt_dismissed_";

export function isUsernamePromptDismissed(uid?: string | null): boolean {
  if (!uid || typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(`${PROMPT_KEY_PREFIX}${uid}`) === "1";
  } catch {
    return false;
  }
}

export function markUsernamePromptDismissed(uid?: string | null): void {
  if (!uid || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${PROMPT_KEY_PREFIX}${uid}`, "1");
  } catch {
    // Ignore storage quota errors
  }
}
