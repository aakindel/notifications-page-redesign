"use client";

import {
  useId,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import Image from "next/image";
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import {
  Bell,
  ChevronDown,
  ChevronsUpDown,
  Dna,
  Inbox,
  Kanban,
  LayoutDashboard,
  Link2,
  Mail,
  MailQuestionMark,
  PanelLeft,
  PlugZap,
  QrCode,
  ScanLine,
  Search,
  Send,
  Store,
  UserCheck,
  Users,
  UsersRound,
} from "lucide-react";
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ConditionalRender } from "@/components/conditional-render";
import logo from "../../assets/verifran-logo-darkbg.webp";
import { SmallScreenNotice } from "./small-screen-notice";

// Classes and data-slot attributes copy the live Verifran shell. Alpha colors
// use rgb(from ...) where Tailwind's /N modifier, which mixes in oklab, lands
// 1/255 off the live page's colors. The live page's Tailwind v3 outline-none
// is a 2px transparent outline, which v4 spells outline-2 outline-offset-2
// outline-transparent. Each button sets its own radius, gap, alignment and
// type, which the live page's cn() merges over its button base.
const buttonBase =
  "inline-flex shrink-0 items-center border whitespace-nowrap outline-2 outline-offset-2 outline-transparent transition-[color,background-color,border-color,transform] duration-fast ease-standard select-none focus-visible:ring-2 focus-visible:ring-[rgb(from_var(--ring)_r_g_b/0.5)] focus-visible:ring-offset-1 focus-visible:ring-offset-background active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive motion-reduce:active:scale-100 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-icon-sm";
// The live logo and back links keep the browser's focus ring.
const browserFocus =
  "focus-visible:outline-offset-1 focus-visible:[box-shadow:none] focus-visible:[outline:auto_1px_-webkit-focus-ring-color]";

// Freeze the reference geometry; the installed Lucide version moved its badge.
function ReferenceContactRound({
  size,
  strokeWidth,
}: {
  size: number;
  strokeWidth: number;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 2v2" />
      <path d="M17.915 22a6 6 0 0 0-12 0" />
      <path d="M8 2v2" />
      <circle cx="12" cy="12" r="4" />
      <rect x="3" y="4" width="18" height="18" rx="2" />
    </svg>
  );
}

const navigation = [
  {
    title: "Workspace",
    links: [
      {
        label: "Overview",
        icon: LayoutDashboard,
        description:
          "Your starting page. What needs your attention and how your brand is doing.",
      },
      {
        label: "Franchise DNA",
        icon: Dna,
        description:
          "A short conversation that teaches Verifran about your brand, so we can match you with the right people. You do it once.",
      },
      {
        label: "Team",
        icon: UsersRound,
        description: "Invite colleagues to work in this account with you.",
      },
      {
        label: "Notifications",
        icon: Bell,
        description:
          "Everything Verifran has told you, kept in one place so you can look back.",
      },
      {
        label: "Current franchisees",
        icon: ReferenceContactRound,
        description: "People who already run one of your locations.",
      },
      {
        label: "Integrations",
        icon: PlugZap,
        description:
          "Connect your own CRM, then send a franchisee's details to it when you choose.",
      },
    ],
  },
  {
    title: "Pipeline",
    links: [
      {
        label: "Discover",
        icon: Users,
        description:
          "Search people looking to buy a franchise and see how well each one fits your brand.",
      },
      {
        label: "Scan a franchisee",
        icon: ScanLine,
        description:
          "Scan a franchisee's QR code to open the information in your plan.",
      },
      {
        label: "My Franchisees",
        icon: UserCheck,
        description:
          "The people you have unlocked, invited, or been sent by brokers.",
      },
      {
        label: "Flagged for you",
        icon: Inbox,
        description: "Franchisees a teammate asked you to look at.",
      },
      {
        label: "Enquiries",
        icon: MailQuestionMark,
        description:
          "People who asked to hear from you without taking the full assessment. They have no score.",
      },
      {
        label: "Introductions",
        icon: Send,
        description: "People brokers have sent to your brand.",
      },
      {
        label: "Email",
        icon: Mail,
        description: "Send an email to your own franchisees, as your brand.",
      },
      {
        label: "Pipeline",
        icon: Kanban,
        description:
          "Follow each person from first contact to signing, stage by stage.",
      },
    ],
  },
  {
    title: "Presence",
    hasQrAction: true,
    links: [
      {
        label: "Link & widget",
        icon: Link2,
        description:
          "A link to share and a button for your website, so interested people can start with you.",
      },
      {
        label: "Brand profile",
        icon: Store,
        description: "The public page about your brand that candidates see.",
      },
    ],
  },
];

