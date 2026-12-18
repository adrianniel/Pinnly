import { isRecord, local, readJSON, session } from "./storage";

/** A wall made at sign-up, kept in the tab until accounts open. */
export type NewWall = { name: string; username: string; hasPhoto: boolean };

/** Where the new wall waits in sessionStorage. */
export const NEW_WALL = "pinnly:new-wall";
/** Going to the wall under the Pinnly cover (from Log in or sign-up): the wall lifts it. */
export const ARRIVE_BRAND = "pinnly:arrive-brand";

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

/** The remembered accounts; anything stored that isn't one is left out. */
const accounts = (): SampleAccount[] => {
  const v = readJSON(local, ACCOUNTS);
  if (!Array.isArray(v)) return [];
  return v.filter(isRecord).flatMap((a) =>
    typeof a.username === "string" && typeof a.name === "string"
      ? [{ username: a.username, name: a.name, hasPhoto: a.hasPhoto === true, email: typeof a.email === "string" ? a.email : null }]
      : [],
  );
};

/** Remember a wall made at sign-up, replacing one with the same username or email. */
export function rememberAccount(a: SampleAccount) {
  const same = (b: SampleAccount) => b.username === a.username || (!!a.email && b.email?.toLowerCase() === a.email.toLowerCase());
  local.set(ACCOUNTS, JSON.stringify([a, ...accounts().filter((b) => !same(b))]));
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
  session.set(NEW_WALL, JSON.stringify({ name: a.name, username: a.username, hasPhoto: a.hasPhoto }));
}

/** The signed-in wall has a photo now: this tab and the remembered account both know. */
export function markPhoto(a: NewWall) {
  signIn({ ...a, hasPhoto: true });
  const list = accounts();
  if (list.some((b) => b.username === a.username))
    local.set(ACCOUNTS, JSON.stringify(list.map((b) => (b.username === a.username ? { ...b, hasPhoto: true } : b))));
}

/** Set by Log in for the wall to greet you back (and skip its first-time tour). */
export const WELCOME_BACK = "pinnly:welcome-back";

/** Signed out: this tab forgets the wall. */
export function signOut() {
  session.remove(NEW_WALL);
  session.remove("pinnly:wall-seen");
}

/*
 * The wall's photo is kept at full quality, cut from the photo as uploaded,
 * so it's too big for sessionStorage: it waits in IndexedDB instead, one per
 * username, since several sample accounts can live on one device.
 */
const DB = "pinnly";
const STORE = "photos";
const photoKey = (username: string) => `photo:${username}`;
/** The photo as uploaded and how it was framed, so it can be framed again. */
const sourceKey = (username: string) => `source:${username}`;

/** A photo as uploaded, and where its square was cut (in the crop box's px). */
export type PhotoSource = { file: Blob; type: string; crop: { x: number; y: number; zoom: number } };

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/** Keep a wall's photo and what it was cut from (or forget both, given null). Rejects if it couldn't be kept. */
export async function savePhoto(username: string, photo: Blob | null, source: PhotoSource | null = null) {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    if (photo) store.put(photo, photoKey(username));
    else store.delete(photoKey(username));
    if (photo && source) store.put(source, sourceKey(username));
    else store.delete(sourceKey(username));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

const read = async <T>(key: string): Promise<T | null> => {
  const db = await open();
  const value = await new Promise<T | null>((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return value;
};

/** A wall's photo, if it has one. */
export const loadPhoto = (username: string) => read<Blob>(photoKey(username));

/** What a wall's photo was cut from, to frame it again. */
export const loadPhotoSource = (username: string) => read<PhotoSource>(sourceKey(username));
