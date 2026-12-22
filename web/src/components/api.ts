/*
 * Talking to the API. It answers under /api on this site (see next.config.ts),
 * so the sign-in cookie is this site's own and the browser sends it along.
 */

/** The signed-in person, as the API tells it. */
export type ApiUser = { name: string; username: string; email: string; hasPhoto: boolean };

export type Failed = { ok: false; error: string; message: string };
type Answer<T> = ({ ok: true } & T) | Failed;

const OFFLINE: Failed = { ok: false, error: "offline", message: "Couldn't reach Pinnly. Check your connection, then try again." };

/** GET, or POST when there's a body. Never throws: what went wrong is in the answer, in words to show. */
export async function api<T = object>(path: string, body?: object): Promise<Answer<T>> {
  try {
    const res = await fetch(`/api${path}`, {
      method: body ? "POST" : "GET",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const data = (await res.json()) as Answer<T>;
    if (data.ok) return data;
    return { ok: false, error: data.error, message: data.message ?? "Something went wrong. Try again." };
  } catch {
    return OFFLINE;
  }
}
