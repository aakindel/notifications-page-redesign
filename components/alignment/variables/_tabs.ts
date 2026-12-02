import { type GroupContract, type TokenTableFor } from "./types";

/* Arbitrary-property classes that pin a CSS variable to a spacing step.
   Each full string must stay a literal so Tailwind's scanner emits the CSS. */

type TabsSizeGroup = GroupContract<
  | "ui-tabs-trigger-px"
  | "ui-tabs-trigger-py"
  | "ui-tabs-trigger-leading"
  | "ui-tabs-trigger-font-size"
  | "ui-tabs-trigger-gap"
  | "ui-tabs-trigger-icon-size"
>;
type TabsTreatmentGroup = GroupContract<
  "ui-tabs-list-p" | "ui-tabs-list-gap" | "ui-tabs-list-radius"
>;

/* ============================================================================
   Variable Group Classes
   ============================================================================ */

export const TABS_VARIABLE_GROUP_CLASSES = {
  /* default: 12/6 padding, 14/20 type, 16px icons → 32px trigger */
  "$tabs-default": {
    "ui-tabs-trigger-px": "[--ui-tabs-trigger-px:--spacing(3)]",
    "ui-tabs-trigger-py": "[--ui-tabs-trigger-py:--spacing(1.5)]",
    "ui-tabs-trigger-leading": "[--ui-tabs-trigger-leading:--spacing(5)]",
    "ui-tabs-trigger-font-size": "[--ui-tabs-trigger-font-size:--spacing(3.5)]",
    "ui-tabs-trigger-gap": "[--ui-tabs-trigger-gap:--spacing(1.5)]",
    "ui-tabs-trigger-icon-size": "[--ui-tabs-trigger-icon-size:--spacing(4)]",
  },
  /* small: 8/4 padding, 12/20 type, 14px icons → 28px trigger */
  "$tabs-sm": {
    "ui-tabs-trigger-px": "[--ui-tabs-trigger-px:--spacing(2)]",
    "ui-tabs-trigger-py": "[--ui-tabs-trigger-py:--spacing(1)]",
    "ui-tabs-trigger-leading": "[--ui-tabs-trigger-leading:--spacing(5)]",
    "ui-tabs-trigger-font-size": "[--ui-tabs-trigger-font-size:--spacing(3)]",
    "ui-tabs-trigger-gap": "[--ui-tabs-trigger-gap:--spacing(1)]",
    "ui-tabs-trigger-icon-size": "[--ui-tabs-trigger-icon-size:--spacing(3.5)]",
  },
  /* dense: 12/4 padding, 14/20 type, 16px icons → 28px trigger */
  "$tabs-dense": {
    "ui-tabs-trigger-px": "[--ui-tabs-trigger-px:--spacing(3)]",
    "ui-tabs-trigger-py": "[--ui-tabs-trigger-py:--spacing(1)]",
    "ui-tabs-trigger-leading": "[--ui-tabs-trigger-leading:--spacing(5)]",
    "ui-tabs-trigger-font-size": "[--ui-tabs-trigger-font-size:--spacing(3.5)]",
    "ui-tabs-trigger-gap": "[--ui-tabs-trigger-gap:--spacing(1.5)]",
    "ui-tabs-trigger-icon-size": "[--ui-tabs-trigger-icon-size:--spacing(4)]",
  },

  "$tabs-pill": {
    "ui-tabs-list-p": "[--ui-tabs-list-p:--spacing(1)]",
    "ui-tabs-list-gap": "[--ui-tabs-list-gap:--spacing(0)]",
    "ui-tabs-list-radius": "[--ui-tabs-list-radius:var(--radius-md)]",
  },
  "$tabs-line": {
    "ui-tabs-list-p": "[--ui-tabs-list-p:--spacing(0)]",
    "ui-tabs-list-gap": "[--ui-tabs-list-gap:--spacing(1)]",
    "ui-tabs-list-radius": "[--ui-tabs-list-radius:0px]",
  },
  "$tabs-file": {
    "ui-tabs-list-p": "[--ui-tabs-list-p:--spacing(0)]",
    "ui-tabs-list-gap": "[--ui-tabs-list-gap:--spacing(0)]",
    "ui-tabs-list-radius": "[--ui-tabs-list-radius:0px]",
  },
  /* segmented: a muted track hugging a bordered pill, 2px inset */
  "$tabs-segmented": {
    "ui-tabs-list-p": "[--ui-tabs-list-p:--spacing(0.5)]",
    "ui-tabs-list-gap": "[--ui-tabs-list-gap:--spacing(0)]",
    "ui-tabs-list-radius": "[--ui-tabs-list-radius:var(--radius-lg)]",
  },
} as const satisfies {
  "$tabs-default": TabsSizeGroup;
  "$tabs-sm": TabsSizeGroup;
  "$tabs-dense": TabsSizeGroup;
  "$tabs-pill": TabsTreatmentGroup;
  "$tabs-line": TabsTreatmentGroup;
  "$tabs-file": TabsTreatmentGroup;
  "$tabs-segmented": TabsTreatmentGroup;
};

/* ============================================================================
   Variable Classes
   ============================================================================ */

export const TABS_VARIABLE_CLASSES = {
  "ui-tabs-content-gap": {
    $default: "[--ui-tabs-content-gap:--spacing(2)]",
  },
  "ui-tabs-indicator-thickness": {
    $default: "[--ui-tabs-indicator-thickness:--spacing(0.5)]",
  },
} as const satisfies TokenTableFor<
  "ui-tabs-content-gap" | "ui-tabs-indicator-thickness"
>;

/* ============================================================================
   Constants
   ============================================================================ */

export const TABS_SIZE_VARIABLES = [
  "ui-tabs-trigger-px",
  "ui-tabs-trigger-py",
  "ui-tabs-trigger-leading",
  "ui-tabs-trigger-font-size",
  "ui-tabs-trigger-gap",
  "ui-tabs-trigger-icon-size",
] as const;

export const TABS_TREATMENT_VARIABLES = [
  "ui-tabs-list-p",
  "ui-tabs-list-gap",
  "ui-tabs-list-radius",
] as const;

export const TABS_TRIGGER_HEIGHT_CLASS =
  "[--ui-tabs-trigger-height:calc(var(--ui-tabs-trigger-leading)+2*var(--ui-tabs-trigger-py))]";

export const TABS_LIST_HEIGHT_CLASS =
  "[--ui-tabs-list-height:calc(var(--ui-tabs-trigger-height)+2*var(--ui-tabs-list-p))]";

export const TABS_TRIGGER_RADIUS_CLASS =
  "[--ui-tabs-trigger-radius:max(0px,calc(var(--ui-tabs-list-radius)-var(--ui-tabs-list-p)))]";

/* Named override of a size-group member for file treatment. Applied after the
   size group so it wins in cn(). A one-token table would dual-home
   --ui-tabs-trigger-px and fail VariableTablesAreDisjoint. */
export const TABS_FILE_TRIGGER_PX_DEFAULT_CLASS =
  "[--ui-tabs-trigger-px:--spacing(3.5)]";
export const TABS_FILE_TRIGGER_PX_SM_CLASS =
  "[--ui-tabs-trigger-px:--spacing(2.5)]";
