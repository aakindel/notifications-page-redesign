"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ConditionalRender } from "@/components/conditional-render";
import { NotificationCard } from "./notification-card";
import { NotificationFilters } from "./notification-filters";
import { notifications, type NotificationFilter } from "./notifications-data";
import { NotificationsEmpty } from "./notifications-empty";
import { NotificationsHeader } from "./notifications-header";

// The after page's own copy. Keep /before changes in before/components.
export const Notifications = () => {
  const [items, setItems] = useState(notifications);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const unreadCount = items.filter((item) => item.unread).length;
  const visibleItems = items.filter((item) => filter === "all" || item.unread);

  const filtersRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  function markRead(id?: string) {
    setItems((current) =>
      current.map((item) =>
        id === undefined || item.id === id ? { ...item, unread: false } : item
      )
    );
  }

  function focusPressedFilter() {
    filtersRef.current
      ?.querySelector<HTMLButtonElement>("[aria-pressed=true]")
      ?.focus();
  }

  // Marking everything read removes the Mark all as read button, so focus
  // moves to the pressed filter instead of falling back to the page.
  function markAllRead() {
    flushSync(() => markRead());
    focusPressedFilter();
  }

  // In the Unread filter an opened notification leaves the list, so focus
  // moves to the next one's Open button, or to the filter when none is left.
  function openNotification(id: string) {
    const index = visibleItems.findIndex((item) => item.id === id);
    const next = visibleItems[index + 1] ?? visibleItems[index - 1];
    flushSync(() => markRead(id));
    if (filter !== "unread") {
      return;
    }
    if (!next) {
      focusPressedFilter();
      return;
    }
    listRef.current
      ?.querySelector<HTMLButtonElement>(`[data-open-id="${next.id}"]`)
      ?.focus();
  }

  return (
    <div className="bg-background py-page-y sm:px-page-x min-h-dvh px-5">
      <div className="max-w-content mx-auto">
        <NotificationsHeader
          total={items.length}
          unreadCount={unreadCount}
          onMarkAllRead={markAllRead}
        />
        <NotificationFilters
          ref={filtersRef}
          filter={filter}
          onFilterChange={setFilter}
          total={items.length}
          unreadCount={unreadCount}
        />
        <div ref={listRef} className="flex flex-col gap-4">
          {visibleItems.map((item) => (
            <NotificationCard
              key={item.id}
              notification={item}
              onOpen={openNotification}
            />
          ))}
          <ConditionalRender condition={visibleItems.length === 0}>
            <NotificationsEmpty />
          </ConditionalRender>
        </div>
      </div>
    </div>
  );
};
