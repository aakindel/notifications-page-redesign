import React from "react";
import { cn } from "@/utils";
import {
  notificationButtonBase,
  notificationButtonOutline,
  notificationButtonPressed,
} from "./notification-button";
import { type NotificationFilter } from "./notifications-data";

const FilterButton = ({
  label,
  count,
  pressed,
  onClick,
}: {
  label: string;
  count: number;
  pressed: boolean;
  onClick: () => void;
}) => {
  return (
    <button
      type="button"
      data-slot="button"
      aria-pressed={pressed}
      className={cn(
        notificationButtonBase,
        pressed ? notificationButtonPressed : notificationButtonOutline,
        "h-control-sm rounded-control px-3.5"
      )}
      onClick={onClick}
    >
      {label}
      <span className="font-mono text-xs tabular-nums opacity-70">{count}</span>
    </button>
  );
};

export const NotificationFilters = ({
  ref,
  filter,
  onFilterChange,
  total,
  unreadCount,
}: {
  ref: React.Ref<HTMLDivElement>;
  filter: NotificationFilter;
  onFilterChange: (filter: NotificationFilter) => void;
  total: number;
  unreadCount: number;
}) => {
  return (
    <div
      ref={ref}
      className="mb-4 flex flex-wrap gap-1.5"
      role="group"
      aria-label="Notification filters"
    >
      <FilterButton
        label="All"
        count={total}
        pressed={filter === "all"}
        onClick={() => onFilterChange("all")}
      />
      <FilterButton
        label="Unread"
        count={unreadCount}
        pressed={filter === "unread"}
        onClick={() => onFilterChange("unread")}
      />
    </div>
  );
};
