import type { CSSProperties } from "react";
import type { Person } from "./model";

/** Someone's picture: for now their initial on their colour. */
export function Avatar({ person, size = 40 }: { person: Pick<Person, "name" | "username" | "photo">; size?: number }) {
  return (
    <span className="avatar" style={{ "--size": `${size}px` } as CSSProperties} aria-hidden>
      {person.photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={person.photo} alt="" draggable={false} />
      ) : (
        (person.name || person.username).charAt(0).toUpperCase()
      )}
    </span>
  );
}
