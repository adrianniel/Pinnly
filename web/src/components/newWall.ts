/** A wall made at sign-up, kept in the tab until accounts open. */
export type NewWall = { name: string; username: string; hasPhoto: boolean };

/** Where the new wall waits in sessionStorage. */
export const NEW_WALL = "pinnly:new-wall";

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
