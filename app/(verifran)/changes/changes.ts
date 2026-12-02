export type Screenshot = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

/* Desktop captures are 1440x961 at 2x. */
function desktopScreenshot(src: string, alt: string): Screenshot {
  return { src, alt, width: 2880, height: 1922 };
}

const BEFORE_BASELINE = desktopScreenshot(
  "/changes/before-baseline.png",
  "Saved /before notifications page with the sidebar expanded, All selected, and 2 unread notifications out of 3."
);

const AFTER_BASELINE = desktopScreenshot(
  "/changes/after-baseline.png",
  "Saved /after notifications page with the sidebar expanded, All selected, and 2 unread notifications out of 3."
);

/* The baselines with the September 5 card's Open button hovered, to show its
   hover style. */
const NOTIFICATIONS_BEFORE = desktopScreenshot(
  "/changes/notifications-before.png",
  "Saved /before notifications page with the September 5 notification's Open link hovered and underlined."
);

const NOTIFICATIONS_AFTER = desktopScreenshot(
  "/changes/notifications-after.png",
  "Saved /after notifications page with the September 5 notification's Open button hovered and showing its light green background."
);

/* The baselines with the sidebar scrolled 14px so the after page's top fade
   shows over WORKSPACE, the logo link keyboard-focused, the collapse button
   hovered, and the Team and Discover links hovered with their tooltips open.
   The after page also hovers the Pipeline group header. */
const SIDEBAR_STATES_BEFORE = desktopScreenshot(
  "/changes/sidebar-states-before.png",
  "Saved /before notifications page with the sidebar scrolled slightly, the logo link focused, the sidebar collapse button hovered, and the Team and Discover links hovered with their tooltips open."
);

const SIDEBAR_STATES_AFTER = desktopScreenshot(
  "/changes/sidebar-states-after.png",
  "Saved /after notifications page with the sidebar scrolled slightly so WORKSPACE fades at the top edge, the logo link focused, the sidebar collapse button and Pipeline group header hovered, and the Team and Discover links hovered with their tooltips open."
);

/* The pages with the sidebar collapsed to icons, the collapse button hovered
   and the Overview link keyboard-focused, which also opens its tooltip. */
const COLLAPSED_BEFORE = desktopScreenshot(
  "/changes/collapsed-before.png",
  "Saved /before notifications page with the sidebar collapsed to icons, the collapse button hovered, and the Overview link focused with its tooltip open."
);

const COLLAPSED_AFTER = desktopScreenshot(
  "/changes/collapsed-after.png",
  "Saved /after notifications page with the sidebar collapsed to icons, the collapse button hovered, and the Overview link focused with its tooltip open."
);

/* The pages at 625px wide, where /before shows its small-screen notice. */
const MOBILE_BEFORE: Screenshot = {
  src: "/changes/mobile-before.png",
  alt: "Saved /before page at 625px wide, showing the notice that the demo needs a bigger screen.",
  width: 1250,
  height: 1922,
};

const MOBILE_AFTER: Screenshot = {
  src: "/changes/mobile-after.png",
  alt: "Saved /after notifications page at 625px wide, with the sidebar hidden behind a menu button and the notification cards reflowed to fit.",
  width: 1250,
  height: 1922,
};

/* Alignment guides drawn over a screenshot: vertical lines at x and horizontal
   lines at y. */
export type AlignmentLines = {
  vertical: readonly number[];
  horizontal: readonly number[];
};

export type Change = {
  x: number;
  y: number;
  title: string;
  description: string;
  // The marker's place on the after screenshot, when the change sits
  // somewhere else there.
  after?: { x: number; y: number };
};

/* Each group pairs a before and an after screenshot with the changes marked
   on them. Marker numbers continue across groups in array order. */
export type ChangeGroupData = {
  title: string;
  screenshots: { before: Screenshot; after: Screenshot };
  changes: readonly Change[];
  lines?: { before?: AlignmentLines; after?: AlignmentLines };
};

