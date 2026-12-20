import { Outlet } from "react-router";
import { UndoToast } from "./game/UndoToast";
import { StarSky } from "./sky/StarSky";

/**
 * Wraps every route: the one toast of the app lives here, so it follows navigation (and its timer keeps running)
 * instead of being mounted, and left behind, by each page.
 */
export function Root() {
  return (
    <>
      <StarSky />
      <Outlet />
      <UndoToast />
    </>
  );
}
