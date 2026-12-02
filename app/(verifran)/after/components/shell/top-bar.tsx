"use client";

import React, { useEffect, useState } from "react";
import { PanelLeft, Search, X } from "lucide-react";
import { cn } from "@/utils";
import { useIsMobile } from "@/hooks/use-is-mobile";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { shellButtonBase } from "./shell-button";
import { SidebarPanel } from "./sidebar-panel";

/* Below md the sidebar moves into a left sheet, 
   opened from a button at the bar's start. */
const MobileSidebar = ({
  closedGroups,
  toggleGroup,
  portalContainer,
}: {
  closedGroups: string[];
  toggleGroup: (title: string) => void;
  portalContainer: HTMLElement | null;
}) => {
  const [open, setOpen] = useState(false);
  const { isMobile } = useIsMobile();

  // Widening past md hides the popup but not its modal backdrop, which
  // would keep blocking the desktop page, so close the sheet instead.
  useEffect(() => {
    if (!isMobile) setOpen(false);
  }, [isMobile]);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <button
            type="button"
            className={cn(
              shellButtonBase,
              "rounded-control text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-offset-background size-9 justify-center border-transparent p-0 focus-visible:ring-offset-1 md:hidden"
            )}
          />
        }
      >
        <PanelLeft />
        <span className="sr-only">Open navigation</span>
      </SheetTrigger>
      <SheetContent
        side="left"
        showCloseButton={false}
        portalContainer={portalContainer}
        className="bg-sidebar text-sidebar-foreground border-sidebar-border w-(--sidebar-width) max-w-[85vw] gap-0 p-0 md:hidden"
        style={{ "--sidebar-width": "17.5rem" } as React.CSSProperties}
        // A link choice closes the sheet, as on a phone it covers the page.
        onClick={(event) => {
          if (
            (event.target as HTMLElement).closest("[data-sidebar=menu-button]")
          ) {
            setOpen(false);
          }
        }}
      >
        <SheetTitle className="sr-only">Navigation</SheetTitle>
        <SidebarPanel
          collapsed={false}
          closedGroups={closedGroups}
          toggleGroup={toggleGroup}
          portalContainer={portalContainer}
          headerAction={
            <SheetClose
              render={
                <button
                  type="button"
                  className={cn(
                    shellButtonBase,
                    "rounded-control text-sidebar-foreground/60 hover:bg-sidebar-accent/40 hover:text-sidebar-foreground size-9 justify-center border-transparent p-0"
                  )}
                />
              }
            >
              <X />
              <span className="sr-only">Close navigation</span>
            </SheetClose>
          }
        />
      </SheetContent>
    </Sheet>
  );
};

const SupportButton = () => {
  return (
    <button
      type="button"
      data-slot="button"
      aria-label="Open live support chat"
      className={cn(
        shellButtonBase,
        "h-control-sm rounded-control border-tone-blue/20 bg-tone-blue-soft text-tone-blue hover:text-tone-blue focus-visible:ring-offset-background w-9 justify-center gap-1.5 px-0 text-sm font-semibold hover:bg-[rgb(from_var(--tone-blue-soft)_r_g_b/0.7)] focus-visible:ring-offset-1 min-[351px]:w-auto min-[351px]:px-3.5"
      )}
    >
      <span aria-hidden="true">💬</span>
      {/* Icon only at 350px and narrower, a 36px square. */}
      <span className="hidden min-[351px]:inline">Support</span>
    </button>
  );
};

const SearchField = () => {
  return (
    <form
      className="relative hidden lg:block"
      onSubmit={(event) => event.preventDefault()}
    >
      <Search
        className="size-icon-sm text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
        aria-hidden="true"
      />
      <input
        data-slot="input"
        type="search"
        placeholder="Search franchisees…"
        aria-label="Search franchisees…"
        className="h-control-sm rounded-control border-input bg-muted text-foreground shadow-well placeholder:text-muted-foreground not-focus-visible:hover:border-border-strong focus-visible:border-ring focus-visible:bg-card focus-visible:shadow-focus aria-invalid:border-destructive aria-invalid:ring-destructive/30 flex w-72 min-w-0 border px-3 py-2 pl-9 text-base outline-2 outline-offset-2 outline-transparent transition-colors focus-visible:ring-2 focus-visible:ring-[rgb(from_var(--ring)_r_g_b/0.4)] disabled:pointer-events-none disabled:opacity-50 aria-invalid:ring-2 sm:text-sm"
      />
    </form>
  );
};

const UserAvatar = () => {
  return (
    <div className="bg-secondary text-secondary-foreground flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
      FI
    </div>
  );
};

/* The top bar keeps its desktop height, Support button and avatar at every
   width; below md the mobile sidebar's button joins it at the start. */
export const TopBar = ({
  closedGroups,
  toggleGroup,
  portalContainer,
}: {
  closedGroups: string[];
  toggleGroup: (title: string) => void;
  portalContainer: HTMLElement | null;
}) => {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 px-5 pt-2 md:justify-end md:px-6">
      <MobileSidebar
        closedGroups={closedGroups}
        toggleGroup={toggleGroup}
        portalContainer={portalContainer}
      />
      <div className="flex items-center gap-3">
        <SupportButton />
        <SearchField />
        <UserAvatar />
      </div>
    </header>
  );
};