export const CHANGE_GROUPS: readonly ChangeGroupData[] = [
  {
    title: "Notifications",
    screenshots: { before: NOTIFICATIONS_BEFORE, after: NOTIFICATIONS_AFTER },
    changes: [
      {
        x: 31.3,
        y: 30.5,
        title: "Move date headings outside notification cards",
        description:
          "Date headings outside cards are easier to scan because they do not read as part of the notification list inside each card.",
      },
      {
        x: 97.2,
        y: 37.1,
        title: "Remove dates from notification cards",
        description:
          "The heading above each card already names the date, so repeating it beside each notification is redundant.",
      },
      {
        x: 45.2,
        y: 54.6,
        title: "Tint unread notifications",
        description:
          "A tinted background makes unread notifications stand out when people scan long notification lists.",
      },
      {
        x: 97,
        y: 57,
        title: "Make Open a rounded button",
        description:
          "A rounded button with a hover background reads as an action and gives a larger target than an underlined link.",
      },
      {
        x: 97,
        y: 11.9,
        title: 'Rename "Mark all read" to "Mark all as read"',
        description:
          '"Mark all as read" is the common phrasing and reads as a complete action.',
      },
    ],
  },
  {
    title: "Alignment",
    screenshots: { before: BEFORE_BASELINE, after: AFTER_BASELINE },
    lines: {
      // Measured on the 1440x961 before baseline: the sidebar labels' and
      // icons' leading edge (20px), the logo ring's leading edge (23.5px), the
      // toggle icon's center (237px) and the group chevrons' center (251px),
      // then the top header's center (28px) and the sidebar header's toggle
      // center (60.5px).
      before: {
        vertical: [1.389, 1.632, 16.458, 17.431],
        horizontal: [2.914, 6.296],
      },
      // Measured on the 1440x961 after baseline: the shared leading edge
      // (20px) and trailing icon center (251px), then the shared top bar
      // center (32px).
      after: {
        vertical: [1.389, 17.431],
        horizontal: [3.33],
      },
    },
    changes: [
      {
        x: 1.5,
        y: 5.5,
        title: "Remove the logo circle",
        description:
          "Keeping just the logo text makes it easier to visually align the sidebar header with the page header.",
      },
      {
        x: 11.5,
        y: 3.5,
        title: "Align sidebar header with page header",
        description:
          "Placing the sidebar header and page header on one continuous center line makes the page design more consistent.",
      },
      {
        x: 17.5,
        y: 12.1,
        title: "Align trailing sidebar icons",
        description:
          "Placing the collapse button and trailing sidebar icons on one center line makes the sidebar design more consistent.",
      },
      {
        x: 17.5,
        y: 81,
        title: "Move QR button left of Presence chevron",
        description:
          "With the QR button first, the Presence chevron icon stays on the shared trailing-icon center line like the other trailing sidebar icons.",
      },
    ],
  },
  {
    title: "States",
    screenshots: {
      before: SIDEBAR_STATES_BEFORE,
      after: SIDEBAR_STATES_AFTER,
    },
    changes: [
      {
        x: 1.5,
        y: 2.2,
        title: "Use one green focus ring everywhere",
        description:
          "One bright ring on every item reached with Tab makes keyboard focus easy to follow, where faint rings and browser defaults are easy to miss.",
      },
      {
        x: 18,
        y: 4,
        title: "Match the collapse hover to sidebar items",
        description:
          "Giving the collapse button the sidebar items' hover background keeps its icon visible on hover and makes it consistent with the other sidebar items.",
      },
      {
        x: 12,
        y: 10,
        after: { x: 12, y: 8 },
        title: "Fade the sidebar's top edge on scroll",
        description:
          "The fade hints that more items sit above and lets them slip under the header instead of being cut off at a hard edge.",
      },
      {
        x: 11.1,
        y: 26,
        after: { x: 11.1, y: 22.9 },
        title: "Remove dead zones between sidebar items",
        description:
          "Extending each item's hit area into the gaps keeps the pointer on an item as it moves down the list, so the hover highlight doesn't flicker.",
      },
      {
        x: 6.2,
        y: 42,
        after: { x: 6.2, y: 39.4 },
        title: "Dim the sidebar group headers",
        description:
          "Dimming the headers a little leads the eye to the sidebar items first, which improves the visual hierarchy.",
      },
      {
        x: 15.4,
        y: 42,
        after: { x: 15.4, y: 39.4 },
        title: "Give the sidebar group headers a hover background",
        description:
          "A hover background shows that the sidebar group headers are clickable, like the sidebar items.",
      },
      {
        x: 18.8,
        y: 23.3,
        after: { x: 18.8, y: 21.1 },
        title: "Use a light tooltip without an arrow",
        description:
          "A light tooltip has a neutral style that can be reused across all tooltips in the app without ever clashing with the brand green.",
      },
      {
        x: 18.8,
        y: 45.5,
        after: { x: 18.8, y: 43.7 },
        title: "Show tooltips instantly across groups",
        description:
          "Once one tooltip is open, showing the next one instantly lets people move through the sidebar without waiting again when they cross into another group.",
      },
    ],
  },
  {
    title: "Collapsed",
    screenshots: { before: COLLAPSED_BEFORE, after: COLLAPSED_AFTER },
    changes: [
      {
        x: 4,
        y: 4,
        title: "Make all collapsed sidebar items the same size",
        description:
          "Giving the collapse button the same size as the other sidebar items keeps the collapsed sidebar's icon buttons consistent.",
      },
      {
        x: 4,
        y: 10,
        title: "Prevent hidden group headers from getting focus",
        description:
          "Keeping hidden group headers out of the tab order makes keyboard focus land only on items that are visible in the collapsed sidebar.",
      },
      {
        x: 4,
        y: 22,
        title: "Center the collapsed sidebar icons",
        description:
          "Centering the icons in their buttons lines them up with the collapse button and avatar, so the collapsed sidebar reads as one aligned column.",
      },
    ],
  },
  {
    title: "Mobile",
    screenshots: { before: MOBILE_BEFORE, after: MOBILE_AFTER },
    changes: [
      {
        x: 50.4,
        y: 30.6,
        title: "Make the page mobile responsive",
        description:
          "A sliding sheet sidebar and reflowing cards let people use the page on mobile devices instead of being blocked by a small-screen notice.",
      },
    ],
  },
];

// Coordinates locate marker centers and alignment lines as percentages of the
// group's screenshot.
for (const group of CHANGE_GROUPS) {
  const coordinates = [
    ...group.changes.flatMap((change) => [
      change.x,
      change.y,
      ...(change.after ? [change.after.x, change.after.y] : []),
    ]),
    ...[group.lines?.before, group.lines?.after].flatMap((lines) => [
      ...(lines?.vertical ?? []),
      ...(lines?.horizontal ?? []),
    ]),
  ];
  for (const coordinate of coordinates) {
    if (!Number.isFinite(coordinate) || coordinate < 0 || coordinate > 100) {
      throw new RangeError(
        "Change marker and line coordinates must be percentages between 0 and 100."
      );
    }
  }
}
