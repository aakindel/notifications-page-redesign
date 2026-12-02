"use client";

import { useId } from "react";
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { ConditionalRender } from "@/components/conditional-render";
import { type NavLink } from "./navigation";

// Matches the reference's sidebar tooltip, including its arrow path.
// Mounting it inside the shell root gives it Verifran's font and tokens.
const NavItemTooltip = ({
  portalContainer,
  children,
}: {
  portalContainer: HTMLElement | null;
  children: string;
}) => {
  return (
    <TooltipPrimitive.Portal container={portalContainer}>
      <TooltipPrimitive.Positioner
        side="right"
        sideOffset={8}
        className="isolate z-50"
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          className="rounded-button bg-primary text-primary-foreground shadow-pop data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 relative z-50 w-fit max-w-xs origin-(--transform-origin) px-2 py-1 text-xs"
        >
          {children}
          <TooltipPrimitive.Arrow className="text-primary absolute size-4 data-[side=bottom]:-top-2 data-[side=bottom]:rotate-180 data-[side=left]:-right-2 data-[side=left]:-rotate-90 data-[side=right]:-left-2 data-[side=right]:rotate-90 data-[side=top]:-bottom-2">
            <svg
              viewBox="0 0 16 16"
              className="size-4"
              aria-hidden="true"
              focusable="false"
            >
              <path
                d="M3 0 H13 V8 L9.05 14.35 Q8 15.55 6.95 14.35 L3 8 Z"
                fill="currentColor"
              />
            </svg>
          </TooltipPrimitive.Arrow>
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
};

// In v4, hover: outranks data-active:, so the data-active:hover: classes keep
// the live active colors under the pointer. focus-visible:ring-offset-0 clears
// the 1px offset that the project's reset gives every focused link. The
// link's hit area grows 2px up and down to cover the menu's 4px gap, so the
// pointer never drops out of hover between items. It has no overflow-hidden,
// which would clip that area.
export const NavItem = ({
  link: { label, description, icon: Icon },
  active,
  collapsed,
  portalContainer,
}: {
  link: NavLink;
  active: boolean;
  collapsed: boolean;
  portalContainer: HTMLElement | null;
}) => {
  const descriptionId = useId();

  return (
    <li
      data-slot="sidebar-menu-item"
      data-sidebar="menu-item"
      className="group/menu-item relative"
    >
      {/* The reference keeps the tooltip open under the pointer. */}
      <Tooltip disableHoverablePopup={false}>
        <TooltipTrigger
          render={
            <a
              href="#"
              aria-label={label}
              aria-describedby={descriptionId}
              aria-current={active ? "page" : undefined}
              data-slot="sidebar-menu-button"
              data-sidebar="menu-button"
              data-size="default"
              data-active={active ? "" : undefined}
              className="peer/menu-button group/menu-button h-control rounded-control text-sidebar-foreground/70 ring-sidebar-ring hover:bg-sidebar-accent/40 hover:text-sidebar-foreground active:bg-sidebar-accent active:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground data-active:hover:bg-sidebar-accent data-active:hover:text-sidebar-accent-foreground data-[active=true]:text-sidebar-accent-foreground data-[active=true]:[&_svg]:text-sidebar-accent-foreground [&_svg]:size-icon-sm hit-area-y-0.5 relative flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm outline-2 outline-offset-2 outline-transparent transition-[width,height,padding] group-has-data-[sidebar=menu-action]/menu-item:pr-8 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-2! group-data-[collapsible=icon]:px-0! focus-visible:ring-2 focus-visible:ring-offset-0 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-active:font-medium data-[active=true]:bg-transparent [&_svg]:shrink-0 [&>span:last-child]:truncate"
            />
          }
        >
          {/* The reference paints the active background twice: on the link
              and here. */}
          <ConditionalRender condition={active}>
            <span
              className="bg-sidebar-accent absolute inset-0 rounded-md"
              aria-hidden="true"
            />
          </ConditionalRender>
          <span className="relative z-10 flex min-w-0 flex-1 items-center gap-3 group-data-[collapsible=icon]:gap-0">
            <Icon size={18} strokeWidth={1.75} />
            <span className="truncate group-data-[collapsible=icon]:hidden">
              {label}
            </span>
          </span>
        </TooltipTrigger>
        <NavItemTooltip portalContainer={portalContainer}>
          {collapsed ? label : description}
        </NavItemTooltip>
      </Tooltip>
      <span id={descriptionId} hidden>
        {description}
      </span>
    </li>
  );
};
