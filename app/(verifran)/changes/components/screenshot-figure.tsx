import React from "react";
import {
  AppHorizontalLine,
  AppVerticalLine,
} from "@/components/app-components";
import { type AlignmentLines, type Screenshot } from "../changes";

/* The desktop screenshots' 1440x961 shape. A taller screenshot, such as the
   625px mobile one, narrows to this shape's height and centers, so it doesn't
   stretch the frame while the title and tabs bar below stays full width. */
const FRAME_ASPECT = 1440 / 961;

function frameWidthPercent(screenshot: Screenshot) {
  return Math.min(
    100,
    (screenshot.width / screenshot.height / FRAME_ASPECT) * 100
  );
}

/* A screenshot with its alignment guides and, as children, its markers. */
export const ScreenshotFigure = ({
  screenshot,
  lines,
  children,
}: {
  screenshot: Screenshot;
  lines?: AlignmentLines;
  children?: React.ReactNode;
}) => {
  return (
    <figure
      data-changes-figure
      className="relative mx-auto"
      style={{ width: `${frameWidthPercent(screenshot)}%` }}
    >
      <picture className="ring-boundary block rounded-lg ring-1">
        <img
          src={screenshot.src}
          alt={screenshot.alt}
          width={screenshot.width}
          height={screenshot.height}
          loading="eager"
          className="block h-auto w-full rounded-lg"
        />
      </picture>
      {/* Alignment guides sit inside the figure, under the markers. */}
      {lines?.vertical.map((x) => (
        <AppVerticalLine
          key={`vertical-${x}`}
          className="absolute"
          style={{ left: `${x}%` }}
        />
      ))}
      {lines?.horizontal.map((y) => (
        <AppHorizontalLine
          key={`horizontal-${y}`}
          className="absolute"
          style={{ top: `${y}%` }}
        />
      ))}
      {children}
    </figure>
  );
};
