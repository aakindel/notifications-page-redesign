"use client";

import React from "react";
import Image from "next/image";
import { ChevronDown, ChevronsUpDown, QrCode, Search } from "lucide-react";
import { cn } from "@/utils";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConditionalRender } from "@/components/conditional-render";
// The live logo without its ring, cropped to the artwork, so the V's left edge
// starts the sidebar's 20px column. Shown at the live logo's scale (43/247).
import logo from "../../../assets/verifran-wordmark-darkbg.webp";
import { NavItem } from "./nav-item";
import { ACTIVE_LINK_LABEL, navigation, type NavGroup } from "./navigation";
import { shellButtonBase } from "./shell-button";

// Alignment in this after copy: trailing icons (toggle, group chevrons,
// account chevrons) center at 251px, 12px plus half a 16px icon in from the
// sidebar's 279px inner edge. Logo, group labels, nav icons and the avatar
// start at 20px. The sidebar header is 64px tall so its row centers at 32px,
// the same as the top header's controls. The 36px toggle keeps its icon on
// that 251px center with 10px of header padding instead of 12px.

const SidebarHeader = ({ action }: { action: React.ReactNode }) => {
  return (
    <div
      data-slot="sidebar-header"
      data-sidebar="header"
      className="flex h-16 shrink-0 flex-row items-center justify-between gap-1 pr-2.5 pl-5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
    >
      {/* flex drops the line box that left space under the logo and pushed
          it 3px above the toggle's center. */}
      <div className="flex group-data-[collapsible=icon]:hidden">
        <a
          href="#"
          className="focus-visible:ring-sidebar-ring focus-visible:ring-offset-sidebar inline-flex shrink-0 items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-3"
          aria-label="Verifran home"
        >
          <Image
            src={logo}
            alt="Verifran"
            width={86}
            height={20}
            className="shrink-0"
            style={{ height: 19.5, width: "auto" }}
            unoptimized
          />
        </a>
      </div>
      {action}
    </div>
  );
};

// Group labels sit a step dimmer than the links' 70% text, like Notion's
// section headers, with the links' radius at 32px tall. The collapsed sidebar
// fades the label out, so inert keeps it out of the tab order and the
// accessibility tree too, and -mt-9 pulls it 4px past its own height, as the
// 28px label's -mt-8 did, so the icon rail doesn't move. Its hit area reaches
// 2px into the 4px gap below to meet the first link's; the space above,
// between groups, stays dead.
const SidebarGroupLabel = ({
  title,
  open,
  collapsed,
  onToggle,
}: {
  title: string;
  open: boolean;
  collapsed: boolean;
  onToggle: () => void;
}) => {
  return (
    <button
      type="button"
      aria-expanded={open}
      inert={collapsed}
      data-slot="sidebar-group-label"
      data-sidebar="group-label"
      className="text-2xs tracking-eyebrow text-sidebar-foreground/50 ring-sidebar-ring duration-normal hover:bg-sidebar-accent/40 hover:text-sidebar-foreground/50 focus-visible:text-sidebar-foreground/50 hit-area-b-0.5 rounded-control flex h-8 w-full shrink-0 items-center justify-between px-3 font-semibold uppercase outline-2 outline-offset-2 outline-transparent transition-[margin,opacity] ease-linear group-data-[collapsible=icon]:-mt-9 group-data-[collapsible=icon]:opacity-0 focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0"
      onClick={onToggle}
    >
      <span>{title}</span>
      <ChevronDown
        className={cn(
          "duration-normal size-3.5 shrink-0 transition-transform",
          !open && "-rotate-90"
        )}
      />
    </button>
  );
};

// Sits left of the Presence chevron. Its hit area reaches 4px past each edge,
// to 28px.
const QrAction = () => {
  return (
    <button
      type="button"
      data-sidebar="group-action"
      aria-label="Show brand profile QR"
      title="Show brand profile QR"
      className="text-sidebar-foreground ring-sidebar-ring hover:bg-sidebar-accent hover:text-sidebar-accent-foreground absolute top-3 right-10 flex aspect-square w-5 items-center justify-center rounded-sm p-0 outline-2 outline-offset-2 outline-transparent transition-transform group-data-[collapsible=icon]:hidden after:absolute after:-inset-1 focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0"
    >
      <QrCode />
    </button>
  );
};

