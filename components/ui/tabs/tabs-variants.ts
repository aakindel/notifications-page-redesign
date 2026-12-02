import { cva } from "class-variance-authority";
import { classObject, cn } from "@/utils";
import {
  APP_VARIABLE_CLASS,
  APP_VARIABLE_CLASSES,
  TABS_FILE_TRIGGER_PX_DEFAULT_CLASS,
  TABS_FILE_TRIGGER_PX_SM_CLASS,
  TABS_LIST_HEIGHT_CLASS,
  TABS_SIZE_VARIABLES,
  TABS_TREATMENT_VARIABLES,
  TABS_TRIGGER_HEIGHT_CLASS,
  TABS_TRIGGER_RADIUS_CLASS,
} from "@/components/alignment";

export type TabsListVariant = "default" | "line" | "file" | "segmented";
export type TabsListSize = "default" | "sm" | "dense";

const TABS_SIZE_GROUPS = {
  default: "$tabs-default",
  sm: "$tabs-sm",
  dense: "$tabs-dense",
} as const;

const TABS_TREATMENT_GROUPS = {
  default: "$tabs-pill",
  line: "$tabs-line",
  file: "$tabs-file",
  segmented: "$tabs-segmented",
} as const;

const tabsListSizeClasses: Record<TabsListSize, string> = classObject({
  default: cn(
    APP_VARIABLE_CLASSES.tabs(
      [...TABS_SIZE_VARIABLES],
      TABS_SIZE_GROUPS.default
    )
  ),
  sm: cn(
    APP_VARIABLE_CLASSES.tabs([...TABS_SIZE_VARIABLES], TABS_SIZE_GROUPS.sm)
  ),
  dense: cn(
    APP_VARIABLE_CLASSES.tabs([...TABS_SIZE_VARIABLES], TABS_SIZE_GROUPS.dense)
  ),
});

const tabsListVariantClasses: Record<TabsListVariant, string> = classObject({
  default: cn(
    APP_VARIABLE_CLASSES.tabs(
      [...TABS_TREATMENT_VARIABLES],
      TABS_TREATMENT_GROUPS.default
    ),
    "bg-secondary"
  ),
  line: cn(
    APP_VARIABLE_CLASSES.tabs(
      [...TABS_TREATMENT_VARIABLES],
      TABS_TREATMENT_GROUPS.line
    ),
    "bg-transparent"
  ),
  file: cn(
    APP_VARIABLE_CLASSES.tabs(
      [...TABS_TREATMENT_VARIABLES],
      TABS_TREATMENT_GROUPS.file
    ),
    "bg-transparent"
  ),
  segmented: cn(
    APP_VARIABLE_CLASSES.tabs(
      [...TABS_TREATMENT_VARIABLES],
      TABS_TREATMENT_GROUPS.segmented
    ),
    "bg-muted"
  ),
});

