/*
 * The browser's storage, without the throws: reading it throws when the
 * browser blocks site data (some in-app webviews, iframes, strict privacy
 * settings), and writing throws when it's full. Here a blocked read is
 * nothing stored, and a write that can't be kept returns false.
 */

type Area = {
  get: (key: string) => string | null;
  set: (key: string, value: string) => boolean;
  remove: (key: string) => void;
};

const area = (pick: () => Storage): Area => ({
  get: (key) => {
    try {
      return pick().getItem(key);
    } catch {
      return null;
    }
  },
  set: (key, value) => {
    try {
      pick().setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
  remove: (key) => {
    try {
      pick().removeItem(key);
    } catch {
      // Nothing could be stored there anyway.
    }
  },
});

/** What's stored under a key, parsed; null when there's nothing or it isn't JSON. Check its shape before use. */
export function readJSON(where: Area, key: string): unknown {
  const raw = where.get(key);
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** A plain object (not null, not an array). */
export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Kept on this device (localStorage). */
export const local = area(() => window.localStorage);
/** Kept for this tab (sessionStorage). */
export const session = area(() => window.sessionStorage);
