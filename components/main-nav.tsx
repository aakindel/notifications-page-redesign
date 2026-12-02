import {
  TOPBAR_BORDER_THICKNESS,
  TOPBAR_BORDERLESS_HEIGHT,
} from "@/app/constants";
import { ThemeToggle } from "./theme-toggle";

/* Fixed and transparent so page content scrolls under it. Pages add its
   56px height (TOPBAR_BORDERLESS_HEIGHT) to their top padding so content
   starts below it. */
export const MainNav = () => {
  return (
    <header
      className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-end border-transparent bg-transparent px-4"
      style={{
        height: `${TOPBAR_BORDERLESS_HEIGHT}px`,
        borderBottomWidth: `${TOPBAR_BORDER_THICKNESS}px`,
      }}
    >
      <div className="flex items-center gap-2">
        <ThemeToggle className="pointer-events-auto hidden" />
      </div>
    </header>
  );
};
