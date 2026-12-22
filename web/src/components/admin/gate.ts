import { createContext, useContext } from "react";
import type { OpenGate } from "./live";

/** The open admin session, for the screens inside the shell. */
export const GateContext = createContext<OpenGate | null>(null);
export function useGate(): OpenGate {
  const gate = useContext(GateContext);
  if (!gate) throw new Error("useGate is for inside the admin shell");
  return gate;
}