const SidebarGroup = ({
  group,
  open,
  collapsed,
  onToggle,
  portalContainer,
}: {
  group: NavGroup;
  open: boolean;
  collapsed: boolean;
  onToggle: () => void;
  portalContainer: HTMLElement | null;
}) => {
  return (
    <div
      data-slot="sidebar-group"
      data-sidebar="group"
      className="relative flex w-full min-w-0 flex-col gap-1 px-2 py-1.5 group-data-[collapsible=icon]:gap-0"
    >
      <SidebarGroupLabel
        title={group.title}
        open={open}
        collapsed={collapsed}
        onToggle={onToggle}
      />
      <ConditionalRender condition={!!group.hasQrAction}>
        <QrAction />
      </ConditionalRender>
      {/* The collapsed sidebar shows every group's icons. */}
      <ConditionalRender condition={open || collapsed}>
        <div
          data-slot="sidebar-group-content"
          data-sidebar="group-content"
          className="w-full text-sm group-data-[collapsible=icon]:block!"
        >
          <ul
            data-slot="sidebar-menu"
            data-sidebar="menu"
            className="flex w-full min-w-0 flex-col gap-1"
          >
            {group.links.map((link) => (
              <NavItem
                key={link.label}
                link={link}
                active={link.label === ACTIVE_LINK_LABEL}
                collapsed={collapsed}
                portalContainer={portalContainer}
              />
            ))}
          </ul>
        </div>
      </ConditionalRender>
    </div>
  );
};

const JumpToButton = () => {
  return (
    <button
      type="button"
      data-slot="button"
      className={cn(
        shellButtonBase,
        "rounded-card border-sidebar-border bg-sidebar-accent/60 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground h-auto w-full justify-start gap-2 px-3 py-2 text-left text-xs font-medium"
      )}
    >
      <Search className="size-3.5 shrink-0" />
      <span className="flex-1">Jump to…</span>
      <kbd className="border-sidebar-border text-2xs text-sidebar-foreground/60 rounded-xs border px-1 py-0.5">
        ⌘K
      </kbd>
    </button>
  );
};

const AccountButton = () => {
  return (
    <button
      type="button"
      aria-label="Account menu"
      className="hover:bg-sidebar-accent/40 focus-visible:ring-sidebar-ring flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-2 outline-offset-2 outline-transparent transition-colors group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0 focus-visible:ring-2"
    >
      <span className="flex shrink-0">
        <div className="bg-secondary text-2xs text-secondary-foreground flex size-8 shrink-0 items-center justify-center rounded-full font-semibold">
          FI
        </div>
      </span>
      <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
        <p className="text-sidebar-foreground truncate text-sm font-medium">
          Frank Isor
        </p>
        <p
          className="text-sidebar-foreground/55 truncate text-xs"
          title="Maple & Main Coffee"
        >
          Maple &amp; Main Coffee
        </p>
      </div>
      <ChevronsUpDown className="text-sidebar-foreground/45 size-4 shrink-0 group-data-[collapsible=icon]:hidden" />
    </button>
  );
};

const SidebarFooter = () => {
  return (
    <div
      data-slot="sidebar-footer"
      data-sidebar="footer"
      className="flex flex-col gap-3 p-2 px-3 pb-4"
    >
      {/* Jump to shows only from 2xl up, and never while collapsed. */}
      <div className="hidden group-data-[collapsible=icon]:hidden! 2xl:block">
        <JumpToButton />
      </div>
      <div className="bg-sidebar-border h-px group-data-[collapsible=icon]:hidden" />
      <AccountButton />
    </div>
  );
};

/* The sidebar's header, nav and footer. The desktop sidebar and the mobile
   sheet both render it; collapsing only applies on desktop, where the
   group-data-[collapsible=icon] classes find the sidebar's group. */
export const SidebarPanel = ({
  collapsed,
  closedGroups,
  toggleGroup,
  portalContainer,
  headerAction,
}: {
  collapsed: boolean;
  closedGroups: string[];
  toggleGroup: (title: string) => void;
  portalContainer: HTMLElement | null;
  headerAction: React.ReactNode;
}) => {
  return (
    <div
      data-sidebar="sidebar"
      data-slot="sidebar-inner"
      className="bg-sidebar flex size-full flex-col"
    >
      <SidebarHeader action={headerAction} />
      {/* The top edge fades out once the nav scrolls, growing on Linear's
          eased curve, so items slide under the header instead of being cut
          off. */}
      <nav
        data-slot="sidebar-content"
        data-sidebar="content"
        className="no-scrollbar sidebar-scroll-fade flex min-h-0 flex-1 flex-col gap-0 overflow-auto pt-1 group-data-[collapsible=icon]:overflow-hidden"
      >
        {/* Tooltips open after 700ms, or at once when collapsed. One provider
            spans every group, so once a tooltip is open, moving to a link in
            another group shows its tooltip instantly too; the reference
            resets the delay per group. */}
        <TooltipProvider
          delay={collapsed ? 0 : 700}
          closeDelay={0}
          timeout={400}
        >
          {navigation.map((group) => (
            <SidebarGroup
              key={group.title}
              group={group}
              open={!closedGroups.includes(group.title)}
              collapsed={collapsed}
              onToggle={() => toggleGroup(group.title)}
              portalContainer={portalContainer}
            />
          ))}
        </TooltipProvider>
      </nav>
      <SidebarFooter />
    </div>
  );
};
