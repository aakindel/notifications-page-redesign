import { cn } from "@/utils";
import { type Change } from "../changes";
import { ChangeBadge, type ScreenshotTab } from "./change-marker";

// Tab reaches each row too: focus highlights its badge and marker like hover
// does and shows a ring, without the fill.
const ChangeRow = ({
  change,
  number,
  tab,
  hovered,
  focused,
  last,
  onHoverChange,
  onFocusChange,
}: {
  change: Change;
  number: number;
  tab: ScreenshotTab;
  hovered: boolean;
  focused: boolean;
  last: boolean;
  onHoverChange: (hovered: boolean) => void;
  onFocusChange: (focused: boolean) => void;
}) => {
  return (
    <li
      data-change-entry={number}
      tabIndex={0}
      className="group/change relative cursor-default outline-none"
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onFocusChange(true)}
      onBlur={() => onFocusChange(false)}
    >
      {/* The hover fill overhangs 1px to cover the divider above, and the row's 
          own divider shares the fill color so no border shows while hovered. */}
      <div
        aria-hidden="true"
        className={cn(
          "absolute -inset-x-3 -top-px -bottom-px rounded-lg transition-colors duration-150",
          hovered && "bg-muted"
        )}
      />
      <div
        className={cn(
          "border-muted relative flex items-start gap-3 py-3",
          !last && "border-b"
        )}
      >
        <ChangeBadge
          number={number}
          tab={tab}
          highlighted={hovered || focused}
        />
        <div className="min-w-0 flex-1">
          <p className="mb-1 font-medium">{change.title}</p>
          <p className="text-muted-foreground">{change.description}</p>
        </div>
      </div>
      {/* The focus ring sits on its own layer above every row's fill, so the
          next row's hover fill can't cover it. */}
      <div
        aria-hidden="true"
        className="group-focus-visible/change:app-active-ring pointer-events-none absolute -inset-x-3 -top-px -bottom-px z-10 rounded-lg"
      />
    </li>
  );
};

export const ChangeList = ({
  changes,
  startNumber,
  tab,
  activeNumber,
  setActiveNumber,
  focusedNumber,
  setFocusedNumber,
}: {
  changes: readonly Change[];
  startNumber: number;
  tab: ScreenshotTab;
  activeNumber: number | null;
  setActiveNumber: (number: number | null) => void;
  focusedNumber: number | null;
  setFocusedNumber: (number: number | null) => void;
}) => {
  return (
    <ol className="flex flex-col text-sm">
      {changes.map((change, index) => {
        const number = startNumber + index;

        return (
          <ChangeRow
            key={number}
            change={change}
            number={number}
            tab={tab}
            hovered={activeNumber === number}
            focused={focusedNumber === number}
            last={index === changes.length - 1}
            onHoverChange={(hovered) =>
              setActiveNumber(hovered ? number : null)
            }
            onFocusChange={(focused) =>
              setFocusedNumber(focused ? number : null)
            }
          />
        );
      })}
    </ol>
  );
};
