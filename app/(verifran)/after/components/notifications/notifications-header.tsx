import { cn } from "@/utils";
import { ConditionalRender } from "@/components/conditional-render";
import {
  notificationButtonBase,
  notificationButtonOutline,
} from "./notification-button";

export const NotificationsHeader = ({
  total,
  unreadCount,
  onMarkAllRead,
}: {
  total: number;
  unreadCount: number;
  onMarkAllRead: () => void;
}) => {
  return (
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
            ? `${unreadCount} unread of ${total}`
            : `${total} notifications, all read`}
        </div>
      </div>
      <ConditionalRender condition={unreadCount > 0}>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-slot="button"
            className={cn(
              notificationButtonBase,
              notificationButtonOutline,
              "h-control rounded-control px-5"
            )}
            onClick={onMarkAllRead}
          >
            Mark all as read
          </button>
        </div>
      </ConditionalRender>
    </div>
  );
};