export const tabsListVariants = cva(
  [
    "relative isolate flex max-w-full items-center",
    "p-(--ui-tabs-list-p)",
    "gap-(--ui-tabs-list-gap)",
    "rounded-(--ui-tabs-list-radius)",
    TABS_TRIGGER_HEIGHT_CLASS,
    TABS_LIST_HEIGHT_CLASS,
    TABS_TRIGGER_RADIUS_CLASS,
    APP_VARIABLE_CLASS.tabs("ui-tabs-indicator-thickness", "$default"),
    "data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch",
    "data-[orientation=horizontal]:data-[variant=default]:h-(--ui-tabs-list-height)",
    "data-[orientation=horizontal]:data-[variant=segmented]:h-(--ui-tabs-list-height)",
    "data-[orientation=horizontal]:data-[variant=line]:h-(--ui-tabs-list-height)",
    "data-[orientation=horizontal]:data-[variant=file]:min-h-(--ui-tabs-list-height)",
    "data-[orientation=horizontal]:data-[variant=file]:items-stretch",
    "data-[variant=file]:min-w-0",
    "data-[orientation=horizontal]:data-[variant=file]:overflow-x-auto",
    "data-[orientation=vertical]:data-[variant=file]:min-h-0",
    "data-[orientation=vertical]:data-[variant=file]:overflow-y-auto",
    "data-[orientation=vertical]:data-[variant=file]:shrink-0",
    // Paints the active pill on the trigger until the indicator has measured and unhidden itself.
    "data-[variant=default]:[&:has(>[data-slot=tabs-indicator][hidden])>[data-slot=tabs-trigger][data-active]]:bg-background",
    "data-[variant=default]:[&:has(>[data-slot=tabs-indicator][hidden])>[data-slot=tabs-trigger][data-active]]:shadow-xs",
    "dark:data-[variant=default]:[&:has(>[data-slot=tabs-indicator][hidden])>[data-slot=tabs-trigger][data-active]]:bg-accent",
    "data-[variant=segmented]:[&:has(>[data-slot=tabs-indicator][hidden])>[data-slot=tabs-trigger][data-active]]:bg-background",
    "data-[variant=segmented]:[&:has(>[data-slot=tabs-indicator][hidden])>[data-slot=tabs-trigger][data-active]]:shadow-xs",
    "data-[variant=segmented]:[&:has(>[data-slot=tabs-indicator][hidden])>[data-slot=tabs-trigger][data-active]]:ring-1",
    "data-[variant=segmented]:[&:has(>[data-slot=tabs-indicator][hidden])>[data-slot=tabs-trigger][data-active]]:ring-boundary",
    "dark:data-[variant=segmented]:[&:has(>[data-slot=tabs-indicator][hidden])>[data-slot=tabs-trigger][data-active]]:bg-accent",
  ],
  {
    variants: {
      variant: tabsListVariantClasses,
      size: tabsListSizeClasses,
    },
    compoundVariants: [
      {
        variant: "default",
        class: "inline-flex w-fit",
      },
      {
        variant: "line",
        class: "inline-flex w-fit",
      },
      {
        variant: "file",
        class: "flex",
      },
      {
        variant: "segmented",
        class: "inline-flex w-fit",
      },
      {
        variant: "file",
        size: "default",
        class: TABS_FILE_TRIGGER_PX_DEFAULT_CLASS,
      },
      {
        variant: "file",
        size: "sm",
        class: TABS_FILE_TRIGGER_PX_SM_CLASS,
      },
      {
        variant: "file",
        size: "dense",
        class: TABS_FILE_TRIGGER_PX_DEFAULT_CLASS,
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export const tabsTriggerVariants = cva([
  "relative z-10 inline-flex shrink-0 items-center justify-center",
  "px-(--ui-tabs-trigger-px) py-(--ui-tabs-trigger-py)",
  "min-h-(--ui-tabs-trigger-height)",
  "gap-(--ui-tabs-trigger-gap)",
  "rounded-(--ui-tabs-trigger-radius)",
  "text-(length:--ui-tabs-trigger-font-size) leading-(--ui-tabs-trigger-leading)",
  "font-medium whitespace-nowrap",
  "text-muted-foreground data-active:text-primary",
  "outline-none",
  "transition-colors",
  "disabled:pointer-events-none disabled:opacity-50",
  "aria-disabled:pointer-events-none aria-disabled:opacity-50",
  "data-[orientation=vertical]:w-full data-[orientation=vertical]:justify-start",
  "data-[variant=file]:self-stretch",
  "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-(--ui-tabs-trigger-icon-size)",
  "data-[variant=default]:focus-visible:app-active-ring",
  "data-[variant=segmented]:focus-visible:app-active-ring",
  "data-[variant=line]:focus-visible:app-active-ring",
  "data-[variant=file]:focus-visible:ring-emphasis/35 data-[variant=file]:focus-visible:ring-2",
  "data-[variant=file]:focus-visible:ring-inset",
  "data-[variant=file]:focus-visible:outline-emphasis/60 data-[variant=file]:focus-visible:outline-1",
  "data-[variant=file]:focus-visible:-outline-offset-2 data-[variant=file]:focus-visible:outline-solid",
]);

export const tabsIndicatorVariants = cva([
  "pointer-events-none absolute z-0",
  "rounded-(--ui-tabs-trigger-radius)",
  "transition-[left,top,width,height] duration-150",
  "motion-reduce:transition-none",
  "data-[variant=default]:top-(--active-tab-top) data-[variant=default]:left-(--active-tab-left)",
  "data-[variant=default]:h-(--active-tab-height) data-[variant=default]:w-(--active-tab-width)",
  "data-[variant=default]:bg-background data-[variant=default]:shadow-xs",
  "data-[variant=default]:dark:bg-accent",
  "data-[variant=segmented]:top-(--active-tab-top) data-[variant=segmented]:left-(--active-tab-left)",
  "data-[variant=segmented]:h-(--active-tab-height) data-[variant=segmented]:w-(--active-tab-width)",
  "data-[variant=segmented]:bg-background data-[variant=segmented]:shadow-xs",
  "data-[variant=segmented]:ring-boundary data-[variant=segmented]:ring-1",
  "data-[variant=segmented]:dark:bg-accent",
  "data-[variant=line]:bg-foreground",
  "data-[variant=line]:data-[orientation=horizontal]:left-(--active-tab-left)",
  "data-[variant=line]:data-[orientation=horizontal]:w-(--active-tab-width)",
  "data-[variant=line]:data-[orientation=horizontal]:h-(--ui-tabs-indicator-thickness)",
  "data-[variant=line]:data-[orientation=horizontal]:top-[calc(var(--active-tab-top)+var(--active-tab-height)-var(--ui-tabs-indicator-thickness))]",
  "data-[variant=line]:data-[orientation=vertical]:inset-e-0",
  "data-[variant=line]:data-[orientation=vertical]:top-(--active-tab-top)",
  "data-[variant=line]:data-[orientation=vertical]:h-(--active-tab-height)",
  "data-[variant=line]:data-[orientation=vertical]:w-(--ui-tabs-indicator-thickness)",
]);
