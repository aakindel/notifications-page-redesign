import React from "react";
import { cn } from "@/utils";

// Copied from ui-library's app-helpers.tsx. AppLink is left out until this
// project needs it.
const AppHorizontalLine = ({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) => {
  return (
    <div
      className={cn(
        "pointer-events-none fixed top-1/2 left-0 z-9999 h-px w-full bg-red-500/50",
        className
      )}
      style={style}
    />
  );
};

const AppVerticalLine = ({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) => {
  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-y-0 left-1/2 z-9999 w-px bg-red-500/50",
        className
      )}
      style={style}
    />
  );
};

export { AppHorizontalLine, AppVerticalLine };
