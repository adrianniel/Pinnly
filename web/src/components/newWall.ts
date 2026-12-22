import { api, type ApiUser } from "./api";
import { isRecord, readJSON, session } from "./storage";

/** The signed-in wall, as the pages use it. */
export type NewWall = { name: string; username: string; hasPhoto: boolean };

/** Where the new wall waits in sessionStorage. */
export const NEW_WALL = "pinnly:new-wall";
/** Going to the wall under the Pinnly cover (from Log in or sign-up): the wall lifts it. */
export const ARRIVE_BRAND = "pinnly:arrive-brand";

/*
 * Who's signed in is the API's to say (a cookie the page can't read). The wall
 * is also remembered in the tab, so pages can draw it before the API answers.
 */

/** The wall remembered in this tab, if any. */
export function tabWall(): NewWall | null {
  const v = readJSON(session, NEW_WALL);
  return isRecord(v) && typeof v.name === "string" && typeof v.username === "string"
    ? { name: v.name, username: v.username, hasPhoto: v.hasPhoto === true }
    : null;
}

/** Remember the signed-in wall in this tab. */
export function signIn(a: NewWall) {
  session.set(NEW_WALL, JSON.stringify({ name: a.name, username: a.username, hasPhoto: a.hasPhoto }));
}

/** The API signed this person in: remember their wall. Photos stay on the device for now, so look for one here. */
export async function enter(user: ApiUser): Promise<NewWall> {
  const kept = await loadPhoto(user.username).catch(() => null);
  const wall = { name: user.name, username: user.username, hasPhoto: !!kept };
  signIn(wall);
  return wall;
}

/** Ask the API who's signed in. If it can't be reached, the tab's wall stands. */
export async function checkWall(): Promise<NewWall | null> {
  const answer = await api<{ user: ApiUser | null }>("/auth/me");
  if (!answer.ok) return tabWall();
  if (answer.user) return enter(answer.user);
  forget();
  return null;
}

/** The signed-in wall has a photo now. */
export const markPhoto = (a: NewWall) => signIn({ ...a, hasPhoto: true });

/** Set by Log in for the wall to greet you back (and skip its first-time tour). */
export const WELCOME_BACK = "pinnly:welcome-back";

/** This tab forgets the wall. */
function forget() {
  session.remove(NEW_WALL);
  session.remove("pinnly:wall-seen");
}

/** Sign this browser out. False if the API couldn't be reached: still signed in. */
export async function signOut(): Promise<boolean> {
  const answer = await api("/auth/logout", {});
  if (answer.ok) forget();
  return answer.ok;
}

/*
 * The wall's photo is kept at full quality, cut from the photo as uploaded,
 * so it's too big for sessionStorage: it waits in IndexedDB instead, one per
 * username, since several accounts can use one device.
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
