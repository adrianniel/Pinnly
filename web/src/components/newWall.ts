import { api, type ApiUser } from "./api";
import { isRecord, readJSON, session } from "./storage";

/** The signed-in wall, as the pages use it. `photo` is a path on the API (see photoUrl). */
export type NewWall = { name: string; username: string; photo: string | null };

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
    ? { name: v.name, username: v.username, photo: typeof v.photo === "string" ? v.photo : null }
    : null;
}

/** Remember the signed-in wall in this tab. */
export function signIn(a: NewWall) {
  session.set(NEW_WALL, JSON.stringify({ name: a.name, username: a.username, photo: a.photo }));
}

/** The API signed this person in: remember their wall. */
export function enter(user: ApiUser): NewWall {
  const wall = { name: user.name, username: user.username, photo: user.photo };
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

/** Set at sign-up when the photo picked there couldn't be sent: the wall says so. */
export const PHOTO_LOST = "pinnly:photo-lost";
/** Set by Log in for the wall to greet you back (and skip its first-time tour). */
export const WELCOME_BACK = "pinnly:welcome-back";

/** Delete your account, for good. This device forgets it too. */
export async function deleteAccount(username: string, password: string) {
  const answer = await api("/auth/delete", { confirm: username, password });
  if (answer.ok) {
    forget();
    await savePhotoSource(username, null).catch(() => undefined);
  }
  return answer;
}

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
 * The photo itself is the API's. The photo as uploaded, and how it was framed,
 * stay on this device (in IndexedDB: it's too big for sessionStorage), one per
 * username, so it can be framed again without picking it again.
 */
const DB = "pinnly";
const STORE = "photos";
const sourceKey = (username: string) => `source:${username}`;

/** A photo as uploaded, and where its square was cut (in the crop box's px). */
export type PhotoSource = { file: Blob; type: string; crop: { x: number; y: number; zoom: number }; /** The photo it became (its API path). */ of?: string };

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/** Keep what a wall's photo was cut from (or forget it, given null). Rejects if it couldn't be kept. */
export async function savePhotoSource(username: string, source: PhotoSource | null) {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    if (source) tx.objectStore(STORE).put(source, sourceKey(username));
    else tx.objectStore(STORE).delete(sourceKey(username));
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

/** Your username changed: what your photo was cut from goes with you. */
export async function movePhotoSource(from: string, to: string) {
  const source = await read<PhotoSource>(sourceKey(from));
  if (!source) return;
  await savePhotoSource(to, source);
  await savePhotoSource(from, null);
}

/** What this photo (its API path) was cut from, if this device has it: another may have changed the photo since. */
export async function loadPhotoSource(username: string, photo: string): Promise<PhotoSource | null> {
  const source = await read<PhotoSource>(sourceKey(username));
  return source?.of === photo ? source : null;
}
