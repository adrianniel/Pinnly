/** A wall made at sign-up, kept in the tab until accounts open. */
export type NewWall = { name: string; username: string; photo: string | null };

/** Where the new wall waits in sessionStorage. */
export const NEW_WALL = "pinnly:new-wall";
