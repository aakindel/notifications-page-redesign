"use client";

/* The first Tab stop, shown only while focused, jumps past the sidebar's 25
   stops to the element with the target id. It focuses that element itself,
   so the address bar gains no hash. */
export const SkipLink = ({ targetId }: { targetId: string }) => {
  return (
    <a
      href={`#${targetId}`}
      className="bg-card text-foreground shadow-pop rounded-control ring-sidebar-ring ring-offset-background sr-only z-50 text-sm font-semibold outline-none focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:px-3 focus-visible:py-2 focus-visible:ring-2 focus-visible:ring-offset-1"
      onClick={(event) => {
        event.preventDefault();
        document.getElementById(targetId)?.focus();
      }}
    >
      Skip to content
    </a>
  );
};
