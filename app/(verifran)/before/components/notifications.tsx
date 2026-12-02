"use client";

import { useState } from "react";
import { Bell, Megaphone } from "lucide-react";

// Classes and data-slot attributes copy the live Verifran notifications page.
// Alpha colors use rgb(from ...) instead of Tailwind's /N modifier, which mixes
// in oklab and lands 1/255 off the live page's colors.
// The live page's Tailwind v3 outline-none is a 2px transparent outline, which
// v4 spells outline-2 outline-offset-2 outline-transparent.
const buttonBase =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control border text-sm font-semibold outline-2 outline-offset-2 outline-transparent transition-[color,background-color,border-color,transform] duration-fast ease-standard active:scale-[0.96] motion-reduce:active:scale-100 select-none focus-visible:ring-2 focus-visible:ring-[rgb(from_var(--ring)_r_g_b/0.5)] focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-icon-sm";
const buttonOutline =
  "border-border bg-card text-foreground hover:bg-muted hover:text-foreground";
const buttonPressed =
  "border-transparent bg-accent-strong text-primary-foreground hover:bg-accent-strong-hover";

const notifications = [
  {
    id: "sam",
    day: "September 6",
    date: "Sep 6",
    title: "Sam Vishal scored 91 against your DNA",
    description:
      "Fully verified, $778K liquid capital confirmed, actively looking in Ontario.",
    unread: true,
  },
  {
    id: "dan",
    day: "September 5",
    date: "Sep 5",
    title: "Dan Collins asked to be introduced",
    description: "He has been in your pipeline since August.",
    unread: true,
  },
  {
    id: "grace",
    day: "September 3",
    date: "Sep 3",
    title: "Grace Kimani reached Verified",
    description: "Bank-confirmed capital of $325K.",
    unread: false,
  },
];

export function Notifications() {
  const [items, setItems] = useState(notifications);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const unreadCount = items.filter((item) => item.unread).length;
  const visibleItems = items.filter((item) => filter === "all" || item.unread);

  function markRead(id?: string) {
    setItems((current) =>
      current.map((item) =>
        id === undefined || item.id === id ? { ...item, unread: false } : item
      )
    );
  }

  return (
    <div className="bg-background py-page-y sm:px-page-x min-h-dvh px-5">
      <div className="max-w-content mx-auto">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-eyebrow text-muted-foreground uppercase">
              Workspace
            </p>
            <h1 className="text-h2 text-foreground mt-1">Notifications</h1>
            <div
              className="text-body text-muted-foreground mt-1.5"
              aria-live="polite"
            >
              {unreadCount > 0
                ? `${unreadCount} unread of ${items.length}`
                : `${items.length} notifications, all read`}
            </div>
          </div>
          {unreadCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-slot="button"
                className={`${buttonBase} ${buttonOutline} h-control px-5`}
                onClick={() => markRead()}
              >
                Mark all read
              </button>
            </div>
          )}
        </div>
        <div
          className="mb-4 flex flex-wrap gap-1.5"
          role="group"
          aria-label="Notification filters"
        >
          <button
            type="button"
            data-slot="button"
            aria-pressed={filter === "all"}
            className={`${buttonBase} ${filter === "all" ? buttonPressed : buttonOutline} h-control-sm px-3.5`}
            onClick={() => setFilter("all")}
          >
            All
            <span className="font-mono text-xs tabular-nums opacity-70">
              {items.length}
            </span>
          </button>
          <button
            type="button"
            data-slot="button"
            aria-pressed={filter === "unread"}
            className={`${buttonBase} ${filter === "unread" ? buttonPressed : buttonOutline} h-control-sm px-3.5`}
            onClick={() => setFilter("unread")}
          >
            Unread
            <span className="font-mono text-xs tabular-nums opacity-70">
              {unreadCount}
            </span>
          </button>
        </div>
        <div className="flex flex-col gap-4">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              data-slot="card"
              className="rounded-card border-border/70 bg-card text-card-foreground shadow-card flex min-w-0 flex-col border"
            >
              <div
                data-slot="card-header"
                className="border-border-subtle flex flex-wrap items-start justify-between gap-4 border-b px-5 py-5 sm:px-6"
              >
                <div className="min-w-0 flex-1">
                  <div
                    data-slot="card-title"
                    role="heading"
                    aria-level={2}
                    className="tracking-heading text-card-foreground text-base leading-snug font-semibold"
                  >
                    {item.day}
                  </div>
                </div>
              </div>
              <div data-slot="card-content" className="p-5 sm:p-6">
                <ul className="divide-border-subtle divide-y [&>li:first-child]:pt-0 [&>li:last-child]:pb-0">
                  <li className="flex items-start gap-3 py-3">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${item.unread ? "bg-secondary text-brand-green" : "bg-muted text-muted-foreground"}`}
                    >
                      <Bell className="size-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-foreground text-sm ${item.unread ? "font-semibold" : "font-medium"}`}
                      >
                        {item.title}
                      </p>
                      <p className="text-muted-foreground text-xs leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-muted-foreground font-mono text-xs tabular-nums">
                        {item.date}
                      </span>
                      <a
                        href="#"
                        data-slot="button"
                        className={`${buttonBase} text-brand-green h-auto border-transparent p-0 underline-offset-4 hover:underline`}
                        onClick={() => markRead(item.id)}
                      >
                        Open
                      </a>
                    </div>
                  </li>
                </ul>
              </div>
            </div>
          ))}
          {visibleItems.length === 0 && (
            <div
              data-slot="empty"
              className="rounded-card border-border p-card flex min-w-0 flex-1 flex-col items-center justify-center gap-4 border border-dashed text-center sm:p-6"
            >
              <div
                data-slot="empty-header"
                className="flex max-w-prose flex-col items-center gap-1.5 text-center"
              >
                <div
                  data-slot="empty-media"
                  data-variant="icon"
                  className="size-control-lg rounded-control bg-tone-slate-soft text-tone-slate mb-1 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0"
                >
                  <Megaphone
                    className="size-icon"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </div>
                <div
                  data-slot="empty-title"
                  role="heading"
                  aria-level={3}
                  className="text-h4 text-foreground"
                >
                  Nothing unread
                </div>
                <div
                  data-slot="empty-description"
                  className="text-body-sm text-muted-foreground"
                >
                  You are caught up. Read notifications stay here, so nothing
                  you have already seen is lost.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
