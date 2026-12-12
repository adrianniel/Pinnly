/** A wall made at sign-up, kept in the tab until accounts open. */
export type NewWall = { name: string; username: string; hasPhoto: boolean };

/** Where the new wall waits in sessionStorage. */
export const NEW_WALL = "pinnly:new-wall";

/*
 * Sample accounts, for the design phase only: there's no server yet, so the
 * walls made on this device are remembered here and Log in finds them by
 * email or username. No password is kept or checked. The real login replaces
 * this when the backend is in.
 */
export type SampleAccount = NewWall & { email: string | null };
const ACCOUNTS = "pinnly:sample-accounts";
/** Always there, so the design can be tried without signing up first. */
export const DEMO_ACCOUNT: SampleAccount = { email: "juan@sample.ph", name: "Juan dela Cruz", username: "juan", hasPhoto: false };

const accounts = (): SampleAccount[] => {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS) ?? "[]") as SampleAccount[];
  } catch {
    return [];
  }
};

/** Remember a wall made at sign-up, replacing one with the same username or email. */
export function rememberAccount(a: SampleAccount) {
  const same = (b: SampleAccount) => b.username === a.username || (!!a.email && b.email?.toLowerCase() === a.email.toLowerCase());
  localStorage.setItem(ACCOUNTS, JSON.stringify([a, ...accounts().filter((b) => !same(b))]));
}

/** The account for an email or username (with or without @), if this device has one. */
export function findAccount(login: string): SampleAccount | null {
  const q = login.trim().toLowerCase().replace(/^@/, "");
  if (!q) return null;
  const match = (a: SampleAccount) => a.username.toLowerCase() === q || a.email?.toLowerCase() === q;
  return accounts().find(match) ?? (match(DEMO_ACCOUNT) ? DEMO_ACCOUNT : null);
}

/** Signed in as this wall, for this tab. */
export function signIn(a: NewWall) {
  sessionStorage.setItem(NEW_WALL, JSON.stringify({ name: a.name, username: a.username, hasPhoto: a.hasPhoto }));
}

/** The signed-in wall has a photo now: this tab and the remembered account both know. */
export function markPhoto(a: NewWall) {
  signIn({ ...a, hasPhoto: true });
  const list = accounts();
  if (list.some((b) => b.username === a.username))
    localStorage.setItem(ACCOUNTS, JSON.stringify(list.map((b) => (b.username === a.username ? { ...b, hasPhoto: true } : b))));
}

/** Set by Log in for the wall to greet you back (and skip its first-time tour). */
export const WELCOME_BACK = "pinnly:welcome-back";

/** Signed out: this tab forgets the wall. */
export function signOut() {
  sessionStorage.removeItem(NEW_WALL);
  sessionStorage.removeItem("pinnly:wall-seen");
}

/*
 * The wall's photo is kept at full quality, cut from the photo as uploaded,
 * so it's too big for sessionStorage: it waits in IndexedDB instead.
 */
const DB = "pinnly";
const STORE = "photos";
const KEY = "new-wall";

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/** Keep the new wall's photo (or forget it, given null). */
export async function savePhoto(photo: Blob | null) {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    if (photo) tx.objectStore(STORE).put(photo, KEY);
    else tx.objectStore(STORE).delete(KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

/** The new wall's photo, if it has one. */
export async function loadPhoto(): Promise<Blob | null> {
  const db = await open();
  const photo = await new Promise<Blob | null>((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return photo;
}