// Matches the reference's sidebar tooltip, including its arrow path.
// In v4, hover: outranks data-active:, so the data-active:hover: classes keep
// the live active colors under the pointer. focus-visible:ring-offset-0 clears
// the 1px offset that the project's reset gives every focused link.
function NavItem({
  label,
  description,
  icon: Icon,
  active,
  collapsed,
  portalContainer,
}: {
  label: string;
  description: string;
  icon: ComponentType<{ size: number; strokeWidth: number }>;
  active: boolean;
  collapsed: boolean;
  portalContainer: HTMLElement | null;
}) {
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
              className="peer/menu-button group/menu-button h-control rounded-control text-sidebar-foreground/70 ring-sidebar-ring hover:bg-sidebar-accent/40 hover:text-sidebar-foreground active:bg-sidebar-accent active:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground data-active:hover:bg-sidebar-accent data-active:hover:text-sidebar-accent-foreground data-[active=true]:text-sidebar-accent-foreground data-[active=true]:[&_svg]:text-sidebar-accent-foreground [&_svg]:size-icon-sm relative flex w-full items-center gap-2 overflow-hidden px-3 py-1.5 text-left text-sm outline-2 outline-offset-2 outline-transparent transition-[width,height,padding] group-has-data-[sidebar=menu-action]/menu-item:pr-8 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-2! group-data-[collapsible=icon]:px-0! focus-visible:ring-2 focus-visible:ring-offset-0 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-active:font-medium data-[active=true]:bg-transparent [&_svg]:shrink-0 [&>span:last-child]:truncate"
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
        {/* Mounting inside the shell root gives the tooltip Verifran's font
            and tokens. */}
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
              {collapsed ? label : description}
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
      </Tooltip>
      <span id={descriptionId} hidden>
        {description}
      </span>
    </li>
  );
}

