"use client";

import { useState } from "react";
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
        <NotificationsHeader
          total={items.length}
          unreadCount={unreadCount}
          onMarkAllRead={() => markRead()}
        />
        <NotificationFilters
          filter={filter}
          onFilterChange={setFilter}
          total={items.length}
          unreadCount={unreadCount}
        />
        <div className="flex flex-col gap-4">
          {visibleItems.map((item) => (
            <NotificationCard
              key={item.id}
              notification={item}
              onOpen={markRead}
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
