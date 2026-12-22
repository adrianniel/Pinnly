/*
 * Talking to the API. It answers under /api on this site (see next.config.ts),
 * so the sign-in cookie is this site's own and the browser sends it along.
 */

/** The signed-in person, as the API tells it. `photo` is a path on the API: see photoUrl. */
export type ApiUser = { name: string; username: string; email: string; photo: string | null };

export type Failed = { ok: false; error: string; message: string };
export type Answer<T> = ({ ok: true } & T) | Failed;

const OFFLINE: Failed = { ok: false, error: "offline", message: "Couldn't reach Pinnly. Check your connection, then try again." };

/**
 * GET, or POST when there's a body, unless told otherwise. A Blob goes as it
 * is, anything else as JSON. Never throws: what went wrong is in the answer,
 * in words to show.
 */
export async function api<T = object>(path: string, body?: object, method = body ? "POST" : "GET"): Promise<Answer<T>> {
  const file = body instanceof Blob;
  try {
    const res = await fetch(`/api${path}`, {
      method,
      headers: body ? { "content-type": file ? body.type : "application/json" } : undefined,
      body: file ? body : body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const data = (await res.json()) as Answer<T>;
    if (data.ok) return data;
    // Every page hears of it: see site.ts.
    if (data.error === "maintenance") window.dispatchEvent(new Event("pinnly-maintenance"));
    return { ok: false, error: data.error, message: data.message ?? "Something went wrong. Try again." };
  } catch {
    return OFFLINE;
  }
}

/** A photo's address on this site, from the path the API gave. */
export const photoUrl = (path: string | null | undefined) => (path ? `/api${path}` : null);