export function VerifranShell({ children }: { children: ReactNode }) {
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
          } as CSSProperties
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
            <div
              data-sidebar="sidebar"
              data-slot="sidebar-inner"
              className="bg-sidebar flex size-full flex-col"
            >
              <div
                data-slot="sidebar-header"
                data-sidebar="header"
                className="flex flex-row items-center justify-between gap-1 p-2 px-5 pt-9 pb-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:pt-6"
              >
                <div className="group-data-[collapsible=icon]:hidden">
                  <a
                    href="#"
                    className={`inline-flex shrink-0 items-center rounded-none outline-none ${browserFocus}`}
                    aria-label="Verifran home"
                  >
                    <Image
                      src={logo}
                      alt="Verifran"
                      width={112}
                      height={43}
                      className="shrink-0"
                      style={{ height: 43, width: "auto" }}
                      unoptimized
                    />
                  </a>
                </div>
                <button
                  type="button"
                  data-slot="sidebar-trigger"
                  data-sidebar="trigger"
                  className={`${buttonBase} size-control-lg rounded-control text-sidebar-foreground/60 hover:bg-muted hover:text-sidebar-foreground justify-center gap-2 border-transparent p-0 text-sm font-semibold`}
                  onClick={() => setCollapsed((current) => !current)}
                >
                  <PanelLeft />
                  <span className="sr-only">Toggle Sidebar</span>
                </button>
              </div>
              <nav
                data-slot="sidebar-content"
                data-sidebar="content"
                className="no-scrollbar flex min-h-0 flex-1 flex-col gap-0 overflow-auto pt-1 group-data-[collapsible=icon]:overflow-hidden"
              >
                {navigation.map((group) => {
                  const open = !closedGroups.includes(group.title);
                  return (
                    // The reference opens tooltips after 700ms, or at once
                    // when collapsed, and skips the delay only within one
                    // group.
                    <TooltipProvider
                      key={group.title}
                      delay={collapsed ? 0 : 700}
                      closeDelay={0}
                      timeout={400}
                    >
                      <div
                        data-slot="sidebar-group"
                        data-sidebar="group"
                        className="relative flex w-full min-w-0 flex-col px-2 py-1.5"
                      >
                        <button
                          type="button"
                          aria-expanded={open}
                          data-slot="sidebar-group-label"
                          data-sidebar="group-label"
                          className={`text-2xs tracking-eyebrow text-sidebar-foreground/70 ring-sidebar-ring duration-normal hover:text-sidebar-foreground/70 focus-visible:text-sidebar-foreground/70 flex h-7 w-full shrink-0 items-center justify-between rounded-sm px-3 font-semibold uppercase outline-2 outline-offset-2 outline-transparent transition-[margin,opacity] ease-linear group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0 focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0 ${group.hasQrAction ? "pr-8" : ""}`}
                          onClick={() => toggleGroup(group.title)}
                        >
                          <span>{group.title}</span>
                          <ChevronDown
                            className={`duration-normal size-3.5 shrink-0 transition-transform ${open ? "" : "-rotate-90"}`}
                          />
                        </button>
                        <ConditionalRender condition={!!group.hasQrAction}>
                          <button
                            type="button"
                            data-sidebar="group-action"
                            aria-label="Show brand profile QR"
                            title="Show brand profile QR"
                            className="text-sidebar-foreground ring-sidebar-ring hover:bg-sidebar-accent hover:text-sidebar-accent-foreground absolute top-3.5 right-3 flex aspect-square w-5 items-center justify-center rounded-sm p-0 outline-2 outline-offset-2 outline-transparent transition-transform group-data-[collapsible=icon]:hidden after:absolute after:-inset-2 focus-visible:ring-2 md:after:hidden [&>svg]:size-4 [&>svg]:shrink-0"
                          >
                            <QrCode />
                          </button>
                        </ConditionalRender>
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
                                  {...link}
                                  active={link.label === "Notifications"}
                                  collapsed={collapsed}
                                  portalContainer={root}
                                />
                              ))}
                            </ul>
                          </div>
                        </ConditionalRender>
                      </div>
                    </TooltipProvider>
                  );
                })}
              </nav>
              <div
                data-slot="sidebar-footer"
                data-sidebar="footer"
                className="flex flex-col gap-3 p-2 px-3 pb-4"
              >
                <div className="hidden group-data-[collapsible=icon]:hidden! 2xl:block">
                  <div className="space-y-2">
                    <button
                      type="button"
                      data-slot="button"
                      className={`${buttonBase} rounded-card border-sidebar-border bg-sidebar-accent/60 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground h-auto w-full justify-start gap-2 px-3 py-2 text-left text-xs font-medium`}
                    >
                      <Search className="size-3.5 shrink-0" />
                      <span className="flex-1">Jump to…</span>
                      <kbd className="border-sidebar-border text-2xs text-sidebar-foreground/60 rounded-xs border px-1 py-0.5">
                        ⌘K
                      </kbd>
                    </button>
                  </div>
                </div>
                <div className="bg-sidebar-border h-px group-data-[collapsible=icon]:hidden" />
                <button
                  type="button"
                  aria-label="Account menu"
                  className="hover:bg-sidebar-accent/40 focus-visible:ring-sidebar-ring flex w-full items-center gap-2.5 rounded-md px-1 py-1.5 text-left outline-2 outline-offset-2 outline-transparent transition-colors group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0 focus-visible:ring-2"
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
              </div>
            </div>
          </aside>
        </div>
        <main
          data-slot="sidebar-inset"
          className="bg-background relative flex w-full min-w-0 flex-1 flex-col"
        >
          <div className="flex min-w-0 flex-1 items-start">
            <div className="flex min-w-0 flex-1 flex-col self-stretch">
              <header className="border-border bg-card/80 sticky top-0 z-10 flex h-12 items-center gap-2 border-b px-3 backdrop-blur-sm md:static md:h-14 md:shrink-0 md:justify-end md:border-b-0 md:bg-transparent md:px-6 md:pt-2 md:backdrop-blur-none">
                <div className="ml-auto flex items-center gap-1.5 md:ml-0 md:gap-3">
                  <button
                    type="button"
                    data-slot="button"
                    aria-label="Open live support chat"
                    className={`${buttonBase} h-control-sm rounded-control border-tone-blue/20 bg-tone-blue-soft text-tone-blue hover:text-tone-blue justify-center gap-1.5 px-3.5 text-sm font-semibold hover:bg-[rgb(from_var(--tone-blue-soft)_r_g_b/0.7)]`}
                  >
                    <span aria-hidden="true">💬</span>
                    <span className="hidden sm:inline">Support</span>
                  </button>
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
                  <div className="hidden md:block">
                    <div className="bg-secondary text-secondary-foreground flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                      FI
                    </div>
                  </div>
                </div>
              </header>
              <div className="min-w-0 flex-1">{children}</div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
