import type { CSSProperties } from "react";
import type { Person } from "./sample";

/** Someone's picture: for now their initial on their colour. */
export function Avatar({ person, size = 40, photo }: { person: Pick<Person, "name" | "username" | "tint">; size?: number; photo?: string | null }) {
  return (
    <span className="avatar" style={{ "--size": `${size}px`, "--tint": person.tint } as CSSProperties} aria-hidden>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" draggable={false} />
      ) : (
        (person.name || person.username).charAt(0).toUpperCase()
      )}
    </span>
  );
}
