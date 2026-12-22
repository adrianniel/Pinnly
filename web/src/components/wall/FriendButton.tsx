"use client";

import { acceptFriend, addFriend, removeFriend, useFriendship } from "./friends";
import type { Person } from "./model";

/** Add someone, take the request back, or accept theirs. On a wall it's a pill; on a note, one of the note's buttons. */
export function FriendButton({ person, on }: { person: Person; on: "wall" | "note" }) {
  const state = useFriendship(person.username);
  const look = on === "wall" ? { base: "pill", quiet: "pill is-quiet", strong: "pill is-ember" } : { base: "pnote-btn is-reveal", quiet: "pnote-btn is-quiet", strong: "pnote-btn is-reveal" };
  if (!state) return null;
  if (state === "friends")
    return (
      <span className={look.quiet} aria-label="You're friends">
        ✓ Friends
      </span>
    );
  if (state === "sent")
    return (
      <button type="button" className={look.quiet} onClick={() => removeFriend(person.username)}>
        Requested · cancel
      </button>
    );
  if (state === "incoming")
    return (
      <button type="button" className={look.strong} onClick={() => acceptFriend(person)}>
        {on === "wall" ? "Accept friend request" : "Accept request"}
      </button>
    );
  return (
    <button type="button" className={look.base} onClick={() => addFriend(person)}>
      + Add friend
    </button>
  );
}
