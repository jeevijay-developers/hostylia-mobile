/**
 * Whether this part of the screen sits on the ambient glass ground
 * (`AmbientGround` provides it). The shared primitives (`Card`, `Button`,
 * `IconWell`, `Text`, `TextInputField`, …) read it and draw themselves in the
 * glass look there, so a screen only has to stand on the ground to match the
 * student Home. Elsewhere (staff and parent shells) they stay solid.
 */
import { createContext, useContext } from "react";

export const GlassGroundContext = createContext(false);

export function useOnGlass(): boolean {
  return useContext(GlassGroundContext);
}
