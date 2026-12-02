import { cn } from "@/utils";

export type ScreenshotTab = "before" | "after";

/* Markers are red on the before screenshot and blue on the after one, and
   the list badges follow the selected tab. They rest as an opaque faded tint,
   so they stay visible over the dark sidebar. Hovering a change row or its
   marker on the screenshot turns both solid and highlights the row, like
   namethatui's anatomy lists. */
const MARKER_TONE_CLASSES = {
  before: {
    resting: "bg-marker-before-muted text-marker-before-foreground",
    highlighted: "bg-marker-before text-static-light",
  },
  after: {
    resting: "bg-marker-after-muted text-marker-after-foreground",
    highlighted: "bg-marker-after text-static-light",
  },
} satisfies Record<ScreenshotTab, { resting: string; highlighted: string }>;

/* The list badges share the screenshot markers' size and type. */
const MARKER_SIZE_CLASS =
  "size-4 font-mono text-[9px] font-semibold tabular-nums sm:size-5.5 sm:text-[11px]";

function markerToneClass(tab: ScreenshotTab, highlighted: boolean) {
  return highlighted
    ? MARKER_TONE_CLASSES[tab].highlighted
    : MARKER_TONE_CLASSES[tab].resting;
}

/* Trims the digit's line box to cap height and baseline so flex centering
   centers the glyph itself, not the taller font box. */
const MarkerNumber = ({ number }: { number: number }) => {
  return (
    <span className="block leading-none [text-box:trim-both_cap_alphabetic]">
      {number}
    </span>
  );
};

/* A numbered marker on a screenshot, centered on its point. */
export const ScreenshotMarker = ({
  number,
  tab,
  x,
  y,
  highlighted,
  onHoverChange,
}: {
  number: number;
  tab: ScreenshotTab;
  x: number;
  y: number;
  highlighted: boolean;
  onHoverChange: (hovered: boolean) => void;
}) => {
  return (
    <span
      data-change-marker={number}
      aria-hidden="true"
      className={cn(
        MARKER_SIZE_CLASS,
        "absolute flex -translate-x-1/2 -translate-y-1/2 cursor-default items-center justify-center rounded-full transition-[scale,color,background-color] duration-150",
        highlighted
          ? cn(markerToneClass(tab, true), "scale-125")
          : markerToneClass(tab, false)
      )}
      style={{ left: `${x}%`, top: `${y}%` }}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
    >
      <MarkerNumber number={number} />
    </span>
  );
};

/* The same number as a badge at the start of its change row. */
export const ChangeBadge = ({
  number,
  tab,
  highlighted,
}: {
  number: number;
  tab: ScreenshotTab;
  highlighted: boolean;
}) => {
  return (
    <span
      aria-hidden="true"
      className={cn(
        MARKER_SIZE_CLASS,
        // Centers the badge on the title's 20px first line.
        "mt-0.5 flex shrink-0 items-center justify-center rounded-full transition-colors duration-150 sm:-mt-px",
        markerToneClass(tab, highlighted)
      )}
    >
      <MarkerNumber number={number} />
    </span>
  );
};
