"use client";

import React, { useState } from "react";
import { PanelLeft } from "lucide-react";
import { cn } from "@/utils";
import { shellButtonBase } from "./shell-button";
import { SidebarPanel } from "./sidebar-panel";
import { SmallScreenNotice } from "./small-screen-notice";
import { TopBar } from "./top-bar";

const CollapseButton = ({ onToggle }: { onToggle: () => void }) => {
  return (
    <button
      type="button"
      data-slot="sidebar-trigger"
      data-sidebar="trigger"
      className={cn(
        shellButtonBase,
        "group-data-[collapsible=icon]:size-control-lg rounded-control text-sidebar-foreground/60 hover:bg-sidebar-accent/40 hover:text-sidebar-foreground size-9 justify-center gap-2 border-transparent p-0 text-sm font-semibold"
      )}
      onClick={onToggle}
    >
      <PanelLeft />
      <span className="sr-only">Toggle Sidebar</span>
    </button>
  );
};

/* The after page's copy of the live Verifran shell: a collapsible desktop
   sidebar and the top bar. */
export const VerifranShell = ({ children }: { children: React.ReactNode }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);

  function toggleGroup(title: string) {
    setClosedGroups((current) =>
      current.includes(title)
        ? current.filter((group) => group !== title)
        : [...current, title]
    );
  }

  return (
    <div className="verifran-root" ref={setRoot}>
      <SmallScreenNotice />
      <div
        data-slot="sidebar-wrapper"
        className="group/sidebar-wrapper hidden min-h-svh w-full min-[1180px]:flex"
        style={
          {
            "--sidebar-width": "17.5rem",
            "--sidebar-width-icon": "4.5rem",
          } as React.CSSProperties
        }
      >
        <div
          data-slot="sidebar"
          data-state={collapsed ? "collapsed" : "expanded"}
          data-collapsible={collapsed ? "icon" : ""}
          data-variant="sidebar"
          data-side="left"
          className="group peer text-sidebar-foreground hidden md:block"
        >
          <div
            data-slot="sidebar-gap"
            className="duration-normal relative w-(--sidebar-width) bg-transparent transition-[width] ease-linear group-data-[collapsible=icon]:w-(--sidebar-width-icon)"
          />
          <aside
            aria-label="Main navigation"
            data-slot="sidebar-container"
            data-side="left"
            className="duration-normal group-data-[side=left]:border-border fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) transition-[left,right,width] ease-linear group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r data-[side=left]:left-0 md:flex"
          >
            <SidebarPanel
              collapsed={collapsed}
              closedGroups={closedGroups}
              toggleGroup={toggleGroup}
              portalContainer={root}
              headerAction={
                <CollapseButton
                  onToggle={() => setCollapsed((current) => !current)}
                />
              }
            />
          </aside>
        </div>
        <main
          data-slot="sidebar-inset"
          className="bg-background relative flex w-full min-w-0 flex-1 flex-col"
        >
          <div className="flex min-w-0 flex-1 items-start">
            <div className="flex min-w-0 flex-1 flex-col self-stretch">
              <TopBar />
              <div className="min-w-0 flex-1">{children}</div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};
