"use client";

import React, {
  createContext,
  use,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { GripVertical } from "lucide-react";
import { cn } from "@/utils";

/* A before/after slider modeled on shadcn.io's Comparison API: two stacked
   layers clipped at a divider, and a handle that works as a 0-100 slider.
   The divider's place from the start edge lives in --comparison-position on
   the frame, so items and the handle position themselves in CSS. */

type ComparisonMode = "drag" | "hover";

type ComparisonContextValue = {
  value: number;
  step: number;
  setValue: (value: number) => void;
  commitValue: () => void;
};

const ComparisonContext = createContext<ComparisonContextValue | null>(null);

const useComparison = () => {
  const context = use(ComparisonContext);
  if (!context) {
    throw new Error("Comparison parts must be used inside <Comparison>.");
  }
  return context;
};

const clamp = (value: number) => Math.min(100, Math.max(0, value));

const Comparison = ({
  value: valueProp,
  defaultValue = 50,
  onValueChange,
  onValueChangeEnd,
  mode = "drag",
  step = 1,
  className,
  style,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> & {
  value?: number;
  defaultValue?: number;
  onValueChange?: (value: number) => void;
  onValueChangeEnd?: (value: number) => void;
  mode?: ComparisonMode;
  step?: number;
}) => {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const value = clamp(valueProp ?? uncontrolledValue);
  const frameRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  // The latest value, for onValueChangeEnd after several moves in one frame.
  const latestValueRef = useRef(value);
  latestValueRef.current = value;

  const setValue = useCallback(
    (next: number) => {
      const clamped = clamp(next);
      latestValueRef.current = clamped;
      if (valueProp === undefined) {
        setUncontrolledValue(clamped);
      }
      onValueChange?.(clamped);
    },
    [valueProp, onValueChange]
  );

  const commitValue = useCallback(() => {
    onValueChangeEnd?.(latestValueRef.current);
  }, [onValueChangeEnd]);

  // Maps a pointer's x to a percent from the start edge, which is the right
  // edge in right-to-left text.
  const setValueFromPointer = (clientX: number) => {
    const frame = frameRef.current;
    if (!frame) {
      return;
    }
    const rect = frame.getBoundingClientRect();
    const fromLeft = ((clientX - rect.left) / rect.width) * 100;
    const isRtl = getComputedStyle(frame).direction === "rtl";
    setValue(isRtl ? 100 - fromLeft : fromLeft);
  };

  return (
    <ComparisonContext value={{ value, step, setValue, commitValue }}>
      <div
        ref={frameRef}
        data-slot="comparison"
        data-mode={mode}
        className={cn(
          "relative isolate touch-pan-y overflow-hidden select-none",
          mode === "drag" ? "cursor-ew-resize" : "cursor-crosshair",
          className
        )}
        style={
          {
            "--comparison-position": `${value}%`,
            ...style,
          } as React.CSSProperties
        }
        onPointerDown={(event) => {
          // A click jumps the divider; a press keeps dragging it. Touch drags
          // in both modes.
          if (event.button !== 0) {
            return;
          }
          draggingRef.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          setValueFromPointer(event.clientX);
        }}
        onPointerMove={(event) => {
          const follows =
            draggingRef.current ||
            (mode === "hover" && event.pointerType === "mouse");
          if (follows) {
            setValueFromPointer(event.clientX);
          }
        }}
        onPointerUp={(event) => {
          if (!draggingRef.current) {
            return;
          }
          draggingRef.current = false;
          event.currentTarget.releasePointerCapture(event.pointerId);
          commitValue();
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        onPointerLeave={(event) => {
          if (mode === "hover" && event.pointerType === "mouse") {
            commitValue();
          }
        }}
        {...props}
      >
        {children}
      </div>
    </ComparisonContext>
  );
};

/* Each layer covers the frame and is clipped to its side of the divider. The
   layers ignore the pointer so dragging works anywhere on the frame. */
const ComparisonItem = ({
  position,
  className,
  ...props
}: React.ComponentProps<"div"> & { position: "start" | "end" }) => {
  return (
    <div
      data-slot="comparison-item"
      data-position={position}
      className={cn(
        "pointer-events-none absolute inset-0",
        position === "start"
          ? "[clip-path:inset(0_calc(100%-var(--comparison-position))_0_0)] rtl:[clip-path:inset(0_0_0_calc(100%-var(--comparison-position)))]"
          : "[clip-path:inset(0_0_0_var(--comparison-position))] rtl:[clip-path:inset(0_var(--comparison-position)_0_0)]",
        className
      )}
      {...props}
    />
  );
};

/* A label pinned to the frame's top start or top end corner. It sits above
   the layers instead of inside one, so the divider never cuts it; it fades out
   while the divider covers it, like facadeui's before/after slider. */
const ComparisonLabel = ({
  position,
  className,
  ...props
}: React.ComponentProps<"span"> & { position: "start" | "end" }) => {
  const { value } = useComparison();
  const labelRef = useRef<HTMLSpanElement>(null);
  // How far the label reaches into the frame from its own edge, in percent.
  const [reach, setReach] = useState(0);

  useLayoutEffect(() => {
    // Found from the label, since the frame's ref attaches after this child's
    // layout effect runs.
    const label = labelRef.current;
    const frame = label?.closest<HTMLElement>("[data-slot=comparison]");
    if (!frame || !label) {
      return;
    }
    const measure = () => {
      const frameRect = frame.getBoundingClientRect();
      const labelRect = label.getBoundingClientRect();
      if (frameRect.width === 0) {
        return;
      }
      const isRtl = getComputedStyle(frame).direction === "rtl";
      const fromLeft = labelRect.right - frameRect.left;
      const fromRight = frameRect.right - labelRect.left;
      const startsLeft = (position === "start") !== isRtl;
      setReach(((startsLeft ? fromLeft : fromRight) / frameRect.width) * 100);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(label);
    return () => observer.disconnect();
  }, [position]);

  const covered = position === "start" ? value <= reach : value >= 100 - reach;

  return (
    <span
      ref={labelRef}
      data-slot="comparison-label"
      data-position={position}
      data-covered={covered ? "" : undefined}
      aria-hidden={covered || undefined}
      className={cn(
        "bg-background/90 text-foreground pointer-events-none absolute top-3 z-10 rounded-md px-2 py-1 text-xs font-medium shadow-sm transition-opacity duration-300 data-covered:opacity-0",
        position === "start" ? "inset-s-3" : "inset-e-3",
        className
      )}
      {...props}
    />
  );
};

const ComparisonHandle = ({
  className,
  children,
  "aria-label": ariaLabel = "Divider position",
  ...props
}: React.ComponentProps<"div">) => {
  const { value, step, setValue, commitValue } = useComparison();

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const isRtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const big = step * 10;
    const amount = event.shiftKey ? big : step;
    // Arrows follow the text direction: ArrowRight moves toward the end edge
    // in left-to-right text and toward the start edge in right-to-left text.
    const forward = isRtl ? -amount : amount;
    const next = {
      ArrowRight: value + forward,
      ArrowLeft: value - forward,
      ArrowUp: value + amount,
      ArrowDown: value - amount,
      PageUp: value + big,
      PageDown: value - big,
      Home: 0,
      End: 100,
    }[event.key];
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    setValue(next);
    commitValue();
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
      aria-valuetext={`${Math.round(value)}%`}
      aria-orientation="horizontal"
      data-slot="comparison-handle"
      className={cn(
        "group/comparison-handle absolute inset-y-0 inset-s-(--comparison-position) z-10 flex w-10 -translate-x-1/2 items-center justify-center outline-none rtl:translate-x-1/2",
        className
      )}
      onKeyDown={onKeyDown}
      {...props}
    >
      {children ?? (
        <React.Fragment>
          <div className="bg-background absolute inset-y-0 w-0.5 shadow-sm" />
          <div className="bg-background text-muted-foreground border-boundary group-focus-visible/comparison-handle:app-active-ring relative flex h-8 w-5 items-center justify-center rounded-full border shadow-sm">
            <GripVertical className="size-3.5" />
          </div>
        </React.Fragment>
      )}
    </div>
  );
};

export {
  Comparison,
  ComparisonItem,
  ComparisonLabel,
  ComparisonHandle,
  type ComparisonMode,
};
